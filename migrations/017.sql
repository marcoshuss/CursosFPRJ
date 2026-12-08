CREATE TABLE IF NOT EXISTS institutions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(160) NOT NULL UNIQUE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO institutions (name)
SELECT TRIM(academy) FROM athletes WHERE TRIM(academy) <> '' GROUP BY TRIM(academy);

ALTER TABLE athletes
    ADD COLUMN institution_id BIGINT UNSIGNED NULL AFTER academy;

UPDATE athletes a
JOIN institutions i ON i.name = TRIM(a.academy)
SET a.institution_id = i.id;

ALTER TABLE athletes
    MODIFY institution_id BIGINT UNSIGNED NOT NULL,
    ADD CONSTRAINT athlete_institution FOREIGN KEY (institution_id) REFERENCES institutions(id);

ALTER TABLE kyu_requests
    ADD COLUMN institution_id BIGINT UNSIGNED NULL AFTER institution;

UPDATE kyu_requests r
JOIN institutions i ON i.name = TRIM(r.institution)
SET r.institution_id = i.id;

ALTER TABLE kyu_requests
    MODIFY institution_id BIGINT UNSIGNED NOT NULL,
    DROP INDEX kyu_office_institution_year,
    ADD UNIQUE KEY kyu_office_institution_year (institution_id, office_year, office_sequence),
    ADD CONSTRAINT kyu_request_institution FOREIGN KEY (institution_id) REFERENCES institutions(id);
