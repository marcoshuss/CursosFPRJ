ALTER TABLE enrollments
    ADD COLUMN IF NOT EXISTS participation_status ENUM('active', 'cancelled') NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS cancelled_at DATETIME NULL;
