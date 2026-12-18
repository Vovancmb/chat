package office

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"a22-messenger/internal/auth"
	"a22-messenger/internal/middleware"
)

type FolderDTO struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	CreatedAt  string `json:"created_at"`
	FilesCount int    `json:"files_count"`
}

// GET /api/office/folders
func (h *Handler) ListFolders(w http.ResponseWriter, r *http.Request) {
	rows, err := h.db.Query(r.Context(), `
		SELECT f.id::text, f.name, f.created_at::text,
		       (SELECT COUNT(*) FROM office_documents d WHERE d.folder_id = f.id)
		FROM office_folders f
		ORDER BY f.name
	`)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer rows.Close()

	out := []FolderDTO{}
	for rows.Next() {
		var f FolderDTO
		if err := rows.Scan(&f.ID, &f.Name, &f.CreatedAt, &f.FilesCount); err != nil {
			http.Error(w, err.Error(), 500); return
		}
		out = append(out, f)
	}
	json.NewEncoder(w).Encode(out)
}

// POST /api/office/folders  { "name": "Отчёты" }
func (h *Handler) CreateFolder(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)

	var req struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		http.Error(w, "название обязательно", 400); return
	}

	var f FolderDTO
	err := h.db.QueryRow(r.Context(), `
		INSERT INTO office_folders (name, created_by)
		VALUES ($1, $2)
		RETURNING id::text, name, created_at::text
	`, req.Name, c.UserID).Scan(&f.ID, &f.Name, &f.CreatedAt)
	if err != nil { http.Error(w, err.Error(), 500); return }

	w.WriteHeader(201)
	json.NewEncoder(w).Encode(f)
}

// DELETE /api/office/folders/{id}
func (h *Handler) DeleteFolder(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" { http.Error(w, "id required", 400); return }

	h.db.Exec(r.Context(), `UPDATE office_documents SET folder_id=NULL WHERE folder_id=$1`, id)
	if _, err := h.db.Exec(r.Context(), `DELETE FROM office_folders WHERE id=$1`, id); err != nil {
		http.Error(w, err.Error(), 500); return
	}
	w.WriteHeader(204)
}

// PUT /api/office/folders/move  { "doc_id": "...", "folder_id": "..." | null }
func (h *Handler) MoveDocument(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DocID    string  `json:"doc_id"`
		FolderID *string `json:"folder_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}
	if req.DocID == "" {
		http.Error(w, "doc_id required", 400); return
	}

	_, err := h.db.Exec(r.Context(),
		`UPDATE office_documents SET folder_id=$1 WHERE id=$2`, req.FolderID, req.DocID)
	if err != nil { http.Error(w, err.Error(), 500); return }
	w.WriteHeader(204)
}
