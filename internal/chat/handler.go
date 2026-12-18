package chat

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/gorilla/websocket"

	"a22-messenger/internal/auth"
	"a22-messenger/internal/middleware"
)

var upgrader = websocket.Upgrader{
	CheckOrigin:     func(r *http.Request) bool { return true },
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
}

type Handler struct {
	svc  *Service
	repo *Repository
	hub  *Hub
}

func NewHandler(svc *Service, repo *Repository, hub *Hub) *Handler {
	return &Handler{svc: svc, repo: repo, hub: hub}
}

func (h *Handler) GetRooms(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	rooms, err := h.repo.GetUserRooms(r.Context(), c.UserID)
	if err != nil { http.Error(w, err.Error(), http.StatusInternalServerError); return }

	// Обогащаем онлайн-статусом для личных чатов
	for i := range rooms {
		if rooms[i].Type == "private" && rooms[i].PeerID != nil {
			online, away := h.hub.GetStatus(*rooms[i].PeerID)
			rooms[i].PeerOnline = &online
			rooms[i].PeerAway = &away
		}
	}

	json.NewEncoder(w).Encode(rooms)
}

type createRoomReq struct {
	Name      string   `json:"name"`
	Type      string   `json:"type"`
	MemberIDs []string `json:"member_ids"`
}

func (h *Handler) CreateRoom(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	var req createRoomReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest); return
	}
	if req.Type == "" { req.Type = "group" }
	if req.Type == "group" && strings.TrimSpace(req.Name) == "" {
		http.Error(w, "Название чата обязательно", http.StatusBadRequest); return
	}
	room, err := h.repo.CreateRoom(r.Context(), req.Name, req.Type, c.UserID, req.MemberIDs)
	if err != nil { http.Error(w, err.Error(), http.StatusInternalServerError); return }
	json.NewEncoder(w).Encode(room)
}

func (h *Handler) GetMessages(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	roomID := chi.URLParam(r, "roomID")
	ok, err := h.repo.IsMember(r.Context(), roomID, c.UserID)
	if err != nil || !ok { http.Error(w, "forbidden", http.StatusForbidden); return }
	msgs, err := h.repo.GetMessages(r.Context(), roomID, 100)
	if err != nil { http.Error(w, err.Error(), http.StatusInternalServerError); return }
	json.NewEncoder(w).Encode(msgs)
}

func (h *Handler) GetReplies(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	msgID := chi.URLParam(r, "id")
	parent, err := h.repo.GetMessage(r.Context(), msgID)
	if err != nil { http.Error(w, "not found", 404); return }
	ok, _ := h.repo.IsMember(r.Context(), parent.RoomID, c.UserID)
	if !ok { http.Error(w, "forbidden", 403); return }
	msgs, err := h.repo.GetReplies(r.Context(), msgID)
	if err != nil { http.Error(w, err.Error(), 500); return }
	json.NewEncoder(w).Encode(msgs)
}

func (h *Handler) EditMessage(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	id := chi.URLParam(r, "id")
	var req struct{ Content string `json:"content"` }
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	if req.Content == "" { http.Error(w, "empty", 400); return }
	msg, err := h.repo.UpdateMessage(r.Context(), id, c.UserID, req.Content)
	if err == ErrForbidden { http.Error(w, "forbidden", 403); return }
	if err != nil { http.Error(w, err.Error(), 500); return }
	if msg != nil {
		members, _ := h.repo.GetMemberIDs(r.Context(), msg.RoomID)
		h.hub.BroadcastToUsers(members, mustJSON(map[string]interface{}{
			"event": "message_edited", "message": msg,
		}))
	}
	json.NewEncoder(w).Encode(msg)
}

func (h *Handler) DeleteMessage(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	id := chi.URLParam(r, "id")
	msg, err := h.repo.GetMessage(r.Context(), id)
	if err != nil { http.Error(w, "not found", 404); return }
	if err := h.repo.DeleteMessage(r.Context(), id, c.UserID, c.Role == "admin"); err != nil {
		if err == ErrForbidden { http.Error(w, "forbidden", 403); return }
		http.Error(w, err.Error(), 500); return
	}
	members, _ := h.repo.GetMemberIDs(r.Context(), msg.RoomID)
	h.hub.BroadcastToUsers(members, mustJSON(map[string]interface{}{
		"event": "message_deleted", "id": id, "room_id": msg.RoomID,
	}))
	w.WriteHeader(204)
}

func (h *Handler) GetMembers(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	roomID := chi.URLParam(r, "id")
	ok, _ := h.repo.IsMember(r.Context(), roomID, c.UserID)
	if !ok { http.Error(w, "forbidden", 403); return }
	ms, err := h.repo.GetMembers(r.Context(), roomID)
	if err != nil { http.Error(w, err.Error(), 500); return }
	json.NewEncoder(w).Encode(ms)
}

func (h *Handler) AddMember(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	roomID := chi.URLParam(r, "id")
	ok, _ := h.repo.IsMember(r.Context(), roomID, c.UserID)
	if !ok { http.Error(w, "forbidden", 403); return }
	var req struct{ UserID string `json:"user_id"` }
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	if err := h.repo.AddMember(r.Context(), roomID, req.UserID); err != nil {
		http.Error(w, err.Error(), 500); return
	}
	w.WriteHeader(204)
}

func (h *Handler) StartDM(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	var req struct{ UserID string `json:"user_id"` }
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	if req.UserID == "" || req.UserID == c.UserID {
		http.Error(w, "invalid user_id", 400); return
	}
	room, err := h.repo.FindOrCreateDM(r.Context(), c.UserID, req.UserID)
	if err != nil { http.Error(w, err.Error(), 500); return }
	var peerName string
	h.repo.GetDB().QueryRow(r.Context(),
		`SELECT COALESCE(display_name, username) FROM users WHERE id=$1`, req.UserID).Scan(&peerName)
	room.PeerID = &req.UserID
	room.PeerName = &peerName
	room.MembersCount = 2
	json.NewEncoder(w).Encode(room)
}

// === НОВЫЙ WS ПРОТОКОЛ (per-user) ===
func (h *Handler) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil { log.Printf("ws upgrade: %v", err); return }

	client := &Client{Hub: h.hub, Conn: conn, Send: make(chan []byte, 256), UserID: c.UserID}
	h.hub.Register(client)
	go client.WritePump()
	go client.ReadPump(func(cl *Client, data []byte) {
		var in struct {
			Type        string  `json:"type"`
			RoomID      string  `json:"room_id"`
			MessageType string  `json:"message_type"`
			Content     string  `json:"content"`
			FileURL     *string `json:"file_url"`
			FileName    *string `json:"file_name"`
			FileSize    *int64  `json:"file_size"`
			MimeType    *string `json:"mime_type"`
			ParentID    *string `json:"parent_message_id"`
		}
		if err := json.Unmarshal(data, &in); err != nil { return }

		switch in.Type {
		case "presence_away":
			var req struct {
				Away bool `json:"away"`
			}
			json.Unmarshal(data, &req)
			h.hub.SetAway(cl.UserID, req.Away)

		case "read_room":
			if in.RoomID == "" { return }
			ok, _ := h.repo.IsMember(context.Background(), in.RoomID, cl.UserID)
			if !ok { return }
			h.repo.MarkRoomRead(context.Background(), in.RoomID, cl.UserID)
			members, _ := h.repo.GetMemberIDs(context.Background(), in.RoomID)
			h.hub.BroadcastToUsers(members, mustJSON(map[string]interface{}{
				"event": "read_update",
				"room_id": in.RoomID,
				"by_user": cl.UserID,
			}))

		case "message":
			if in.RoomID == "" { return }
			if in.Content == "" && in.FileURL == nil { return }
			ok, _ := h.repo.IsMember(context.Background(), in.RoomID, cl.UserID)
			if !ok { return }
			if in.MessageType == "" { in.MessageType = "text" }

			msg := &Message{
				RoomID: in.RoomID, SenderID: cl.UserID,
				Content: in.Content, Type: in.MessageType,
				FileURL: in.FileURL, FileName: in.FileName, FileSize: in.FileSize, MimeType: in.MimeType,
				ParentMessageID: in.ParentID,
			}
			if err := h.svc.SaveMessage(context.Background(), msg); err != nil {
				log.Printf("save msg: %v", err); return
			}
			if full, err := h.repo.GetMessage(context.Background(), msg.ID); err == nil {
				msg = full
			}

			members, _ := h.repo.GetMemberIDs(context.Background(), in.RoomID)

			// Проверяем, есть ли кто-то кроме отправителя онлайн → помечаем доставленным
			hasOnline := false
			for _, uid := range members {
				if uid != cl.UserID && h.hub.IsOnline(uid) {
					hasOnline = true
					break
				}
			}
			if hasOnline {
				h.repo.MarkDelivered(context.Background(), msg.ID)
				msg.DeliveredAt = nowString()
			}

			h.hub.BroadcastToUsers(members, mustJSON(map[string]interface{}{
				"event": "message", "message": msg,
			}))
		}
	})
}

// LeaveRoom — выход пользователя из группы
func (h *Handler) LeaveRoom(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	roomID := chi.URLParam(r, "id")
	if roomID == "" { http.Error(w, "id required", 400); return }

	ok, _ := h.repo.IsMember(r.Context(), roomID, c.UserID)
	if !ok { http.Error(w, "not a member", 403); return }

	if err := h.repo.RemoveMember(r.Context(), roomID, c.UserID); err != nil {
		http.Error(w, err.Error(), 500); return
	}

	// Оповещаем оставшихся
	members, _ := h.repo.GetMemberIDs(r.Context(), roomID)
	h.hub.BroadcastToUsers(members, mustJSON(map[string]interface{}{
		"event":   "member_left",
		"room_id": roomID,
		"user_id": c.UserID,
	}))
	w.WriteHeader(204)
}

// DeleteRoom — удаление группы её создателем (или админом)
func (h *Handler) DeleteRoom(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	roomID := chi.URLParam(r, "id")
	if roomID == "" { http.Error(w, "id required", 400); return }

	var roomType, createdBy string
	err := h.repo.GetDB().QueryRow(r.Context(),
		`SELECT type, COALESCE(created_by::text,'') FROM rooms WHERE id=$1`, roomID).
		Scan(&roomType, &createdBy)
	if err != nil { http.Error(w, "not found", 404); return }

	if roomType != "group" {
		http.Error(w, "удалять можно только группы", 400); return
	}
	if createdBy != c.UserID && c.Role != "admin" {
		http.Error(w, "только создатель группы может её удалить", 403); return
	}

	// Забираем участников ДО удаления, чтобы уведомить их
	members, _ := h.repo.GetMemberIDs(r.Context(), roomID)

	if _, err := h.repo.GetDB().Exec(r.Context(), `DELETE FROM rooms WHERE id=$1`, roomID); err != nil {
		http.Error(w, err.Error(), 500); return
	}

	// Уведомляем всех участников, что комната удалена
	h.hub.BroadcastToUsers(members, mustJSON(map[string]interface{}{
		"event":   "room_deleted",
		"room_id": roomID,
	}))

	w.WriteHeader(204)
}
