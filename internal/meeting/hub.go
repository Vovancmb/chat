package meeting

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

type Peer struct {
	SessionID string
	UserID    string
	Name      string
	IsExt     bool
	IsOrg     bool
	Conn      *websocket.Conn
	Send      chan []byte
}

type Hub struct {
	mu       sync.RWMutex
	rooms    map[string]map[string]*Peer
	started  map[string]bool
}

func NewHub() *Hub {
	return &Hub{
		rooms:   make(map[string]map[string]*Peer),
		started: make(map[string]bool),
	}
}

// ServeWS — /ws/meeting/{id}?session=<jwt>
func (h *Hub) ServeWS(handler *Handler) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		meetingID := chi.URLParam(r, "id")
		sessionToken := r.URL.Query().Get("session")
		if sessionToken == "" {
			http.Error(w, "session required", 401); return
		}
		sc, err := handler.ParseSession(sessionToken)
		if err != nil || sc.MeetingID != meetingID {
			http.Error(w, "invalid session", 401); return
		}

		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil { log.Printf("meeting ws upgrade: %v", err); return }

		sessionID := sc.UserID
		if sessionID == "" { sessionID = "ext:" + sc.Name }

		peer := &Peer{
			SessionID: sessionID, UserID: sc.UserID, Name: sc.Name,
			IsExt: sc.External, Conn: conn, Send: make(chan []byte, 64),
		}

		h.register(meetingID, peer)
		go peer.writePump()
		go h.readPump(handler, meetingID, peer)
	}
}

func (p *Peer) writePump() {
	defer p.Conn.Close()
	for msg := range p.Send {
		if err := p.Conn.WriteMessage(websocket.TextMessage, msg); err != nil { return }
	}
}

func (h *Hub) register(meetingID string, p *Peer) {
	h.mu.Lock()
	if h.rooms[meetingID] == nil { h.rooms[meetingID] = make(map[string]*Peer) }
	h.rooms[meetingID][p.SessionID] = p
	started := h.started[meetingID]
	h.mu.Unlock()

	// Уведомляем остальных
	h.broadcast(meetingID, map[string]interface{}{
		"event": "participant_joined",
		"user_id": p.SessionID, "name": p.Name, "is_ext": p.IsExt,
	}, p.SessionID)

	// Новому пользователю — список существующих
	h.sendTo(p, map[string]interface{}{
		"event": "joined", "user_id": p.SessionID,
		"meeting_started": started,
	})

	// Если ещё не started — отправим waiting (если он не организатор)
	if !started && !p.IsOrg {
		h.sendTo(p, map[string]interface{}{"event": "waiting"})
	}
}

func (h *Hub) unregister(meetingID string, p *Peer) {
	h.mu.Lock()
	if m, ok := h.rooms[meetingID]; ok {
		delete(m, p.SessionID)
		close(p.Send)
		if len(m) == 0 { delete(h.rooms, meetingID) }
	}
	h.mu.Unlock()

	h.broadcast(meetingID, map[string]interface{}{
		"event": "participant_left", "user_id": p.SessionID,
	}, p.SessionID)
}

func (h *Hub) readPump(handler *Handler, meetingID string, p *Peer) {
	defer func() {
		h.unregister(meetingID, p)
		p.Conn.Close()
	}()

	for {
		_, msg, err := p.Conn.ReadMessage()
		if err != nil { return }
		var m map[string]interface{}
		if err := json.Unmarshal(msg, &m); err != nil { continue }
		typ, _ := m["type"].(string)

		// Сигналинг WebRTC — пересылаем адресату
		if typ == "offer" || typ == "answer" || typ == "ice" {
			to, _ := m["to"].(string)
			if to == "" { continue }
			m["from"] = p.SessionID
			m["from_name"] = p.Name
			h.sendToID(meetingID, to, m)
			continue
		}

		// Организатор стартует конференцию
		if typ == "start_meeting" && p.IsOrg {
			h.mu.Lock()
			h.started[meetingID] = true
			h.mu.Unlock()
			h.BroadcastMeetingStarted(meetingID)
		}
	}
}

func (h *Hub) sendTo(p *Peer, payload interface{}) {
	b, _ := json.Marshal(payload)
	select { case p.Send <- b: default: }
}

func (h *Hub) sendToID(meetingID, sessionID string, payload interface{}) {
	h.mu.RLock()
	p := h.rooms[meetingID][sessionID]
	h.mu.RUnlock()
	if p == nil { return }
	b, _ := json.Marshal(payload)
	select { case p.Send <- b: default: }
}

func (h *Hub) broadcast(meetingID string, payload interface{}, except string) {
	h.mu.RLock()
	peers := h.rooms[meetingID]
	h.mu.RUnlock()
	b, _ := json.Marshal(payload)
	for id, p := range peers {
		if id == except { continue }
		select { case p.Send <- b: default: }
	}
}

func (h *Hub) BroadcastMeetingStarted(meetingID string) {
	h.mu.Lock()
	h.started[meetingID] = true
	h.mu.Unlock()
	h.broadcast(meetingID, map[string]interface{}{"event": "meeting_started"}, "")
}

// BroadcastMeetingEnded — когда встреча завершена (по времени)
func (h *Hub) BroadcastMeetingEnded(meetingID string) {
	h.broadcast(meetingID, map[string]interface{}{"event": "meeting_ended"}, "")
}
