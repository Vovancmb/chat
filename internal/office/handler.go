package office

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"a22-messenger/internal/auth"
	"a22-messenger/internal/middleware"
)

type Handler struct {
	db        *pgxpool.Pool
	jwtSecret []byte
	baseURL   string
	uploadDir string
}

func NewHandler(db *pgxpool.Pool, jwtSecret, baseURL, uploadDir string) *Handler {
	os.MkdirAll(uploadDir, 0o755)
	return &Handler{
		db:        db,
		jwtSecret: []byte(jwtSecret),
		baseURL:   strings.TrimRight(baseURL, "/"),
		uploadDir: uploadDir,
	}
}

// GET /api/office/files?room_id=UUID
func (h *Handler) ListFiles(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	roomID := r.URL.Query().Get("room_id")

	query := `SELECT id::text, file_name, file_type, storage_path, created_at::text, COALESCE(folder_id::text, '')
	          FROM office_documents`
	args := []interface{}{}
	if roomID != "" {
		query += ` WHERE room_id = $1`
		args = append(args, roomID)
	} else {
		query += ` WHERE uploader_id = $1`
		args = append(args, c.UserID)
	}
	query += ` ORDER BY created_at DESC`

	rows, err := h.db.Query(r.Context(), query, args...)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer rows.Close()

	type FileDTO struct {
		ID        string `json:"id"`
		FileName  string `json:"file_name"`
		FileType  string `json:"file_type"`
		CreatedAt string `json:"created_at"`
		FolderID  string `json:"folder_id,omitempty"`
	}

	out := []FileDTO{}
	for rows.Next() {
		var f FileDTO
		var storagePath string
		if err := rows.Scan(&f.ID, &f.FileName, &f.FileType, &storagePath, &f.CreatedAt, &f.FolderID); err != nil {
			http.Error(w, err.Error(), 500); return
		}
		out = append(out, f)
	}
	json.NewEncoder(w).Encode(out)
}

// POST /api/office/upload (multipart: file, room_id)
func (h *Handler) Upload(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	if err := r.ParseMultipartForm(200 << 20); err != nil {
		http.Error(w, "file too large", 400); return
	}

	file, header, err := r.FormFile("file")
	if err != nil { http.Error(w, "no file", 400); return }
	defer file.Close()

	ext := strings.ToLower(strings.TrimPrefix(filepath.Ext(header.Filename), "."))
	if ext != "docx" && ext != "doc" && ext != "xlsx" && ext != "xls" && ext != "pptx" && ext != "ppt" {
		http.Error(w, "unsupported format", 400); return
	}

	rb := make([]byte, 16); rand.Read(rb)
	fname := fmt.Sprintf("%d_%s.%s", time.Now().UnixNano(), hex.EncodeToString(rb), ext)
	dstPath := filepath.Join(h.uploadDir, fname)

	dst, err := os.Create(dstPath)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer dst.Close()
	if _, err := io.Copy(dst, file); err != nil { http.Error(w, err.Error(), 500); return }

	roomID := r.FormValue("room_id")
	var roomIDPtr *string
	if roomID != "" { roomIDPtr = &roomID }

	var docID string
	err = h.db.QueryRow(r.Context(), `
		INSERT INTO office_documents (room_id, uploader_id, file_name, file_type, storage_path)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id::text
	`, roomIDPtr, c.UserID, header.Filename, ext, dstPath).Scan(&docID)
	if err != nil { http.Error(w, err.Error(), 500); return }

	w.WriteHeader(201)
	json.NewEncoder(w).Encode(map[string]string{"id": docID})
}

// GET /api/office/download/{id}
// Внутри JWT-группы (см. main.go), пользователь уже аутентифицирован.
func (h *Handler) Download(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")

	var storagePath, fileType string
	if err := h.db.QueryRow(r.Context(),
		`SELECT storage_path, file_type FROM office_documents WHERE id=$1`, id).
		Scan(&storagePath, &fileType); err != nil {
		http.Error(w, "not found", 404); return
	}

	contentTypes := map[string]string{
		"docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
		"doc":  "application/msword",
		"xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
		"xls":  "application/vnd.ms-excel",
		"pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
		"ppt":  "application/vnd.ms-powerpoint",
	}
	if ct, ok := contentTypes[fileType]; ok {
		w.Header().Set("Content-Type", ct)
	} else {
		w.Header().Set("Content-Type", "application/octet-stream")
	}
	w.Header().Set("Content-Disposition", "attachment")
	http.ServeFile(w, r, storagePath)
}



// POST /api/office/create
func (h *Handler) Create(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)

	var req struct {
		Type string `json:"type"`
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", 400); return
	}

	validTypes := map[string]bool{"docx": true, "xlsx": true, "pptx": true}
	if !validTypes[req.Type] {
		http.Error(w, "type must be docx|xlsx|pptx", 400); return
	}

	name := strings.TrimSpace(req.Name)
	if name == "" { name = "Новый документ" }
	if !strings.HasSuffix(strings.ToLower(name), "."+req.Type) {
		name = name + "." + req.Type
	}

	templatePath := filepath.Join("office_templates", "empty."+req.Type)
	if _, err := os.Stat(templatePath); err != nil {
		http.Error(w, "template not found: "+templatePath, 500); return
	}

	rb := make([]byte, 16)
	rand.Read(rb)
	fname := fmt.Sprintf("%d_%s.%s", time.Now().UnixNano(), hex.EncodeToString(rb), req.Type)
	dstPath := filepath.Join(h.uploadDir, fname)

	src, err := os.Open(templatePath)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer src.Close()

	dst, err := os.Create(dstPath)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer dst.Close()

	if _, err := io.Copy(dst, src); err != nil { http.Error(w, err.Error(), 500); return }

	var docID string
	err = h.db.QueryRow(r.Context(), `
		INSERT INTO office_documents (room_id, uploader_id, file_name, file_type, storage_path)
		VALUES (NULL, $1, $2, $3, '') RETURNING id::text
	`, c.UserID, name, req.Type).Scan(&docID)
	if err != nil { http.Error(w, err.Error(), 500); return }

	// После получения ID — создаём папку и копируем файл туда
	folder := filepath.Join("office_files", docID)
	if err := os.MkdirAll(folder, 0o755); err != nil {
		http.Error(w, err.Error(), 500); return
	}
	finalPath := filepath.Join(folder, name)
	if err := os.Rename(dstPath, finalPath); err != nil {
		// fallback: копирование
		src2, _ := os.Open(dstPath); defer src2.Close()
		dst2, _ := os.Create(finalPath); defer dst2.Close()
		io.Copy(dst2, src2)
		os.Remove(dstPath)
	}
	h.db.Exec(r.Context(), `UPDATE office_documents SET storage_path=$1 WHERE id=$2`, finalPath, docID)
	_ = dstPath
	_ = folder

	w.WriteHeader(201)
	json.NewEncoder(w).Encode(map[string]string{
		"id": docID, "file_name": name, "file_type": req.Type,
	})
}
