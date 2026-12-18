package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"path/filepath"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"a22-messenger/internal/activity"
	"a22-messenger/internal/calendar"
	"a22-messenger/internal/meeting"
	"a22-messenger/internal/webdav"
	"a22-messenger/internal/office"
	"a22-messenger/internal/auth"
	"a22-messenger/internal/call"
	"a22-messenger/internal/chat"
	mw "a22-messenger/internal/middleware"
	"a22-messenger/internal/upload"
	"a22-messenger/internal/user"
	"a22-messenger/pkg/config"
	"a22-messenger/pkg/database"
)


// WebDAV-методы должны быть зарегистрированы в chi до создания роутера,
// иначе chi возвращает 405, не доходя до обработчика.
func init() {
	for _, m := range []string{"PROPFIND", "PROPPATCH", "MKCOL", "COPY", "MOVE", "LOCK", "UNLOCK"} {
		chi.RegisterMethod(m)
	}
}

func main() {
	cfg := config.Load()
	ctx := context.Background()

	db, err := database.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("db: %v", err)
	}
	defer db.Close()

	// --- Auth ---
	authRepo := auth.NewRepository(db.Pool)
	authSvc := auth.NewService(authRepo, cfg.JWTSecret)
	authHandler := auth.NewHandler(authSvc)

	// --- Chat ---
	chatRepo := chat.NewRepository(db.Pool)
	chatSvc := chat.NewService(chatRepo)
	hub := chat.NewHub()
	chatHandler := chat.NewHandler(chatSvc, chatRepo, hub)

	// --- User (админ) ---
	userHandler := user.NewHandler(db.Pool)
	officeHandler := office.NewHandler(db.Pool, "", "https://chat.a22mail.ru", "./office_files")
	webdavHandler := webdav.NewHandler("./office_files", authSvc)
	meetingHub := meeting.NewHub()
	meetingHandler := meeting.NewHandler(db.Pool, cfg.JWTSecret, "https://chat.a22mail.ru", meetingHub)
	activityHandler := activity.NewHandler(db.Pool)
	calendarHandler := calendar.NewHandler(db.Pool)

	// --- Call (звонки) ---
	callHub := call.NewCallHub()

	// --- Upload ---
	uploadDir := filepath.Join(".", "uploads")
	if err := os.MkdirAll(uploadDir, 0o755); err != nil {
		log.Fatalf("uploads dir: %v", err)
	}
	uploadHandler, err := upload.NewHandler(uploadDir, "/uploads")
	if err != nil {
		log.Fatalf("upload: %v", err)
	}

	// --- Router ---
	r := chi.NewRouter()
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	// CORS: разрешаем запросы с web-домена и из мобильных WebView (Capacitor)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins: []string{
			"https://chat.a22mail.ru", // веб-версия
			"https://localhost",       // Capacitor Android (androidScheme: 'https')
			"http://localhost",        // Capacitor Android (если androidScheme: 'http')
			"capacitor://localhost",   // Capacitor iOS
			"ionic://localhost",       // Ionic (старые версии)
		},
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS", "LOCK", "UNLOCK", "PROPFIND", "PROPPATCH", "COPY", "MOVE", "MKCOL"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-Requested-With", "Depth", "Timeout", "Lock-Token", "If", "Destination", "Overwrite", "X-Requested-With"},
		ExposedHeaders:   []string{"Link", "Content-Length"},
		AllowCredentials: true,
		MaxAge:           86400, // 24 часа для preflight-кеша
	}))

	// --- Публичные роуты ---
	r.Get("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok"}`))
	})
	r.Post("/api/login", authHandler.Login)
	r.Get("/api/office/download/{id}", officeHandler.Download)
	r.Handle("/webdav/*", webdavHandler)

	// Встречи — публичные
	r.Get("/api/meetings/public/{token}", meetingHandler.PublicInfo)
	r.Post("/api/meetings/public/verify", meetingHandler.PublicVerify)
	r.Post("/api/meetings/public/join", meetingHandler.PublicJoin)

	// Статика для загруженных файлов
	r.Handle("/uploads/*", http.StripPrefix("/uploads/", http.FileServer(http.Dir(uploadDir))))

	// WebSocket для звонков (собственная аутентификация через токен в query)
	r.Get("/ws/call", callHub.HandleWebSocket(authSvc))
	r.Get("/ws/meeting/{id}", meetingHub.ServeWS(meetingHandler))

	// --- Авторизованные роуты ---
	r.Group(func(r chi.Router) {
		r.Use(mw.JWTMiddleware(authSvc))

		// Профиль
		r.Get("/api/me", authHandler.Me)
		r.Post("/api/me/password", authHandler.ChangePassword)
		r.Post("/api/me/avatar", userHandler.UploadAvatar)

		// Чат (WebSocket + комнаты + сообщения)
		r.Get("/ws", chatHandler.HandleWebSocket)
		r.Get("/api/rooms", chatHandler.GetRooms)
		r.Get("/api/office/files", officeHandler.ListFiles)
		r.Get("/api/meetings", meetingHandler.List)
		r.Post("/api/meetings", meetingHandler.Create)
		r.Get("/api/meetings/{id}", meetingHandler.Get)
		r.Delete("/api/meetings/{id}", meetingHandler.Delete)
		r.Get("/api/meetings/{id}/participants", meetingHandler.GetParticipants)
		r.Post("/api/meetings/{id}/session", meetingHandler.GetOrganizerSession)
		r.Post("/api/meetings/{id}/start", meetingHandler.Start)
		r.Get("/api/office/folders", officeHandler.ListFolders)
		r.Post("/api/office/folders", officeHandler.CreateFolder)
		r.Delete("/api/office/folders/{id}", officeHandler.DeleteFolder)
		r.Put("/api/office/folders/move", officeHandler.MoveDocument)
		r.Post("/api/office/upload", officeHandler.Upload)
		r.Post("/api/office/create", officeHandler.Create)
			r.Get("/api/activity", activityHandler.List)
		r.Get("/api/calendar/events", calendarHandler.List)
		r.Post("/api/calendar/events", calendarHandler.Create)
		r.Put("/api/calendar/events/{id}", calendarHandler.Update)
		r.Delete("/api/calendar/events/{id}", calendarHandler.Delete)
		r.Post("/api/rooms", chatHandler.CreateRoom)
		r.Post("/api/dm", chatHandler.StartDM)
		r.Get("/api/rooms/{roomID}/messages", chatHandler.GetMessages)
		r.Get("/api/rooms/{id}/members", chatHandler.GetMembers)
		r.Post("/api/rooms/{id}/members", chatHandler.AddMember)
		r.Post("/api/rooms/{id}/leave", chatHandler.LeaveRoom)
		r.Delete("/api/rooms/{id}", chatHandler.DeleteRoom)

		r.Get("/api/messages/{id}/replies", chatHandler.GetReplies)
		r.Put("/api/messages/{id}", chatHandler.EditMessage)
		r.Delete("/api/messages/{id}", chatHandler.DeleteMessage)

		// Загрузка файлов
		r.Post("/api/upload", uploadHandler.Upload)

		// Список пользователей (для приглашений в чаты)
		r.Get("/api/users", userHandler.ListPublic)
	})

	// --- Админские роуты ---
	r.Group(func(r chi.Router) {
		r.Use(mw.JWTMiddleware(authSvc))
		r.Use(mw.RequireAdmin)

		r.Get("/api/admin/users", userHandler.List)
		r.Post("/api/admin/users", userHandler.Create)
		r.Put("/api/admin/users/{id}", userHandler.Update)
		r.Delete("/api/admin/users/{id}", userHandler.Delete)

		r.Post("/api/admin/users/{id}/block", userHandler.Block)
		r.Post("/api/admin/users/{id}/unblock", userHandler.Unblock)
		r.Post("/api/admin/users/{id}/reset-password", userHandler.ResetPassword)

		r.Get("/api/admin/stats", userHandler.Stats)
		r.Get("/api/admin/audit", userHandler.AuditLog)
	})

	log.Printf("listening on :%s", cfg.Port)
	log.Fatal(http.ListenAndServe(":"+cfg.Port, r))
}
