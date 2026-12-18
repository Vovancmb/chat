package auth

import (
    "context"
    "github.com/jackc/pgx/v5/pgxpool"
)

type User struct {
    ID                 string  `json:"id"`
    Username           string  `json:"username"`
    PasswordHash       string  `json:"-"`
    DisplayName        string  `json:"display_name"`
    Role               string  `json:"role"`
    IsBlocked          bool    `json:"is_blocked"`
    BlockedReason      *string `json:"blocked_reason,omitempty"`
    MustChangePassword bool    `json:"must_change_password"`
}

type Repository struct{ db *pgxpool.Pool }

func NewRepository(db *pgxpool.Pool) *Repository { return &Repository{db: db} }

func (r *Repository) CreateUser(ctx context.Context, username, hash, displayName string) (*User, error) {
    u := &User{Username: username, PasswordHash: hash, DisplayName: displayName}
    err := r.db.QueryRow(ctx,
        `INSERT INTO users (username, password_hash, display_name, must_change_password)
         VALUES ($1,$2,$3,true)
         RETURNING id, COALESCE(role,'member')`,
        username, hash, displayName).Scan(&u.ID, &u.Role)
    return u, err
}

func (r *Repository) GetByUsername(ctx context.Context, username string) (*User, error) {
    u := &User{}
    err := r.db.QueryRow(ctx,
        `SELECT id, username, password_hash, COALESCE(display_name,''), role,
                is_blocked, blocked_reason, must_change_password, avatar_url
         FROM users WHERE username=$1`,
        username).Scan(&u.ID, &u.Username, &u.PasswordHash, &u.DisplayName, &u.Role,
        &u.IsBlocked, &u.BlockedReason, &u.MustChangePassword, &u.AvatarURL)
    if err != nil { return nil, err }
    return u, nil
}

func (r *Repository) UpdateLastLogin(ctx context.Context, userID string) error {
    _, err := r.db.Exec(ctx, `UPDATE users SET last_login_at=NOW() WHERE id=$1`, userID)
    return err
}

func (r *Repository) UpdatePassword(ctx context.Context, userID, hash string) error {
    _, err := r.db.Exec(ctx,
        `UPDATE users SET password_hash=$1, must_change_password=false WHERE id=$2`,
        hash, userID)
    return err
}

func (r *Repository) GetByID(ctx context.Context, userID string) (*User, error) {
    u := &User{}
    err := r.db.QueryRow(ctx,
        `SELECT id, username, password_hash, COALESCE(display_name,''), role,
                is_blocked, blocked_reason, must_change_password, avatar_url
         FROM users WHERE id=$1`, userID).
        Scan(&u.ID, &u.Username, &u.PasswordHash, &u.DisplayName, &u.Role,
            &u.IsBlocked, &u.BlockedReason, &u.MustChangePassword, &u.AvatarURL)
    if err != nil { return nil, err }
    return u, nil
}
