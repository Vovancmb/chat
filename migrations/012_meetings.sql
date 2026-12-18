CREATE TABLE IF NOT EXISTS meetings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    organizer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL DEFAULT 'Встреча',
    description TEXT,
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    access_token VARCHAR(64) NOT NULL UNIQUE,
    access_code VARCHAR(4) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    CONSTRAINT valid_duration CHECK (EXTRACT(EPOCH FROM (end_time - start_time)) BETWEEN 300 AND 86400)
);

CREATE INDEX IF NOT EXISTS idx_meetings_organizer ON meetings(organizer_id, start_time);
CREATE INDEX IF NOT EXISTS idx_meetings_time ON meetings(start_time, end_time);
CREATE INDEX IF NOT EXISTS idx_meetings_token ON meetings(access_token);

CREATE TABLE IF NOT EXISTS meeting_participants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    meeting_id UUID NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    display_name VARCHAR(255) NOT NULL,
    is_organizer BOOLEAN NOT NULL DEFAULT false,
    joined_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_mp_meeting ON meeting_participants(meeting_id);
