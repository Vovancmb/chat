CREATE TABLE IF NOT EXISTS office_folders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE office_documents ADD COLUMN IF NOT EXISTS folder_id UUID REFERENCES office_folders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_office_folder ON office_documents(folder_id);
