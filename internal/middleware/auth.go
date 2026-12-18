package middleware

import (
    "context"
    "net/http"
    "strings"
    "a22-messenger/internal/auth"
)

// UserKey — ре-экспорт auth.UserKey для существующего кода
// (chat, user и т.д. импортируют middleware и обращаются к middleware.UserKey).
const UserKey = auth.UserKey

func JWTMiddleware(svc *auth.Service) func(http.Handler) http.Handler {
    return func(next http.Handler) http.Handler {
        return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
            tokenStr := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
            if tokenStr == "" {
                tokenStr = r.URL.Query().Get("token")
            }
            if tokenStr == "" {
                http.Error(w, "unauthorized", http.StatusUnauthorized)
                return
            }
            claims, err := svc.ParseToken(tokenStr)
            if err != nil {
                http.Error(w, "unauthorized", http.StatusUnauthorized)
                return
            }
            c := context.WithValue(r.Context(), auth.UserKey, claims)
            next.ServeHTTP(w, r.WithContext(c))
        })
    }
}
