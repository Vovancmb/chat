package calendar

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"a22-messenger/internal/auth"
	"a22-messenger/internal/middleware"
)

type Handler struct{ db *pgxpool.Pool }

func NewHandler(db *pgxpool.Pool) *Handler { return &Handler{db: db} }

type Event struct {
	ID          string  `json:"id"`
	UserID      string  `json:"user_id"`
	Title       string  `json:"title"`
	Description string  `json:"description"`
	Location    string  `json:"location"`
	StartTime   string  `json:"start_time"`
	EndTime     string  `json:"end_time"`
	Color       string  `json:"color"`
	AllDay      bool    `json:"all_day"`
}

var allowedColors = map[string]bool{
	"purple": true, "pink": true, "blue": true,
	"green": true, "yellow": true, "red": true, "gray": true,
}

// GET /api/calendar/events?from=ISO&to=ISO
func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)

	fromStr := r.URL.Query().Get("from")
	toStr := r.URL.Query().Get("to")

	var fromT, toT time.Time
	var err error
	if fromStr != "" { fromT, err = time.Parse(time.RFC3339, fromStr) }
	if toStr != "" { toT, err = time.Parse(time.RFC3339, toStr) }

	query := `
		SELECT id::text, user_id::text, title, COALESCE(description,''), COALESCE(location,''),
		       start_time::text, end_time::text, color, all_day
		FROM calendar_events
		WHERE user_id = $1`
	args := []interface{}{c.UserID}

	if !fromT.IsZero() && !toT.IsZero() {
		query += ` AND end_time >= $2 AND start_time <= $3`
		args = append(args, fromT, toT)
	}
	query += ` ORDER BY start_time`

	rows, err := h.db.Query(r.Context(), query, args...)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer rows.Close()

	out := []Event{}
	for rows.Next() {
		var e Event
		if err := rows.Scan(&e.ID, &e.UserID, &e.Title, &e.Description, &e.Location,
			&e.StartTime, &e.EndTime, &e.Color, &e.AllDay); err != nil {
			http.Error(w, err.Error(), 500); return
		}
		out = append(out, e)
	}
	json.NewEncoder(w).Encode(out)
}

type createReq struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Location    string `json:"location"`
	StartTime   string `json:"start_time"`
	EndTime     string `json:"end_time"`
	Color       string `json:"color"`
	AllDay      bool   `json:"all_day"`
}

// POST /api/calendar/events
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	var req createReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	req.Title = strings.TrimSpace(req.Title)
	if req.Title == "" { http.Error(w, "название обязательно", 400); return }
	if req.Color == "" || !allowedColors[req.Color] { req.Color = "purple" }

	st, err := time.Parse(time.RFC3339, req.StartTime)
	if err != nil { http.Error(w, "неверная start_time", 400); return }
	en, err := time.Parse(time.RFC3339, req.EndTime)
	if err != nil { http.Error(w, "неверная end_time", 400); return }
	if !en.After(st) { http.Error(w, "end_time должно быть после start_time", 400); return }

	var e Event
	err = h.db.QueryRow(r.Context(), `
		INSERT INTO calendar_events (user_id, title, description, location, start_time, end_time, color, all_day)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
		RETURNING id::text, user_id::text, title, COALESCE(description,''), COALESCE(location,''),
		          start_time::text, end_time::text, color, all_day
	`, c.UserID, req.Title, req.Description, req.Location, st, en, req.Color, req.AllDay).
		Scan(&e.ID, &e.UserID, &e.Title, &e.Description, &e.Location, &e.StartTime, &e.EndTime, &e.Color, &e.AllDay)
	if err != nil { http.Error(w, err.Error(), 500); return }

	w.WriteHeader(201)
	json.NewEncoder(w).Encode(e)
}

type updateReq struct {
	Title       *string `json:"title"`
	Description *string `json:"description"`
	Location    *string `json:"location"`
	StartTime   *string `json:"start_time"`
	EndTime     *string `json:"end_time"`
	Color       *string `json:"color"`
	AllDay      *bool   `json:"all_day"`
}

// PUT /api/calendar/events/{id}
func (h *Handler) Update(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	id := chi.URLParam(r, "id")
	var req updateReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}

	// проверяем владельца
	var owner string
	if err := h.db.QueryRow(r.Context(), `SELECT user_id::text FROM calendar_events WHERE id=$1`, id).Scan(&owner); err != nil {
		http.Error(w, "not found", 404); return
	}
	if owner != c.UserID { http.Error(w, "forbidden", 403); return }

	if req.Title != nil { h.db.Exec(r.Context(), `UPDATE calendar_events SET title=$1, updated_at=NOW() WHERE id=$2`, *req.Title, id) }
	if req.Description != nil { h.db.Exec(r.Context(), `UPDATE calendar_events SET description=$1 WHERE id=$2`, *req.Description, id) }
	if req.Location != nil { h.db.Exec(r.Context(), `UPDATE calendar_events SET location=$1 WHERE id=$2`, *req.Location, id) }
	if req.Color != nil && allowedColors[*req.Color] { h.db.Exec(r.Context(), `UPDATE calendar_events SET color=$1 WHERE id=$2`, *req.Color, id) }
	if req.AllDay != nil { h.db.Exec(r.Context(), `UPDATE calendar_events SET all_day=$1 WHERE id=$2`, *req.AllDay, id) }
	if req.StartTime != nil { h.db.Exec(r.Context(), `UPDATE calendar_events SET start_time=$1 WHERE id=$2`, *req.StartTime, id) }
	if req.EndTime != nil { h.db.Exec(r.Context(), `UPDATE calendar_events SET end_time=$1 WHERE id=$2`, *req.EndTime, id) }

	var e Event
	err := h.db.QueryRow(r.Context(), `
		SELECT id::text, user_id::text, title, COALESCE(description,''), COALESCE(location,''),
		       start_time::text, end_time::text, color, all_day
		FROM calendar_events WHERE id=$1
	`, id).Scan(&e.ID, &e.UserID, &e.Title, &e.Description, &e.Location, &e.StartTime, &e.EndTime, &e.Color, &e.AllDay)
	if err != nil { http.Error(w, "not found", 404); return }
	json.NewEncoder(w).Encode(e)
}

// DELETE /api/calendar/events/{id}
func (h *Handler) Delete(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	id := chi.URLParam(r, "id")

	var owner string
	if err := h.db.QueryRow(r.Context(), `SELECT user_id::text FROM calendar_events WHERE id=$1`, id).Scan(&owner); err != nil {
		http.Error(w, "not found", 404); return
	}
	if owner != c.UserID { http.Error(w, "forbidden", 403); return }

	h.db.Exec(r.Context(), `DELETE FROM calendar_events WHERE id=$1`, id)
	w.WriteHeader(204)
}
