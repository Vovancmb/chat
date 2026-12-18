import { useEffect, useRef, useState, useCallback } from 'react'
import { callWS } from '../api'

export type CallState = 'idle' | 'calling' | 'incoming' | 'active'

export interface Participant {
  userId: string
  name: string
  stream: MediaStream | null
}

interface IncomingInvite {
  callId: string
  from: string
  fromName: string
}

interface JoinedUser {
  id: string
  name: string
}

// TURN-сервер для обхода NAT
const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  {
    urls: 'turn:chat.a22mail.ru:3478?transport=udp',
    username: 'turnuser',
    credential: 'TurnSecret123',
  },
  {
    urls: 'turn:chat.a22mail.ru:3478?transport=tcp',
    username: 'turnuser',
    credential: 'TurnSecret123',
  },
]

export function useCall(token: string, currentUserId: string, currentUserName: string) {
  const wsRef = useRef<WebSocket | null>(null)
  const callIdRef = useRef<string | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const pcsRef = useRef<Record<string, RTCPeerConnection>>({})
  const pendingCandidatesRef = useRef<Record<string, RTCIceCandidateInit[]>>({})

  const [state, setState] = useState<CallState>('idle')
  const [callId, setCallId] = useState<string | null>(null)
  const [localStream, setLocalStream] = useState<MediaStream | null>(null)
  const [participants, setParticipants] = useState<Record<string, Participant>>({})
  const [incoming, setIncoming] = useState<IncomingInvite | null>(null)

  // WebSocket
  useEffect(() => {
    const ws = callWS(token)
    wsRef.current = ws
    ws.onopen = () => console.log('[call] ws connected')
    ws.onclose = () => console.log('[call] ws closed')
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      console.log('[call] received:', msg)
      handleSignal(msg)
    }
    return () => {
      ws.close()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const send = useCallback((payload: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      console.log('[call] sending:', payload)
      wsRef.current.send(JSON.stringify(payload))
    }
  }, [])

  async function ensureLocalStream(): Promise<MediaStream> {
    if (localStreamRef.current) return localStreamRef.current
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 } },
      audio: true,
    })
    localStreamRef.current = stream
    setLocalStream(stream)
    return stream
  }

  function createPC(peerId: string, peerName: string): RTCPeerConnection {
    if (pcsRef.current[peerId]) return pcsRef.current[peerId]
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach(track => {
        pc.addTrack(track, localStreamRef.current!)
      })
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        send({
          type: 'call_ice',
          call_id: callIdRef.current,
          to: peerId,
          from_name: currentUserName,
          candidate: e.candidate.toJSON(),
        })
      }
    }

    pc.ontrack = (e) => {
      console.log(`[call] ontrack from ${peerId}`, e.streams)
      setParticipants(prev => ({
        ...prev,
        [peerId]: {
          userId: peerId,
          name: peerName,
          stream: e.streams[0] || null,
        },
      }))
    }

    pc.oniceconnectionstatechange = () => {
      console.log(`[call] ICE state for ${peerId}: ${pc.iceConnectionState}`)
    }

    pc.onconnectionstatechange = () => {
      console.log(`[call] Connection state for ${peerId}: ${pc.connectionState}`)
    }

    pcsRef.current[peerId] = pc
    setParticipants(prev => ({
      ...prev,
      [peerId]: { userId: peerId, name: peerName, stream: prev[peerId]?.stream || null },
    }))
    return pc
  }

  async function flushCandidates(peerId: string) {
    const pc = pcsRef.current[peerId]
    if (!pc) return
    const list = pendingCandidatesRef.current[peerId] || []
    for (const c of list) {
      try { await pc.addIceCandidate(new RTCIceCandidate(c)) } catch (e) { console.error('ICE err', e) }
    }
    pendingCandidatesRef.current[peerId] = []
  }

  async function handleSignal(msg: any) {
    switch (msg.type) {
      case 'call_invite':
        setIncoming({
          callId: msg.call_id,
          from: msg.from,
          fromName: msg.from_name || msg.from,
        })
        setState('incoming')
        break

      case 'call_joined': {
        const users: JoinedUser[] = msg.users || []
        for (const u of users) {
          const pc = createPC(u.id, u.name)
          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          send({
            type: 'call_offer',
            call_id: callIdRef.current,
            to: u.id,
            from_name: currentUserName,
            offer,
          })
        }
        break
      }

      case 'participant_joined': {
        const u = msg.user as JoinedUser
        if (u && u.id !== currentUserId) {
          createPC(u.id, u.name)
        }
        break
      }

      case 'call_offer': {
        const peerId = msg.from
        const peerName = msg.from_name || peerId
        const pc = createPC(peerId, peerName)
        await pc.setRemoteDescription(new RTCSessionDescription(msg.offer))
        await flushCandidates(peerId)
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        send({
          type: 'call_answer',
          call_id: callIdRef.current,
          to: peerId,
          from_name: currentUserName,
          answer,
        })
        break
      }

      case 'call_answer': {
        const peerId = msg.from
        const pc = pcsRef.current[peerId]
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.answer))
          await flushCandidates(peerId)
        }
        break
      }

      case 'call_ice': {
        const peerId = msg.from
        const pc = pcsRef.current[peerId]
        if (pc && pc.remoteDescription) {
          try { await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)) } catch {}
        } else {
          if (!pendingCandidatesRef.current[peerId]) pendingCandidatesRef.current[peerId] = []
          pendingCandidatesRef.current[peerId].push(msg.candidate)
        }
        break
      }

      case 'participant_left': {
        const pid = msg.user_id
        const pc = pcsRef.current[pid]
        if (pc) {
          pc.close()
          delete pcsRef.current[pid]
        }
        setParticipants(prev => {
          const n = { ...prev }
          delete n[pid]
          return n
        })
        break
      }

      case 'call_reject':
        alert('Звонок отклонён')
        cleanupLocal()
        break
    }
  }

  function cleanupLocal() {
    Object.values(pcsRef.current).forEach(pc => pc.close())
    pcsRef.current = {}
    pendingCandidatesRef.current = {}
    localStreamRef.current?.getTracks().forEach(t => t.stop())
    localStreamRef.current = null
    setLocalStream(null)
    setParticipants({})
    setIncoming(null)
    setState('idle')
    setCallId(null)
    callIdRef.current = null
  }

  async function startCall(toUserId: string, toName: string) {
    try {
      await ensureLocalStream()
      const newCallId = crypto.randomUUID()
      callIdRef.current = newCallId
      setCallId(newCallId)
      setState('calling')
      send({
        type: 'call_invite',
        call_id: newCallId,
        from: currentUserId,
        from_name: currentUserName,
        to: toUserId,
      })
      setParticipants({
        [toUserId]: { userId: toUserId, name: toName, stream: null },
      })
    } catch (e: any) {
      alert('Не удалось получить доступ к камере/микрофону: ' + e.message)
      cleanupLocal()
    }
  }

  async function acceptCall() {
    if (!incoming) return
    try {
      await ensureLocalStream()
      const newCallId = incoming.callId
      callIdRef.current = newCallId
      setCallId(newCallId)
      setState('active')
      send({
        type: 'call_accept',
        call_id: newCallId,
        from: currentUserId,
        from_name: currentUserName,
        to: incoming.from,
      })
      setParticipants({
        [incoming.from]: { userId: incoming.from, name: incoming.fromName, stream: null },
      })
      setIncoming(null)
    } catch (e: any) {
      alert('Не удалось получить доступ к камере/микрофону: ' + e.message)
      rejectCall()
    }
  }

  function rejectCall() {
    if (!incoming) return
    send({
      type: 'call_reject',
      call_id: incoming.callId,
      from: currentUserId,
      from_name: currentUserName,
      to: incoming.from,
    })
    cleanupLocal()
  }

  async function addParticipant(userId: string, name: string) {
    if (!callIdRef.current) return
    setParticipants(prev => ({
      ...prev,
      [userId]: { userId, name, stream: null },
    }))
    send({
      type: 'call_add_participant',
      call_id: callIdRef.current,
      from: currentUserId,
      from_name: currentUserName,
      new_user: userId,
    })
  }

  function hangup() {
    if (callIdRef.current) {
      send({ type: 'call_hangup', call_id: callIdRef.current, from: currentUserId })
    }
    cleanupLocal()
  }

  return {
    state,
    callId,
    localStream,
    participants,
    incoming,
    startCall,
    acceptCall,
    rejectCall,
    addParticipant,
    hangup,
  }
}
