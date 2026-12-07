CREATE TABLE IF NOT EXISTS banking_settings (
    id TINYINT UNSIGNED PRIMARY KEY,
    beneficiary_name VARCHAR(160) NOT NULL DEFAULT '',
    beneficiary_document VARCHAR(18) NOT NULL DEFAULT '',
    bank_name VARCHAR(160) NOT NULL DEFAULT '',
    bank_code VARCHAR(20) NOT NULL DEFAULT '',
    branch VARCHAR(40) NOT NULL DEFAULT '',
    account_number VARCHAR(40) NOT NULL DEFAULT '',
    account_type VARCHAR(32) NOT NULL DEFAULT '',
    pix_key_type VARCHAR(16) NOT NULL DEFAULT '',
    pix_key VARCHAR(254) NOT NULL DEFAULT '',
    pix_qr_mime VARCHAR(40) NULL,
    pix_qr_image MEDIUMBLOB NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO banking_settings (id) VALUES (1);

CREATE TABLE IF NOT EXISTS enrollment_payment_details (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    enrollment_id BIGINT UNSIGNED NOT NULL UNIQUE,
    charge_reference VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
    method ENUM('pix', 'transfer') NOT NULL,
    amount_cents INT UNSIGNED NOT NULL,
    bank_snapshot JSON NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (enrollment_id) REFERENCES enrollments(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
