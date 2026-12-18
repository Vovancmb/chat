package auth

import (
    "encoding/json"
    "net/http"
)

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

type loginReq struct {
    Username string `json:"username"`
    Password string `json:"password"`
}

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
    var req loginReq
    if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
        http.Error(w, "bad request", http.StatusBadRequest)
        return
    }
    token, u, err := h.svc.Login(r.Context(), req.Username, req.Password)
    if err != nil {
        http.Error(w, err.Error(), http.StatusUnauthorized)
        return
    }
    json.NewEncoder(w).Encode(map[string]interface{}{
        "token":                token,
        "user":                 u,
        "must_change_password": u.MustChangePassword,
    })
}

type changePwdReq struct {
    OldPassword string `json:"old_password"`
    NewPassword string `json:"new_password"`
}

func (h *Handler) ChangePassword(w http.ResponseWriter, r *http.Request) {
    c := r.Context().Value(UserKey).(*Claims)
    var req changePwdReq
    if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
        http.Error(w, "bad request", 400)
        return
    }
    if err := h.svc.ChangePassword(r.Context(), c.UserID, req.OldPassword, req.NewPassword); err != nil {
        http.Error(w, err.Error(), 400)
        return
    }
    w.WriteHeader(204)
}

// GET /api/me
func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
    c := r.Context().Value(UserKey).(*Claims)
    u, err := h.svc.repo.GetByID(r.Context(), c.UserID)
    if err != nil {
        http.Error(w, "not found", 404)
        return
    }
    json.NewEncoder(w).Encode(u)
}
