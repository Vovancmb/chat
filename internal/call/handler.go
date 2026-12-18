package call

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"

	"github.com/gorilla/websocket"
	"a22-messenger/internal/auth"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

type Client struct {
	UserID string
	Name   string
	Conn   *websocket.Conn
	Send   chan []byte
}

type CallHub struct {
	mu      sync.RWMutex
	clients map[string]*Client
	calls   map[string]map[string]string // callID -> { userID: name }
}

func NewCallHub() *CallHub {
	return &CallHub{
		clients: make(map[string]*Client),
		calls:   make(map[string]map[string]string),
	}
}

func (h *CallHub) HandleWebSocket(authSvc *auth.Service) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		tokenStr := r.URL.Query().Get("token")
		if tokenStr == "" {
			http.Error(w, "token required", 400)
			return
		}
		claims, err := authSvc.ParseToken(tokenStr)
		if err != nil {
			http.Error(w, "unauthorized", 401)
			return
		}
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			log.Printf("call ws upgrade: %v", err)
			return
		}
		client := &Client{UserID: claims.UserID, Name: claims.Username, Conn: conn, Send: make(chan []byte, 64)}
		h.register(client)
		go client.writePump()
		go h.readPump(client)
	}
}

func (h *CallHub) register(c *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if old, ok := h.clients[c.UserID]; ok {
		close(old.Send)
		old.Conn.Close()
	}
	h.clients[c.UserID] = c
	log.Printf("call ws connected: %s (%s)", c.UserID, c.Name)
}

func (h *CallHub) unregister(c *Client) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if cur, ok := h.clients[c.UserID]; ok && cur == c {
		delete(h.clients, c.UserID)
		close(c.Send)
	}
	for cid, users := range h.calls {
		if _, in := users[c.UserID]; in {
			delete(users, c.UserID)
			payload := mustJSON(map[string]interface{}{
				"type":    "participant_left",
				"call_id": cid,
				"user_id": c.UserID,
			})
			for uid := range users {
				h.sendLocked(uid, payload)
			}
			if len(users) == 0 {
				delete(h.calls, cid)
			}
		}
	}
}

func (h *CallHub) readPump(c *Client) {
	defer func() {
		h.unregister(c)
		c.Conn.Close()
	}()
	for {
		_, msg, err := c.Conn.ReadMessage()
		if err != nil {
			return
		}
		var m map[string]interface{}
		if err := json.Unmarshal(msg, &m); err != nil {
			continue
		}
		h.route(c, m)
	}
}

func (c *Client) writePump() {
	defer c.Conn.Close()
	for msg := range c.Send {
		if err := c.Conn.WriteMessage(websocket.TextMessage, msg); err != nil {
			return
		}
	}
}

func (h *CallHub) sendLocked(userID string, payload []byte) {
	cl, ok := h.clients[userID]
	if !ok {
		return
	}
	select {
	case cl.Send <- payload:
	default:
	}
}

func (h *CallHub) sendTo(userID string, payload []byte) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	h.sendLocked(userID, payload)
}

func (h *CallHub) route(c *Client, m map[string]interface{}) {
	typ, _ := m["type"].(string)
	callID, _ := m["call_id"].(string)
	to, _ := m["to"].(string)
	fromName, _ := m["from_name"].(string)

	switch typ {
	case "call_invite":
		h.mu.Lock()
		if h.calls[callID] == nil {
			h.calls[callID] = make(map[string]string)
		}
		h.calls[callID][c.UserID] = fromName
		h.mu.Unlock()
		// отправляем приглашение
		h.sendTo(to, mustJSON(map[string]interface{}{
			"type":      "call_invite",
			"call_id":   callID,
			"from":      c.UserID,
			"from_name": fromName,
		}))

	case "call_accept":
		h.mu.Lock()
		if h.calls[callID] == nil {
			h.calls[callID] = make(map[string]string)
		}
		h.calls[callID][c.UserID] = fromName
		// отдаём новому участнику список существующих (без него самого)
		existing := make([]map[string]string, 0, len(h.calls[callID]))
		for uid, name := range h.calls[callID] {
			if uid == c.UserID {
				continue
			}
			existing = append(existing, map[string]string{"id": uid, "name": name})
		}
		otherUsers := make([]string, 0, len(h.calls[callID]))
		for uid := range h.calls[callID] {
			if uid == c.UserID {
				continue
			}
			otherUsers = append(otherUsers, uid)
		}
		h.mu.Unlock()

		// принимающему — список существующих
		h.sendTo(c.UserID, mustJSON(map[string]interface{}{
			"type":    "call_joined",
			"call_id": callID,
			"users":   existing,
		}))
		// остальным — новый участник
		joinedMsg := mustJSON(map[string]interface{}{
			"type":    "participant_joined",
			"call_id": callID,
			"user":    map[string]string{"id": c.UserID, "name": fromName},
		})
		for _, uid := range otherUsers {
			h.sendTo(uid, joinedMsg)
		}

	case "call_add_participant":
		newUser, _ := m["new_user"].(string)
		if newUser == "" {
			return
		}
		// только приглашение — в calls добавим при accept
		h.sendTo(newUser, mustJSON(map[string]interface{}{
			"type":      "call_invite",
			"call_id":   callID,
			"from":      c.UserID,
			"from_name": fromName,
		}))

	case "call_reject":
		h.sendTo(to, mustJSON(map[string]interface{}{
			"type":    "call_reject",
			"call_id": callID,
			"from":    c.UserID,
		}))

	case "call_offer", "call_answer", "call_ice":
		if to != "" {
			m["from"] = c.UserID
			m["from_name"] = fromName
			h.sendTo(to, mustJSON(m))
		}

	case "call_hangup":
		h.mu.Lock()
		if users, ok := h.calls[callID]; ok {
			delete(users, c.UserID)
			payload := mustJSON(map[string]interface{}{
				"type":    "participant_left",
				"call_id": callID,
				"user_id": c.UserID,
			})
			for uid := range users {
				h.sendLocked(uid, payload)
			}
			if len(users) == 0 {
				delete(h.calls, callID)
			}
		}
		h.mu.Unlock()
	}
}

func mustJSON(v interface{}) []byte {
	b, _ := json.Marshal(v)
	return b
}
