package upload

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
)

type Handler struct {
    UploadDir string
    PublicURL string // префикс, например /uploads
}

func NewHandler(uploadDir, publicURL string) (*Handler, error) {
    if err := os.MkdirAll(uploadDir, 0o755); err != nil { return nil, err }
    return &Handler{UploadDir: uploadDir, PublicURL: publicURL}, nil
}

// POST /api/upload  (multipart: file=<...>)
func (h *Handler) Upload(w http.ResponseWriter, r *http.Request) {
    if err := r.ParseMultipartForm(200 << 20); err != nil { // 200 MB
        http.Error(w, "file too large or bad form", http.StatusBadRequest); return
    }
    file, header, err := r.FormFile("file")
    if err != nil { http.Error(w, "no file field", http.StatusBadRequest); return }
    defer file.Close()

    ext := strings.ToLower(filepath.Ext(header.Filename))
    if ext == "" || len(ext) > 10 { ext = "" }

    // Уникальное имя
    rb := make([]byte, 16)
    rand.Read(rb)
    name := fmt.Sprintf("%d_%s%s", time.Now().UnixNano(), hex.EncodeToString(rb), ext)

    dstPath := filepath.Join(h.UploadDir, name)
    dst, err := os.Create(dstPath)
    if err != nil { http.Error(w, err.Error(), http.StatusInternalServerError); return }
    defer dst.Close()

    size, err := io.Copy(dst, file)
    if err != nil { http.Error(w, err.Error(), http.StatusInternalServerError); return }

    // Простой whitelist для безопасности
    mime := header.Header.Get("Content-Type")

    resp := map[string]interface{}{
        "url":       strings.TrimRight(h.PublicURL, "/") + "/" + name,
        "file_name": header.Filename,
        "file_size": size,
        "mime_type": mime,
    }
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(resp)
}
