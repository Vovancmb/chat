package auth

import (
    "context"
    "errors"
    "time"
    "github.com/golang-jwt/jwt/v5"
    "golang.org/x/crypto/bcrypt"
)

type Service struct {
    repo      *Repository
    jwtSecret []byte
}

func NewService(repo *Repository, secret string) *Service {
    return &Service{repo: repo, jwtSecret: []byte(secret)}
}

type Claims struct {
    UserID   string `json:"uid"`
    Username string `json:"un"`
    Role     string `json:"role"`
    jwt.RegisteredClaims
}

var (
    ErrBlocked          = errors.New("аккаунт заблокирован")
    ErrInvalidCreds     = errors.New("неверные учётные данные")
    ErrMustChangePasswd = errors.New("требуется смена пароля")
)

func (s *Service) Register(ctx context.Context, username, password, displayName string) (*User, error) {
    if len(username) < 3 || len(password) < 6 {
        return nil, errors.New("username ≥3 символа, пароль ≥6")
    }
    if displayName == "" { displayName = username }
    hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
    if err != nil { return nil, err }
    return s.repo.CreateUser(ctx, username, string(hash), displayName)
}

// Login возвращает (token, user, mustChangePassword, error)
func (s *Service) Login(ctx context.Context, username, password string) (string, *User, error) {
    u, err := s.repo.GetByUsername(ctx, username)
    if err != nil { return "", nil, ErrInvalidCreds }
    if u.IsBlocked {
        reason := ""
        if u.BlockedReason != nil { reason = *u.BlockedReason }
        if reason != "" {
            return "", nil, errors.New("аккаунт заблокирован: " + reason)
        }
        return "", nil, ErrBlocked
    }
    if err := bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(password)); err != nil {
        return "", nil, ErrInvalidCreds
    }
    _ = s.repo.UpdateLastLogin(ctx, u.ID)
    claims := Claims{
        UserID: u.ID, Username: u.Username, Role: u.Role,
        RegisteredClaims: jwt.RegisteredClaims{
            ExpiresAt: jwt.NewNumericDate(time.Now().Add(7 * 24 * time.Hour)),
            IssuedAt:  jwt.NewNumericDate(time.Now()),
        },
    }
    signed, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(s.jwtSecret)
    return signed, u, err
}

// ChangePassword — пользователь меняет свой пароль (с проверкой старого)
func (s *Service) ChangePassword(ctx context.Context, userID, oldPassword, newPassword string) error {
    if len(newPassword) < 6 {
        return errors.New("новый пароль ≥6 символов")
    }
    u, err := s.repo.GetByID(ctx, userID)
    if err != nil { return err }
    if err := bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(oldPassword)); err != nil {
        return errors.New("неверный текущий пароль")
    }
    hash, err := bcrypt.GenerateFromPassword([]byte(newPassword), bcrypt.DefaultCost)
    if err != nil { return err }
    return s.repo.UpdatePassword(ctx, userID, string(hash))
}

func (s *Service) ParseToken(tokenStr string) (*Claims, error) {
    claims := &Claims{}
    token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (interface{}, error) {
        return s.jwtSecret, nil
    })
    if err != nil || !token.Valid { return nil, errors.New("invalid token") }
    return claims, nil
}
