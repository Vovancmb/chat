package chat

import (
	"encoding/json"
	"sync"
)

type Hub struct {
	mu      sync.RWMutex
	clients map[string]*Client
	away    map[string]bool
}

func NewHub() *Hub {
	return &Hub{
		clients: make(map[string]*Client),
		away:    make(map[string]bool),
	}
}

func (h *Hub) BroadcastPresence(userID string, online, away bool) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	payload := mustJSON(map[string]interface{}{
		"event":   "presence",
		"user_id": userID,
		"online":  online,
		"away":    away,
	})
	for _, c := range h.clients {
		select {
		case c.Send <- payload:
		default:
		}
	}
}

func (h *Hub) Register(c *Client) {
	h.mu.Lock()
	replaced := false
	if old, ok := h.clients[c.UserID]; ok {
		close(old.Send)
		old.Conn.Close()
		replaced = true
	}
	h.clients[c.UserID] = c
	delete(h.away, c.UserID)
	h.mu.Unlock()

	if !replaced {
		h.BroadcastPresence(c.UserID, true, false)
	}
}

func (h *Hub) Unregister(c *Client) {
	h.mu.Lock()
	shouldNotify := false
	if cur, ok := h.clients[c.UserID]; ok && cur == c {
		delete(h.clients, c.UserID)
		delete(h.away, c.UserID)
		close(c.Send)
		shouldNotify = true
	}
	h.mu.Unlock()

	if shouldNotify {
		h.BroadcastPresence(c.UserID, false, false)
	}
}

// SetAway — обновить AFK-статус (только для онлайн-пользователей)
func (h *Hub) SetAway(userID string, away bool) {
	h.mu.Lock()
	_, online := h.clients[userID]
	if !online {
		h.mu.Unlock()
		return
	}
	prev := h.away[userID]
	h.away[userID] = away
	h.mu.Unlock()

	if prev != away {
		h.BroadcastPresence(userID, true, away)
	}
}

func (h *Hub) IsOnline(userID string) bool {
	h.mu.RLock()
	defer h.mu.RUnlock()
	_, ok := h.clients[userID]
	return ok
}

// GetStatus возвращает (online, away)
func (h *Hub) GetStatus(userID string) (bool, bool) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	_, online := h.clients[userID]
	away := h.away[userID]
	return online, away
}

func (h *Hub) BroadcastToUsers(userIDs []string, payload []byte) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	for _, uid := range userIDs {
		if c, ok := h.clients[uid]; ok {
			select {
			case c.Send <- payload:
			default:
			}
		}
	}
}

func mustJSON(v interface{}) []byte {
	b, _ := json.Marshal(v)
	return b
}
