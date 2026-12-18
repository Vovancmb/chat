package user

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

	"a22-messenger/internal/auth"
	"a22-messenger/internal/middleware"
)

// POST /api/me/avatar  (multipart: file=<image>)
func (h *Handler) UploadAvatar(w http.ResponseWriter, r *http.Request) {
	c := r.Context().Value(middleware.UserKey).(*auth.Claims)
	if err := r.ParseMultipartForm(5 << 20); err != nil {
		http.Error(w, "file too large or bad form", 400); return
	}

	file, header, err := r.FormFile("file")
	if err != nil { http.Error(w, "no file", 400); return }
	defer file.Close()

	// Валидация расширения
	ext := strings.ToLower(filepath.Ext(header.Filename))
	validExt := map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".webp": true, ".gif": true}
	if !validExt[ext] {
		http.Error(w, "только jpg/png/webp/gif", 400); return
	}

	// Сохраняем в uploads/avatars/
	dir := filepath.Join("uploads", "avatars")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		http.Error(w, err.Error(), 500); return
	}

	rb := make([]byte, 8)
	rand.Read(rb)
	fname := fmt.Sprintf("%s_%d_%s%s", c.UserID, time.Now().Unix(), hex.EncodeToString(rb), ext)
	dstPath := filepath.Join(dir, fname)

	dst, err := os.Create(dstPath)
	if err != nil { http.Error(w, err.Error(), 500); return }
	defer dst.Close()
	if _, err := io.Copy(dst, file); err != nil {
		http.Error(w, err.Error(), 500); return
	}

	// Удаляем старый аватар (если был и это не тот же файл)
	var oldAvatar *string
	h.db.QueryRow(r.Context(), `SELECT avatar_url FROM users WHERE id=$1`, c.UserID).Scan(&oldAvatar)
	if oldAvatar != nil && strings.HasPrefix(*oldAvatar, "/uploads/avatars/") {
		oldPath := filepath.Join(".", strings.TrimPrefix(*oldAvatar, "/"))
		os.Remove(oldPath)
	}

	avatarURL := "/uploads/avatars/" + fname
	if _, err := h.db.Exec(r.Context(),
		`UPDATE users SET avatar_url=$1 WHERE id=$2`, avatarURL, c.UserID); err != nil {
		http.Error(w, err.Error(), 500); return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"avatar_url": avatarURL})
}
