ALTER TABLE enrollment_payment_details
    ADD COLUMN IF NOT EXISTS payment_status ENUM('awaiting_payment', 'under_review', 'confirmed', 'rejected', 'exempt', 'cancelled')
        NOT NULL DEFAULT 'awaiting_payment' AFTER method,
    ADD COLUMN IF NOT EXISTS access_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD COLUMN IF NOT EXISTS access_token_expires_at DATETIME NULL,
    ADD INDEX IF NOT EXISTS enrollment_payment_access_token_idx (access_token_hash);

CREATE TABLE IF NOT EXISTS payment_proofs (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    payment_id BIGINT UNSIGNED NOT NULL,
    original_name VARCHAR(255) NOT NULL,
    storage_name VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
    mime_type VARCHAR(40) NOT NULL,
    size_bytes INT UNSIGNED NOT NULL,
    sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status ENUM('under_review', 'rejected', 'accepted', 'superseded') NOT NULL DEFAULT 'under_review',
    submitted_by ENUM('participant', 'administrator') NOT NULL DEFAULT 'participant',
    submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_by BIGINT UNSIGNED NULL,
    reviewed_at DATETIME NULL,
    review_note VARCHAR(1000) NOT NULL DEFAULT '',
    INDEX payment_proof_history_idx (payment_id, submitted_at),
    FOREIGN KEY (payment_id) REFERENCES enrollment_payment_details(id) ON DELETE RESTRICT,
    FOREIGN KEY (reviewed_by) REFERENCES admins(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
