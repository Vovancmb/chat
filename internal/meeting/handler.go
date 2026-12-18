package meeting

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"a22-messenger/internal/auth"
	"a22-messenger/internal/middleware"
)

type Handler struct {
	db        *pgxpool.Pool
	jwtSecret []byte
	hub       *Hub
	baseURL   string
}

func NewHandler(db *pgxpool.Pool, jwtSecret, baseURL string, hub *Hub) *Handler {
	return &Handler{db: db, jwtSecret: []byte(jwtSecret), hub: hub, baseURL: strings.TrimRight(baseURL, "/")}
}

func genToken() string {
	b := make([]byte, 24)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func genCode() string {
	n, _ := rand.Int(rand.Reader, big.NewInt(10000))
	return fmt.Sprintf("%04d", n.Int64())
}

type createReq struct {
	Title         string   `json:"title"`
	Description   string   `json:"description"`
	StartTime     string   `json:"start_time"`
	EndTime       string   `json:"end_time"`
	ParticipantIDs []string `json:"participant_ids"`
}

// POST /api/meetings — создание встречи
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	var req createReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	req.Title = strings.TrimSpace(req.Title)
	if req.Title == "" { req.Title = "Встреча" }

	st, err := time.Parse(time.RFC3339, req.StartTime)
	if err != nil { http.Error(w, "неверная start_time", 400); return }
	en, err := time.Parse(time.RFC3339, req.EndTime)
	if err != nil { http.Error(w, "неверная end_time", 400); return }

	dur := en.Sub(st)
	if dur < 5*time.Minute || dur > 24*time.Hour {
		http.Error(w, "длительность от 5 мин до 24 часов", 400); return
	}

	token := genToken()
	code := genCode()

	var id string
	err = h.db.QueryRow(r.Context(), `
		INSERT INTO meetings (organizer_id, title, description, start_time, end_time, access_token, access_code)
		VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id::text
	`, c.UserID, req.Title, req.Description, st, en, token, code).Scan(&id)
	if err != nil { http.Error(w, err.Error(), 500); return }

	// Организатор как участник
	h.db.Exec(r.Context(), `
		INSERT INTO meeting_participants (meeting_id, user_id, display_name, is_organizer)
		VALUES ($1, $2, $3, true)
	`, id, c.UserID, c.Username)

	// Приглашённые
	for _, uid := range req.ParticipantIDs {
		if uid == c.UserID { continue }
		var uname string
		h.db.QueryRow(r.Context(), `SELECT COALESCE(display_name, username) FROM users WHERE id=$1`, uid).Scan(&uname)
		if uname == "" { continue }
		h.db.Exec(r.Context(), `
			INSERT INTO meeting_participants (meeting_id, user_id, display_name) VALUES ($1,$2,$3)
		`, id, uid, uname)
	}

	link := fmt.Sprintf("%s/meeting/%s", h.baseURL, token)
	json.NewEncoder(w).Encode(map[string]interface{}{
		"id": id, "title": req.Title, "start_time": st.Format(time.RFC3339),
		"end_time": en.Format(time.RFC3339), "access_token": token,
		"access_code": code, "link": link,
	})
}

// GET /api/meetings?from=&to= — список встреч пользователя (организатор или участник)
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	from := r.URL.Query().Get("from")
	to := r.URL.Query().Get("to")

	q := `
		SELECT m.id::text, m.title, COALESCE(m.description,''), m.start_time::text, m.end_time::text,
		       m.access_token, m.access_code, m.organizer_id::text,
		       COALESCE(u.display_name, u.username),
		       m.started_at::text
		FROM meetings m
		JOIN users u ON u.id = m.organizer_id
		WHERE EXISTS (
			SELECT 1 FROM meeting_participants mp WHERE mp.meeting_id = m.id AND mp.user_id = $1
		)`
	args := []interface{}{c.UserID}
	idx := 2
	if from != "" { q += fmt.Sprintf(" AND m.end_time >= $%d", idx); args = append(args, from); idx++ }
	if to != "" { q += fmt.Sprintf(" AND m.start_time <= $%d", idx); args = append(args, to); idx++ }
	q += ` ORDER BY m.start_time`

	rows, err := h.db.Query(r.Context(), q, args...)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer rows.Close()

	type DTO struct {
		ID          string  `json:"id"`
		Title       string  `json:"title"`
		Description string  `json:"description"`
		StartTime   string  `json:"start_time"`
		EndTime     string  `json:"end_time"`
		AccessToken string  `json:"access_token"`
		AccessCode  string  `json:"access_code"`
		OrganizerID string  `json:"organizer_id"`
		OrganizerName string `json:"organizer_name"`
		StartedAt   *string `json:"started_at,omitempty"`
	}
	out := []DTO{}
	for rows.Next() {
		var x DTO
		if err := rows.Scan(&x.ID, &x.Title, &x.Description, &x.StartTime, &x.EndTime,
			&x.AccessToken, &x.AccessCode, &x.OrganizerID, &x.OrganizerName, &x.StartedAt); err != nil {
			http.Error(w, err.Error(), 500); return
		}
		out = append(out, x)
	}
	json.NewEncoder(w).Encode(out)
}

// GET /api/meetings/{id} — детали
func (h *Handler) Get(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	id := chi.URLParam(r, "id")
	var ok bool
	h.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM meeting_participants WHERE meeting_id=$1 AND user_id=$2)`, id, c.UserID).Scan(&ok)
	if !ok { http.Error(w, "forbidden", 403); return }

	var title, desc, st, en, tok, code, orgName string
	var orgID string
	var started *string
	err := h.db.QueryRow(r.Context(), `
		SELECT m.title, COALESCE(m.description,''), m.start_time::text, m.end_time::text,
		       m.access_token, m.access_code, m.organizer_id::text,
		       COALESCE(u.display_name, u.username), m.started_at::text
		FROM meetings m JOIN users u ON u.id=m.organizer_id
		WHERE m.id=$1
	`, id).Scan(&title, &desc, &st, &en, &tok, &code, &orgID, &orgName, &started)
	if err != nil { http.Error(w, "not found", 404); return }

	json.NewEncoder(w).Encode(map[string]interface{}{
		"id": id, "title": title, "description": desc,
		"start_time": st, "end_time": en, "access_token": tok, "access_code": code,
		"organizer_id": orgID, "organizer_name": orgName, "started_at": started,
	})
}

// DELETE /api/meetings/{id} — удалить (только организатор)
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	id := chi.URLParam(r, "id")
	res, err := h.db.Exec(r.Context(), `DELETE FROM meetings WHERE id=$1 AND organizer_id=$2`, id, c.UserID)
	if err != nil { http.Error(w, err.Error(), 500); return }
	if n, _ := res.RowsAffected(); n == 0 { http.Error(w, "forbidden", 403); return }
	w.WriteHeader(204)
}

// GET /api/meetings/public/{token} — метаданные для страницы внешнего входа
// (без авторизации)
func (h *Handler) PublicInfo(w http.ResponseWriter, r *http.Request) {
	token := chi.URLParam(r, "token")
	var id, title, orgName, st, en string
	var started *string
	err := h.db.QueryRow(r.Context(), `
		SELECT m.id::text, m.title, COALESCE(u.display_name, u.username),
		       m.start_time::text, m.end_time::text, m.started_at::text
		FROM meetings m JOIN users u ON u.id=m.organizer_id
		WHERE m.access_token=$1
	`, token).Scan(&id, &title, &orgName, &st, &en, &started)
	if err != nil { http.Error(w, "not found", 404); return }

	now := time.Now()
	stT, _ := time.Parse(time.RFC3339, strings.Replace(strings.Replace(st, " ", "T", 1), "+00", "+00:00", 1))
	// Парсим по-простому — используем время из БД как строку, клиент отформатирует
	json.NewEncoder(w).Encode(map[string]interface{}{
		"meeting_id": id, "title": title, "organizer_name": orgName,
		"start_time": st, "end_time": en,
		"status": computeStatus(now, st, en),
		"started_at": started,
	})
}

func computeStatus(now time.Time, st, en string) string {
	stT, e1 := time.Parse(time.RFC3339Nano, st)
	enT, e2 := time.Parse(time.RFC3339Nano, en)
	if e1 != nil || e2 != nil {
		// fallback: "2026-12-18 10:00:00+00"
		stT, _ = time.Parse("2006-01-02 15:04:05.999999-07", st)
		enT, _ = time.Parse("2006-01-02 15:04:05.999999-07", en)
	}
	if now.After(enT) { return "ended" }
	if now.Before(stT) { return "upcoming" }
	return "ready"
}

// POST /api/meetings/public/verify — {access_token, code} → session
// Внешний пользователь вводит код, получает session_token для WS
func (h *Handler) PublicVerify(w http.ResponseWriter, r *http.Request) {
	var req struct {
		AccessToken string `json:"access_token"`
		Code        string `json:"code"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}

	var id, title, orgName, st, en, code string
	err := h.db.QueryRow(r.Context(), `
		SELECT m.id::text, m.title, COALESCE(u.display_name, u.username),
		       m.start_time::text, m.end_time::text, m.access_code
		FROM meetings m JOIN users u ON u.id=m.organizer_id
		WHERE m.access_token=$1
	`, req.AccessToken).Scan(&id, &title, &orgName, &st, &en, &code)
	if err != nil { http.Error(w, "встреча не найдена", 404); return }

	status := computeStatus(time.Now(), st, en)
	if status == "ended" { http.Error(w, "встреча уже завершена", 410); return }
	if status == "upcoming" {
		// Позволим ввести код, но пометим, что ещё рано
		// Возвращаем upcoming + время
		json.NewEncoder(w).Encode(map[string]interface{}{
			"meeting_id": id, "title": title, "organizer_name": orgName,
			"start_time": st, "end_time": en, "status": "upcoming",
		})
		return
	}

	if strings.TrimSpace(req.Code) != code {
		http.Error(w, "неверный код", 403); return
	}

	// Генерируем session_token для внешнего
	claims := jwt.MapClaims{
		"mid": id, "ext": true, "exp": time.Now().Add(24 * time.Hour).Unix(),
	}
	stok, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(h.jwtSecret)
	if err != nil { http.Error(w, err.Error(), 500); return }

	json.NewEncoder(w).Encode(map[string]interface{}{
		"meeting_id": id, "title": title, "organizer_name": orgName,
		"start_time": st, "end_time": en, "status": "ready",
		"session_token": stok,
	})
}

// POST /api/meetings/public/join — {meeting_id, session_token, name}
// Внешний вводит имя, становится участником
func (h *Handler) PublicJoin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		MeetingID    string `json:"meeting_id"`
		SessionToken string `json:"session_token"`
		Name         string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" { http.Error(w, "введите имя", 400); return }

	// Проверяем session_token
	tok, err := jwt.Parse(req.SessionToken, func(t *jwt.Token) (interface{}, error) {
		return h.jwtSecret, nil
	})
	if err != nil || !tok.Valid { http.Error(w, "invalid session", 401); return }
	claims, _ := tok.Claims.(jwt.MapClaims)
	if mid, _ := claims["mid"].(string); mid != req.MeetingID {
		http.Error(w, "session mismatch", 401); return
	}

	// Добавляем во встречу как внешнего
	_, err = h.db.Exec(r.Context(), `
		INSERT INTO meeting_participants (meeting_id, display_name) VALUES ($1, $2)
	`, req.MeetingID, req.Name)
	if err != nil { http.Error(w, err.Error(), 500); return }

	// Возвращаем новый session_token с именем
	newClaims := jwt.MapClaims{
		"mid": req.MeetingID, "ext": true, "name": req.Name,
		"exp": time.Now().Add(24 * time.Hour).Unix(),
	}
	newStok, _ := jwt.NewWithClaims(jwt.SigningMethodHS256, newClaims).SignedString(h.jwtSecret)

	json.NewEncoder(w).Encode(map[string]interface{}{
		"ok": true, "session_token": newStok, "name": req.Name,
	})
}

// POST /api/meetings/{id}/start — организатор стартует конференцию
func (h *Handler) Start(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	id := chi.URLParam(r, "id")

	var orgID string
	err := h.db.QueryRow(r.Context(), `SELECT organizer_id::text FROM meetings WHERE id=$1`, id).Scan(&orgID)
	if err != nil { http.Error(w, "not found", 404); return }
	if orgID != c.UserID { http.Error(w, "только организатор", 403); return }

	_, err = h.db.Exec(r.Context(),
		`UPDATE meetings SET started_at = COALESCE(started_at, NOW()) WHERE id=$1`, id)
	if err != nil { http.Error(w, err.Error(), 500); return }

	h.hub.BroadcastMeetingStarted(id)

	json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "started_at": time.Now().Format(time.RFC3339)})
}

// GET /api/meetings/{id}/participants — список участников
func (h *Handler) GetParticipants(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	id := chi.URLParam(r, "id")

	var ok bool
	h.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM meeting_participants WHERE meeting_id=$1 AND user_id=$2)`, id, c.UserID).Scan(&ok)
	if !ok { http.Error(w, "forbidden", 403); return }

	rows, err := h.db.Query(r.Context(), `
		SELECT display_name, COALESCE(user_id::text, ''), is_organizer, joined_at::text
		FROM meeting_participants WHERE meeting_id=$1
		ORDER BY is_organizer DESC, display_name
	`, id)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer rows.Close()

	out := []map[string]interface{}{}
	for rows.Next() {
		var name, uid string
		var isOrg bool
		var joined *string
		rows.Scan(&name, &uid, &isOrg, &joined)
		out = append(out, map[string]interface{}{
			"name": name, "user_id": uid, "is_organizer": isOrg, "joined_at": joined,
		})
	}
	json.NewEncoder(w).Encode(out)
}

// POST /api/meetings/{id}/session — организатор получает session_token
func (h *Handler) GetOrganizerSession(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	id := chi.URLParam(r, "id")

	var orgID string
	err := h.db.QueryRow(r.Context(), `SELECT organizer_id::text FROM meetings WHERE id=$1`, id).Scan(&orgID)
	if err != nil { http.Error(w, "not found", 404); return }
	if orgID != c.UserID { http.Error(w, "только организатор", 403); return }

	claims := jwt.MapClaims{
		"mid": id, "uid": c.UserID, "ext": false, "name": c.Username,
		"exp": time.Now().Add(24 * time.Hour).Unix(),
	}
	stok, _ := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(h.jwtSecret)

	json.NewEncoder(w).Encode(map[string]interface{}{
		"session_token": stok, "meeting_id": id,
	})
}

// ---------- Утилита: проверка session_token ----------

type SessionClaims struct {
	MeetingID string
	UserID    string
	Name      string
	External  bool
}

func (h *Handler) ParseSession(tokenStr string) (*SessionClaims, error) {
	tok, err := jwt.Parse(tokenStr, func(t *jwt.Token) (interface{}, error) {
		return h.jwtSecret, nil
	})
	if err != nil || !tok.Valid { return nil, fmt.Errorf("invalid session") }
	cl, _ := tok.Claims.(jwt.MapClaims)

	sc := &SessionClaims{}
	sc.MeetingID, _ = cl["mid"].(string)
	sc.UserID, _ = cl["uid"].(string)
	sc.Name, _ = cl["name"].(string)
	sc.External, _ = cl["ext"].(bool)
	return sc, nil
}
