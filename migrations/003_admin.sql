-- Блокировка пользователей
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_reason VARCHAR(255);

-- Принудительная смена пароля при первом входе
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;

-- Отметка последнего входа
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;

-- Аудит действий администраторов
CREATE TABLE IF NOT EXISTS admin_audit (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
    actor_username VARCHAR(50),
    action VARCHAR(50) NOT NULL,      -- create_user, block_user, unblock_user,
                                       -- reset_password, change_role, delete_user, edit_user
    target_id UUID,
    target_username VARCHAR(50),
    details JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON admin_audit(actor_id);
