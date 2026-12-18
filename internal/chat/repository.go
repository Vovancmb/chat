package chat

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

type Room struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	Type            string  `json:"type"`
	CreatedBy       string  `json:"created_by"`
	PeerID          *string `json:"peer_id,omitempty"`
	PeerName        *string `json:"peer_name,omitempty"`
	LastMessage     *string `json:"last_message,omitempty"`
	LastMessageTime *string `json:"last_message_time,omitempty"`
	MembersCount    int     `json:"members_count"`
	PeerOnline      *bool   `json:"peer_online,omitempty"`
	PeerAway        *bool   `json:"peer_away,omitempty"`
	PeerAvatar      *string `json:"peer_avatar,omitempty"`
}

type Message struct {
	ID                   string  `json:"id"`
	RoomID               string  `json:"room_id"`
	SenderID             string  `json:"sender_id"`
	SenderName           string  `json:"sender_name,omitempty"`
	Content              string  `json:"content"`
	Type                 string  `json:"type"`
	FileURL              *string `json:"file_url,omitempty"`
	FileName             *string `json:"file_name,omitempty"`
	FileSize             *int64  `json:"file_size,omitempty"`
	MimeType             *string `json:"mime_type,omitempty"`
	ParentMessageID      *string `json:"parent_message_id,omitempty"`
	ParentMessageContent *string `json:"parent_message_content,omitempty"`
	EditedAt             *string `json:"edited_at,omitempty"`
	DeletedAt            *string `json:"deleted_at,omitempty"`
	DeliveredAt          *string `json:"delivered_at,omitempty"`
	ReadAt               *string `json:"read_at,omitempty"`
	CreatedAt            string  `json:"created_at"`
}

type RoomMember struct {
	UserID      string `json:"user_id"`
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
	Role        string `json:"role"`
}

type Repository struct{ db *pgxpool.Pool }

func NewRepository(db *pgxpool.Pool) *Repository { return &Repository{db: db} }

func (r *Repository) GetDB() *pgxpool.Pool { return r.db }

func (r *Repository) GetUserRooms(ctx context.Context, userID string) ([]Room, error) {
	rows, err := r.db.Query(ctx, `
		SELECT 
			r.id, COALESCE(r.name, '') as name, r.type,
			COALESCE(r.created_by::text, '') as created_by,
			(SELECT rm2.user_id::text FROM room_members rm2 
			 WHERE rm2.room_id = r.id AND rm2.user_id != $1 LIMIT 1) as peer_id,
			(SELECT COALESCE(u2.display_name, u2.username) FROM room_members rm2 
			 JOIN users u2 ON u2.id = rm2.user_id 
			 WHERE rm2.room_id = r.id AND rm2.user_id != $1 LIMIT 1) as peer_name,
			(SELECT u2.avatar_url FROM room_members rm2 
			 JOIN users u2 ON u2.id = rm2.user_id 
			 WHERE rm2.room_id = r.id AND rm2.user_id != $1 LIMIT 1) as peer_avatar,
			(SELECT COALESCE(m.content, '📎 Вложение') FROM messages m
			 WHERE m.room_id = r.id AND m.deleted_at IS NULL
			 ORDER BY m.created_at DESC LIMIT 1) as last_message,
			(SELECT m.created_at::text FROM messages m
			 WHERE m.room_id = r.id AND m.deleted_at IS NULL
			 ORDER BY m.created_at DESC LIMIT 1) as last_message_time,
			(SELECT COUNT(*) FROM room_members WHERE room_id = r.id) as members_count
		FROM rooms r 
		JOIN room_members rm ON rm.room_id = r.id
		WHERE rm.user_id = $1 
		ORDER BY last_message_time DESC NULLS LAST, r.created_at DESC
	`, userID)
	if err != nil { return nil, err }
	defer rows.Close()

	out := []Room{}
	for rows.Next() {
		var x Room
		if err := rows.Scan(&x.ID, &x.Name, &x.Type, &x.CreatedBy,
			&x.PeerID, &x.PeerName, &x.PeerAvatar, &x.LastMessage, &x.LastMessageTime, &x.MembersCount); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, nil
}

func (r *Repository) CreateRoom(ctx context.Context, name, t, createdBy string, members []string) (*Room, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil { return nil, err }
	defer tx.Rollback(ctx)
	room := &Room{Name: name, Type: t, CreatedBy: createdBy}
	if err := tx.QueryRow(ctx,
		`INSERT INTO rooms (name,type,created_by) VALUES ($1,$2,$3) RETURNING id`,
		name, t, createdBy).Scan(&room.ID); err != nil { return nil, err }
	if _, err := tx.Exec(ctx,
		`INSERT INTO room_members (room_id,user_id,role) VALUES ($1,$2,'admin')`,
		room.ID, createdBy); err != nil { return nil, err }
	for _, m := range members {
		if m == createdBy { continue }
		tx.Exec(ctx, `INSERT INTO room_members (room_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, room.ID, m)
	}
	room.MembersCount = len(members) + 1
	return room, tx.Commit(ctx)
}

func (r *Repository) IsMember(ctx context.Context, roomID, userID string) (bool, error) {
	var n int
	err := r.db.QueryRow(ctx,
		`SELECT COUNT(*) FROM room_members WHERE room_id=$1 AND user_id=$2`,
		roomID, userID).Scan(&n)
	return n > 0, err
}

func (r *Repository) GetMemberIDs(ctx context.Context, roomID string) ([]string, error) {
	rows, err := r.db.Query(ctx, `SELECT user_id::text FROM room_members WHERE room_id=$1`, roomID)
	if err != nil { return nil, err }
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil { return nil, err }
		out = append(out, id)
	}
	return out, nil
}

func (r *Repository) AddMember(ctx context.Context, roomID, userID string) error {
	_, err := r.db.Exec(ctx,
		`INSERT INTO room_members (room_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
		roomID, userID)
	return err
}

func (r *Repository) RemoveMember(ctx context.Context, roomID, userID string) error {
	_, err := r.db.Exec(ctx,
		`DELETE FROM room_members WHERE room_id=$1 AND user_id=$2`, roomID, userID)
	return err
}

func (r *Repository) GetMembers(ctx context.Context, roomID string) ([]RoomMember, error) {
	rows, err := r.db.Query(ctx,
		`SELECT u.id, u.username, COALESCE(u.display_name,''), rm.role
		 FROM room_members rm JOIN users u ON u.id=rm.user_id
		 WHERE rm.room_id=$1 ORDER BY rm.joined_at`, roomID)
	if err != nil { return nil, err }
	defer rows.Close()
	out := []RoomMember{}
	for rows.Next() {
		var m RoomMember
		if err := rows.Scan(&m.UserID, &m.Username, &m.DisplayName, &m.Role); err != nil { return nil, err }
		out = append(out, m)
	}
	return out, nil
}

func (r *Repository) SaveMessage(ctx context.Context, m *Message) error {
	return r.db.QueryRow(ctx,
		`INSERT INTO messages (room_id,sender_id,content,message_type,file_url,file_name,file_size,mime_type,parent_message_id)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
		 RETURNING id, created_at::text`,
		m.RoomID, m.SenderID, m.Content, m.Type,
		m.FileURL, m.FileName, m.FileSize, m.MimeType, m.ParentMessageID).
		Scan(&m.ID, &m.CreatedAt)
}

func (r *Repository) MarkDelivered(ctx context.Context, id string) error {
	_, err := r.db.Exec(ctx,
		`UPDATE messages SET delivered_at=NOW() WHERE id=$1 AND delivered_at IS NULL`, id)
	return err
}

func (r *Repository) MarkRoomRead(ctx context.Context, roomID, userID string) error {
	_, err := r.db.Exec(ctx, `
		UPDATE messages
		SET read_at = NOW(), delivered_at = COALESCE(delivered_at, NOW())
		WHERE room_id=$1 AND sender_id!=$2 AND read_at IS NULL`,
		roomID, userID)
	return err
}

func (r *Repository) GetMessages(ctx context.Context, roomID string, limit int) ([]Message, error) {
	if limit <= 0 || limit > 500 { limit = 100 }
	rows, err := r.db.Query(ctx, `
		SELECT m.id, m.room_id, m.sender_id, COALESCE(u.display_name, u.username),
		       COALESCE(m.content,''), m.message_type,
		       m.file_url, m.file_name, m.file_size, m.mime_type,
		       m.parent_message_id::text, COALESCE(NULLIF(p.content, ''), p.file_name, 'Сообщение'),
		       m.edited_at::text, m.deleted_at::text, m.delivered_at::text, m.read_at::text, m.created_at::text
		FROM messages m
		LEFT JOIN users u ON u.id=m.sender_id
		LEFT JOIN messages p ON p.id = m.parent_message_id
		WHERE m.room_id=$1 AND m.parent_message_id IS NULL
		ORDER BY m.created_at DESC LIMIT $2`, roomID, limit)
	if err != nil { return nil, err }
	defer rows.Close()
	out := []Message{}
	for rows.Next() {
		var x Message
		if err := rows.Scan(
			&x.ID, &x.RoomID, &x.SenderID, &x.SenderName, &x.Content, &x.Type,
			&x.FileURL, &x.FileName, &x.FileSize, &x.MimeType,
			&x.ParentMessageID, &x.ParentMessageContent,
			&x.EditedAt, &x.DeletedAt, &x.DeliveredAt, &x.ReadAt, &x.CreatedAt,
		); err != nil { return nil, err }
		out = append(out, x)
	}
	for i, j := 0, len(out)-1; i < j; i, j = i+1, j-1 { out[i], out[j] = out[j], out[i] }
	return out, nil
}

func (r *Repository) GetReplies(ctx context.Context, parentID string) ([]Message, error) {
	rows, err := r.db.Query(ctx, `
		SELECT m.id, m.room_id, m.sender_id, COALESCE(u.display_name, u.username),
		       COALESCE(m.content,''), m.message_type,
		       m.file_url, m.file_name, m.file_size, m.mime_type,
		       m.parent_message_id::text, COALESCE(NULLIF(p.content, ''), p.file_name, 'Сообщение'),
		       m.edited_at::text, m.deleted_at::text, m.delivered_at::text, m.read_at::text, m.created_at::text
		FROM messages m
		LEFT JOIN users u ON u.id=m.sender_id
		LEFT JOIN messages p ON p.id = m.parent_message_id
		WHERE m.parent_message_id=$1
		ORDER BY m.created_at`, parentID)
	if err != nil { return nil, err }
	defer rows.Close()
	out := []Message{}
	for rows.Next() {
		var x Message
		if err := rows.Scan(
			&x.ID, &x.RoomID, &x.SenderID, &x.SenderName, &x.Content, &x.Type,
			&x.FileURL, &x.FileName, &x.FileSize, &x.MimeType,
			&x.ParentMessageID, &x.ParentMessageContent,
			&x.EditedAt, &x.DeletedAt, &x.DeliveredAt, &x.ReadAt, &x.CreatedAt,
		); err != nil { return nil, err }
		out = append(out, x)
	}
	return out, nil
}

func (r *Repository) GetMessage(ctx context.Context, id string) (*Message, error) {
	var x Message
	err := r.db.QueryRow(ctx, `
		SELECT m.id, m.room_id, m.sender_id, COALESCE(u.display_name, u.username),
		       COALESCE(m.content,''), m.message_type,
		       m.file_url, m.file_name, m.file_size, m.mime_type,
		       m.parent_message_id::text, COALESCE(NULLIF(p.content, ''), p.file_name, 'Сообщение'),
		       m.edited_at::text, m.deleted_at::text, m.delivered_at::text, m.read_at::text, m.created_at::text
		FROM messages m
		LEFT JOIN users u ON u.id=m.sender_id
		LEFT JOIN messages p ON p.id = m.parent_message_id
		WHERE m.id=$1`, id).
		Scan(&x.ID, &x.RoomID, &x.SenderID, &x.SenderName, &x.Content, &x.Type,
			&x.FileURL, &x.FileName, &x.FileSize, &x.MimeType,
			&x.ParentMessageID, &x.ParentMessageContent,
			&x.EditedAt, &x.DeletedAt, &x.DeliveredAt, &x.ReadAt, &x.CreatedAt)
	if err != nil { return nil, err }
	return &x, nil
}

func (r *Repository) UpdateMessage(ctx context.Context, id, userID, content string) (*Message, error) {
	res, err := r.db.Exec(ctx, `
		UPDATE messages SET content=$1, edited_at=NOW()
		WHERE id=$2 AND sender_id=$3 AND deleted_at IS NULL`, content, id, userID)
	if err != nil { return nil, err }
	if res.RowsAffected() == 0 { return nil, ErrForbidden }
	return r.GetMessage(ctx, id)
}

func (r *Repository) DeleteMessage(ctx context.Context, id, userID string, isAdmin bool) error {
	var q string
	var args []interface{}
	if isAdmin {
		q = `UPDATE messages SET deleted_at=NOW() WHERE id=$1 AND deleted_at IS NULL`
		args = []interface{}{id}
	} else {
		q = `UPDATE messages SET deleted_at=NOW() WHERE id=$1 AND sender_id=$2 AND deleted_at IS NULL`
		args = []interface{}{id, userID}
	}
	res, err := r.db.Exec(ctx, q, args...)
	if err != nil { return err }
	if res.RowsAffected() == 0 { return ErrForbidden }
	return nil
}

func (r *Repository) FindOrCreateDM(ctx context.Context, user1, user2 string) (*Room, error) {
	var roomID string
	err := r.db.QueryRow(ctx, `
		SELECT r.id FROM rooms r
		JOIN room_members rm1 ON rm1.room_id = r.id AND rm1.user_id = $1
		JOIN room_members rm2 ON rm2.room_id = r.id AND rm2.user_id = $2
		WHERE r.type = 'private' LIMIT 1`, user1, user2).Scan(&roomID)
	if err == nil {
		return &Room{ID: roomID, Type: "private"}, nil
	}
	tx, err := r.db.Begin(ctx)
	if err != nil { return nil, err }
	defer tx.Rollback(ctx)
	room := &Room{Name: "", Type: "private", CreatedBy: user1}
	if err := tx.QueryRow(ctx,
		`INSERT INTO rooms (type, created_by) VALUES ('private', $1) RETURNING id`,
		user1).Scan(&room.ID); err != nil { return nil, err }
	tx.Exec(ctx, `INSERT INTO room_members (room_id, user_id) VALUES ($1, $2)`, room.ID, user1)
	tx.Exec(ctx, `INSERT INTO room_members (room_id, user_id) VALUES ($1, $2)`, room.ID, user2)
	return room, tx.Commit(ctx)
}

// утилита — строка времени
func nowString() *string {
	s := time.Now().Format(time.RFC3339)
	return &s
}
