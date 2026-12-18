package middleware

import (
    "net/http"
    "a22-messenger/internal/auth"
)

// RequireAdmin пропускает только пользователей с ролью admin.
// Должен идти ПОСЛЕ JWTMiddleware.
func RequireAdmin(next http.Handler) http.Handler {
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        claims, ok := r.Context().Value(UserKey).(*auth.Claims)
        if !ok || claims == nil || claims.Role != "admin" {
            http.Error(w, `{"error":"admin only"}`, http.StatusForbidden)
            return
        }
        next.ServeHTTP(w, r)
    })
}
