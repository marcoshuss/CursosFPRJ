ALTER TABLE kyu_requests
    ADD COLUMN exercise_year SMALLINT UNSIGNED NOT NULL DEFAULT 2026 AFTER issue_date;

CREATE TABLE IF NOT EXISTS kyu_request_athletes (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    request_id BIGINT UNSIGNED NOT NULL,
    athlete_registration VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    athlete_name VARCHAR(160) NOT NULL,
    athlete_graduation VARCHAR(80) NOT NULL,
    birth_year SMALLINT UNSIGNED NULL,
    annual_fee_cents INT UNSIGNED NOT NULL,
    kyu_change_fee_cents INT UNSIGNED NOT NULL,
    requests_promotion BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY kyu_request_athlete (request_id, athlete_registration),
    INDEX kyu_request_athlete_registration (athlete_registration),
    CONSTRAINT kyu_request_athletes_request FOREIGN KEY (request_id)
        REFERENCES kyu_requests(id) ON DELETE CASCADE,
    CONSTRAINT kyu_request_athletes_athlete FOREIGN KEY (athlete_registration)
        REFERENCES athletes(registration) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
