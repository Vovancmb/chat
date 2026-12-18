package webdav

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	xwebdav "golang.org/x/net/webdav"
	"a22-messenger/internal/auth"
)

type Handler struct {
	root       string
	authSvc    *auth.Service
	davHandler *xwebdav.Handler
}

func NewHandler(root string, authSvc *auth.Service) *Handler {
	return &Handler{
		root:    root,
		authSvc: authSvc,
		davHandler: &xwebdav.Handler{
			FileSystem: xwebdav.Dir(root),
			LockSystem: xwebdav.NewMemLS(), // один на всё время работы
		},
	}
}

// ServeHTTP: URL = /webdav/{docID}/{filename}
func (h *Handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// --- Аутентификация (Basic Auth) ---
	user, pass, ok := r.BasicAuth()
	if !ok || user == "" || pass == "" {
		w.Header().Set("WWW-Authenticate", `Basic realm="A22 WebDAV"`)
		http.Error(w, "auth required", 401)
		return
	}

	var userID string
	// pass может быть JWT (из URL) или обычным паролем пользователя
	if strings.HasPrefix(pass, "eyJ") {
		claims, err := h.authSvc.ParseToken(pass)
		if err != nil {
			w.Header().Set("WWW-Authenticate", `Basic realm="A22 WebDAV"`)
			http.Error(w, "invalid token", 401)
			return
		}
		userID = claims.UserID
	} else {
		_, u, err := h.authSvc.Login(context.Background(), user, pass)
		if err != nil {
			w.Header().Set("WWW-Authenticate", `Basic realm="A22 WebDAV"`)
			http.Error(w, "invalid credentials", 401)
			return
		}
		userID = u.ID
	}

	// --- Разбор пути: /webdav/{docID}/{filename} ---
	trimmed := strings.TrimPrefix(r.URL.Path, "/webdav/")
	parts := strings.SplitN(trimmed, "/", 2)
	if len(parts) < 2 {
		http.Error(w, "bad path", 400)
		return
	}
	docID := parts[0]
	filename := parts[1]

	// --- Проверка доступа: docID существует и пользователь имеет право ---
	// (в этой версии просто проверяем существование файла)
	davRoot := h.root  // "office_files"
	fullPath := filepath.Join(davRoot, docID, filename)
	if _, err := os.Stat(filepath.Join(davRoot, docID)); err != nil {
		http.Error(w, "document not found", 404)
		return
	}

	_ = fullPath
	_ = userID

	// --- Прокидываем в webdav.Handler с новым URL ---
	r.URL.Path = "/" + docID + "/" + filename

	h.davHandler.ServeHTTP(w, r)
}
