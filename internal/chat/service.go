package chat

import "context"

type Service struct{ repo *Repository }

func NewService(repo *Repository) *Service { return &Service{repo: repo} }

func (s *Service) SaveMessage(ctx context.Context, m *Message) error {
    return s.repo.SaveMessage(ctx, m)
}

func (s *Service) IsMember(ctx context.Context, roomID, userID string) (bool, error) {
    return s.repo.IsMember(ctx, roomID, userID)
}
