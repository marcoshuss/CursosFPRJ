CREATE TABLE IF NOT EXISTS athletes (
    registration VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    cpf CHAR(11) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
    name VARCHAR(160) NOT NULL,
    academy VARCHAR(160) NOT NULL,
    region_id BIGINT UNSIGNED NOT NULL,
    graduation_id INT UNSIGNED NOT NULL,
    phone VARCHAR(40) NOT NULL,
    email VARCHAR(254) NOT NULL,
    FOREIGN KEY (region_id) REFERENCES regions(id),
    FOREIGN KEY (graduation_id) REFERENCES graduations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS enrollments (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    course_id BIGINT UNSIGNED NOT NULL,
    registration VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    athlete_name VARCHAR(160) NOT NULL,
    academy VARCHAR(160) NOT NULL,
    region VARCHAR(120) NOT NULL,
    graduation VARCHAR(80) NOT NULL,
    amount_cents INT UNSIGNED NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (course_id, registration),
    FOREIGN KEY (course_id) REFERENCES courses(id),
    FOREIGN KEY (registration) REFERENCES athletes(registration)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
