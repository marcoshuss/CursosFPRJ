CREATE TABLE IF NOT EXISTS kyu_requests (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    institution VARCHAR(160) NOT NULL,
    responsible_registration VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    responsible_name VARCHAR(160) NOT NULL,
    responsible_graduation VARCHAR(80) NOT NULL,
    issue_date DATE NOT NULL,
    office_sequence SMALLINT UNSIGNED NOT NULL,
    office_year SMALLINT UNSIGNED NOT NULL,
    request_seals BOOLEAN NOT NULL DEFAULT TRUE,
    homologated BOOLEAN NOT NULL DEFAULT FALSE,
    homologation_date DATE NULL,
    status ENUM('draft', 'submitted') NOT NULL DEFAULT 'draft',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY kyu_office_institution_year (institution, office_year, office_sequence),
    INDEX kyu_responsible_status (responsible_registration, status),
    CONSTRAINT kyu_responsible_athlete FOREIGN KEY (responsible_registration)
        REFERENCES athletes(registration) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
