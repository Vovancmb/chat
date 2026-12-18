package auth

type ctxKey string

// UserKey — ключ контекста, куда JWTMiddleware кладёт *Claims.
// Живёт в пакете auth, чтобы auth/handler.go мог читать значение
// без импорта middleware (иначе возникает import cycle).
const UserKey ctxKey = "user"
