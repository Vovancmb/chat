package activity

import (
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/jackc/pgx/v5/pgxpool"
	"a22-messenger/internal/auth"
	"a22-messenger/internal/middleware"
)

type Handler struct{ db *pgxpool.Pool }

func NewHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

type Item struct {
	ID            string  `json:"id"`
	Type          string  `json:"type"` // "new" | "reply" | "reply_in_thread"
	RoomID        string  `json:"room_id"`
	RoomType      string  `json:"room_type"`
	RoomName      string  `json:"room_name"`
	SenderID      string  `json:"sender_id"`
	SenderName    string  `json:"sender_name"`
	Content       string  `json:"content"`
	ParentContent *string `json:"parent_content,omitempty"`
	CreatedAt     string  `json:"created_at"`
	ReadAt        *string `json:"read_at,omitempty"`
}

// GET /api/activity?limit=50
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	me := c.UserID

	limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
	if limit <= 0 || limit > 200 { limit = 100 }

	rows, err := h.db.Query(r.Context(), `
		SELECT 
			m.id::text,
			m.room_id::text,
			r.type,
			CASE WHEN r.type = 'private' THEN
				(SELECT COALESCE(u2.display_name, u2.username)
				 FROM room_members rm2 JOIN users u2 ON u2.id = rm2.user_id
				 WHERE rm2.room_id = r.id AND rm2.user_id != $1 LIMIT 1)
			ELSE COALESCE(r.name, 'Группа') END as room_name,
			m.sender_id::text,
			COALESCE(u.display_name, u.username),
			COALESCE(m.content, '📎 Вложение'),
			p.content,
			m.created_at::text,
			m.read_at::text,
			CASE 
				WHEN m.parent_message_id IS NOT NULL AND p.sender_id = $1 THEN 'reply'
				WHEN m.parent_message_id IS NOT NULL THEN 'reply_in_thread'
				ELSE 'new'
			END as activity_type
		FROM messages m
		JOIN rooms r ON r.id = m.room_id
		JOIN room_members rm ON rm.room_id = m.room_id AND rm.user_id = $1
		LEFT JOIN users u ON u.id = m.sender_id
		LEFT JOIN messages p ON p.id = m.parent_message_id
		WHERE m.sender_id != $1
		  AND m.deleted_at IS NULL
		  AND (
			m.read_at IS NULL 
			OR (m.parent_message_id IS NOT NULL AND p.sender_id = $1)
		  )
		ORDER BY m.created_at DESC
		LIMIT $2
	`, me, limit)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer rows.Close()

	out := []Item{}
	for rows.Next() {
		var it Item
		if err := rows.Scan(
			&it.ID, &it.RoomID, &it.RoomType, &it.RoomName,
			&it.SenderID, &it.SenderName, &it.Content, &it.ParentContent,
			&it.CreatedAt, &it.ReadAt, &it.Type,
		); err != nil { http.Error(w, err.Error(), 500); return }
		out = append(out, it)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(out)
}
