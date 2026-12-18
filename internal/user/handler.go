package user

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"

	"a22-messenger/internal/auth"
	"a22-messenger/internal/middleware"
)

type Handler struct{ db *pgxpool.Pool }

func NewHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

type UserDTO struct {
	ID                 string  `json:"id"`
	Username           string  `json:"username"`
	DisplayName        string  `json:"display_name"`
	Role               string  `json:"role"`
	IsBlocked          bool    `json:"is_blocked"`
	BlockedReason      *string `json:"blocked_reason,omitempty"`
	MustChangePassword bool    `json:"must_change_password"`
	CreatedAt          string  `json:"created_at"`
	LastLoginAt        *string `json:"last_login_at,omitempty"`
	LastMessage        *string `json:"last_message,omitempty"`
	LastMessageTime    *string `json:"last_message_time,omitempty"`
	AvatarURL          *string `json:"avatar_url,omitempty"`
}

// GET /api/users — список для приглашений/контактов (без admin-полей)
func (h *Handler) ListPublic(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	myID := c.UserID

	// Сложный запрос: достаем всех юзеров + последнее сообщение в ЛС с ними
	query := `
		SELECT u.id, u.username, COALESCE(u.display_name,''), u.role, u.is_blocked,
		       u.blocked_reason, u.must_change_password, u.created_at::text, u.last_login_at::text, u.avatar_url,
		       (SELECT COALESCE(m.content, '📎 Файл/Вложение') FROM messages m
		        JOIN rooms r ON m.room_id = r.id
		        JOIN room_members rm1 ON rm1.room_id = r.id AND rm1.user_id = $1
		        JOIN room_members rm2 ON rm2.room_id = r.id AND rm2.user_id = u.id
		        WHERE r.type = 'private' AND m.deleted_at IS NULL
		        ORDER BY m.created_at DESC LIMIT 1) as last_message,
		       (SELECT m.created_at::text FROM messages m
		        JOIN rooms r ON m.room_id = r.id
		        JOIN room_members rm1 ON rm1.room_id = r.id AND rm1.user_id = $1
		        JOIN room_members rm2 ON rm2.room_id = r.id AND rm2.user_id = u.id
		        WHERE r.type = 'private' AND m.deleted_at IS NULL
		        ORDER BY m.created_at DESC LIMIT 1) as last_message_time
		FROM users u
		WHERE u.is_blocked = false AND u.id != $1
		ORDER BY last_message_time DESC NULLS LAST, u.username ASC
	`

	rows, err := h.db.Query(r.Context(), query, myID)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	defer rows.Close()

	out := []UserDTO{}
	for rows.Next() {
		var u UserDTO
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.IsBlocked,
			&u.BlockedReason, &u.MustChangePassword, &u.CreatedAt, &u.LastLoginAt,
			&u.AvatarURL, &u.LastMessage, &u.LastMessageTime); err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		out = append(out, u)
	}
	json.NewEncoder(w).Encode(out)
}

// ---------------- Admin API ----------------

// GET /api/admin/users
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	filter := r.URL.Query().Get("filter")

	query := `SELECT id, username, COALESCE(display_name,''), role, is_blocked,
	                 blocked_reason, must_change_password, created_at::text, last_login_at::text
	          FROM users WHERE 1=1`
	args := []interface{}{}
	i := 1

	if q != "" {
		query += fmt.Sprintf(` AND (username ILIKE $%d OR display_name ILIKE $%d)`, i, i)
		args = append(args, "%"+q+"%")
		i++
	}
	switch filter {
	case "active": query += ` AND is_blocked = false`
	case "blocked": query += ` AND is_blocked = true`
	case "admin": query += ` AND role = 'admin'`
	}
	query += ` ORDER BY created_at DESC`

	rows, err := h.db.Query(r.Context(), query, args...)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer rows.Close()
	out := []UserDTO{}
	for rows.Next() {
		var u UserDTO
		if err := rows.Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.IsBlocked,
			&u.BlockedReason, &u.MustChangePassword, &u.CreatedAt, &u.LastLoginAt); err != nil {
			http.Error(w, err.Error(), 500); return
		}
		out = append(out, u)
	}
	json.NewEncoder(w).Encode(out)
}

type createReq struct {
	Username    string `json:"username"`
	Password    string `json:"password"`
	DisplayName string `json:"display_name"`
	Role        string `json:"role"`
}

func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	var req createReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	if len(req.Username) < 3 || len(req.Password) < 6 {
		http.Error(w, "username ≥3, password ≥6", 400); return
	}
	if req.DisplayName == "" { req.DisplayName = req.Username }
	if req.Role == "" { req.Role = "member" }
	if req.Role != "admin" && req.Role != "member" {
		http.Error(w, "role: admin|member", 400); return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil { http.Error(w, err.Error(), 500); return }

	var u UserDTO
	err = h.db.QueryRow(r.Context(),
		`INSERT INTO users (username, password_hash, display_name, role, must_change_password)
		 VALUES ($1,$2,$3,$4,true)
		 RETURNING id, username, COALESCE(display_name,''), role, is_blocked,
		           blocked_reason, must_change_password, created_at::text, last_login_at::text`,
		req.Username, string(hash), req.DisplayName, req.Role).
		Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.IsBlocked,
			&u.BlockedReason, &u.MustChangePassword, &u.CreatedAt, &u.LastLoginAt)
	if err != nil { http.Error(w, err.Error(), 409); return }

	h.audit(r, "create_user", u.ID, u.Username, map[string]interface{}{"role": req.Role})
	w.WriteHeader(201)
	json.NewEncoder(w).Encode(u)
}

type updateReq struct {
	DisplayName *string `json:"display_name,omitempty"`
	Role        *string `json:"role,omitempty"`
}

func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	id := chiID(r)
	if id == "" { http.Error(w, "id required", 400); return }
	var req updateReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	if req.DisplayName != nil {
		h.db.Exec(r.Context(), `UPDATE users SET display_name=$1 WHERE id=$2`, *req.DisplayName, id)
	}
	if req.Role != nil {
		if *req.Role != "admin" && *req.Role != "member" {
			http.Error(w, "role: admin|member", 400); return
		}
		h.db.Exec(r.Context(), `UPDATE users SET role=$1 WHERE id=$2`, *req.Role, id)
		h.audit(r, "change_role", id, "", map[string]interface{}{"new_role": *req.Role})
	}
	h.returnUser(w, r, id)
}

type blockReq struct { Reason string `json:"reason"` }

func (h *Handler) Block(w http.ResponseWriter, r *http.Request) {
	id := chiID(r)
	if id == "" { http.Error(w, "id required", 400); return }
	var req blockReq
	json.NewDecoder(r.Body).Decode(&req)
	var username string
	h.db.QueryRow(r.Context(), `SELECT username FROM users WHERE id=$1`, id).Scan(&username)
	h.db.Exec(r.Context(), `UPDATE users SET is_blocked=true, blocked_at=NOW(), blocked_reason=$1 WHERE id=$2`, req.Reason, id)
	h.audit(r, "block_user", id, username, map[string]interface{}{"reason": req.Reason})
	h.returnUser(w, r, id)
}

func (h *Handler) Unblock(w http.ResponseWriter, r *http.Request) {
	id := chiID(r)
	if id == "" { http.Error(w, "id required", 400); return }
	var username string
	h.db.QueryRow(r.Context(), `SELECT username FROM users WHERE id=$1`, id).Scan(&username)
	h.db.Exec(r.Context(), `UPDATE users SET is_blocked=false, blocked_at=NULL, blocked_reason=NULL WHERE id=$1`, id)
	h.audit(r, "unblock_user", id, username, nil)
	h.returnUser(w, r, id)
}

type resetPwdReq struct {
	Password string `json:"password"`
}

func (h *Handler) ResetPassword(w http.ResponseWriter, r *http.Request) {
	id := chiID(r)
	if id == "" { http.Error(w, "id required", 400); return }

	var req resetPwdReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	if len(req.Password) < 6 {
		http.Error(w, "пароль должен быть не менее 6 символов", 400); return
	}

	var username string
	if err := h.db.QueryRow(r.Context(), `SELECT username FROM users WHERE id=$1`, id).Scan(&username); err != nil {
		http.Error(w, "not found", 404); return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil { http.Error(w, err.Error(), 500); return }

	h.db.Exec(r.Context(), `UPDATE users SET password_hash=$1, must_change_password=true WHERE id=$2`, string(hash), id)
	h.audit(r, "reset_password", id, username, nil)
	w.WriteHeader(204)
}

func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	id := chiID(r)
	if id == "" { http.Error(w, "id required", 400); return }
	var username string
	h.db.QueryRow(r.Context(), `SELECT username FROM users WHERE id=$1`, id).Scan(&username)
	if username == "admin" { http.Error(w, "нельзя удалить admin", 403); return }
	h.db.Exec(r.Context(), `DELETE FROM users WHERE id=$1`, id)
	h.audit(r, "delete_user", id, username, nil)
	w.WriteHeader(204)
}

func (h *Handler) Stats(w http.ResponseWriter, r *http.Request) {
	var total, active, blocked, admins int
	h.db.QueryRow(r.Context(), `SELECT COUNT(*) FROM users`).Scan(&total)
	h.db.QueryRow(r.Context(), `SELECT COUNT(*) FROM users WHERE is_blocked=false`).Scan(&active)
	h.db.QueryRow(r.Context(), `SELECT COUNT(*) FROM users WHERE is_blocked=true`).Scan(&blocked)
	h.db.QueryRow(r.Context(), `SELECT COUNT(*) FROM users WHERE role='admin'`).Scan(&admins)
	json.NewEncoder(w).Encode(map[string]int{"total": total, "active": active, "blocked": blocked, "admins": admins})
}

type AuditDTO struct {
	ID             string                 `json:"id"`
	ActorUsername  *string                `json:"actor_username,omitempty"`
	Action         string                 `json:"action"`
	TargetUsername *string                `json:"target_username,omitempty"`
	Details        map[string]interface{} `json:"details,omitempty"`
	CreatedAt      string                 `json:"created_at"`
}

func (h *Handler) AuditLog(w http.ResponseWriter, r *http.Request) {
	rows, err := h.db.Query(r.Context(), `SELECT id, actor_username, action, target_username, details, created_at::text FROM admin_audit ORDER BY created_at DESC LIMIT 200`)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer rows.Close()
	out := []AuditDTO{}
	for rows.Next() {
		var a AuditDTO
		rows.Scan(&a.ID, &a.ActorUsername, &a.Action, &a.TargetUsername, &a.Details, &a.CreatedAt)
		out = append(out, a)
	}
	json.NewEncoder(w).Encode(out)
}

func (h *Handler) returnUser(w http.ResponseWriter, r *http.Request, id string) {
	var u UserDTO
	err := h.db.QueryRow(r.Context(),
		`SELECT id, username, COALESCE(display_name,''), role, is_blocked, blocked_reason, must_change_password, created_at::text, last_login_at::text
		 FROM users WHERE id=$1`, id).
		Scan(&u.ID, &u.Username, &u.DisplayName, &u.Role, &u.IsBlocked, &u.BlockedReason, &u.MustChangePassword, &u.CreatedAt, &u.LastLoginAt)
	if err != nil { http.Error(w, "not found", 404); return }
	json.NewEncoder(w).Encode(u)
}

func chiID(r *http.Request) string {
	if id := r.PathValue("id"); id != "" { return id }
	return r.URL.Query().Get("id")
}

func (h *Handler) audit(r *http.Request, action, targetID, targetUsername string, details map[string]interface{}) {
	c, _ := r.Context().Value(middleware.UserKey).(*auth.Claims)
	var actorID, actorUsername interface{}
	if c != nil { actorID = c.UserID; actorUsername = c.Username }
	h.db.Exec(r.Context(), `INSERT INTO admin_audit (actor_id, actor_username, action, target_id, target_username, details) VALUES ($1,$2,$3,$4,$5,$6)`, actorID, actorUsername, action, targetID, targetUsername, details)
}
