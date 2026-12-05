CREATE TABLE IF NOT EXISTS graduations (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE,
    sort_order INT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO regions (name) VALUES ('Região Norte');

INSERT IGNORE INTO graduations (name, sort_order) VALUES
    ('Branca', 10), ('Cinza', 20), ('Azul', 30), ('Amarela', 40),
    ('Laranja', 50), ('Verde', 60), ('Roxa', 70), ('Marrom', 80),
    ('1º Dan', 90), ('2º Dan', 100), ('3º Dan', 110), ('4º Dan', 120),
    ('5º Dan', 130), ('6º Dan', 140), ('7º Dan', 150), ('8º Dan', 160),
    ('9º Dan', 170), ('10º Dan', 180);

CREATE TABLE IF NOT EXISTS courses (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    slug VARCHAR(120) NULL UNIQUE,
    status ENUM('draft', 'published', 'closed') NOT NULL DEFAULT 'draft',
    revision INT UNSIGNED NOT NULL DEFAULT 1,
    name VARCHAR(160) NOT NULL DEFAULT '',
    region_id BIGINT UNSIGNED NULL,
    starts_on DATE NULL,
    ends_on DATE NULL,
    deadline DATETIME NULL,
    seats INT UNSIGNED NULL,
    allow_other_regions BOOLEAN NOT NULL DEFAULT FALSE,
    requirements TEXT NOT NULL,
    contact_name VARCHAR(120) NOT NULL DEFAULT '',
    contact_email VARCHAR(254) NOT NULL DEFAULT '',
    contact_phone VARCHAR(40) NOT NULL DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (region_id) REFERENCES regions(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS course_prices (
    course_id BIGINT UNSIGNED NOT NULL,
    graduation_id INT UNSIGNED NOT NULL,
    amount_cents INT UNSIGNED NULL,
    PRIMARY KEY (course_id, graduation_id),
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    FOREIGN KEY (graduation_id) REFERENCES graduations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS course_periods (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    course_id BIGINT UNSIGNED NOT NULL,
    label VARCHAR(120) NOT NULL DEFAULT '',
    event_date DATE NULL,
    required BOOLEAN NOT NULL DEFAULT FALSE,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS course_locations (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    course_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(160) NOT NULL,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS course_activities (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    period_id BIGINT UNSIGNED NOT NULL,
    location_id BIGINT UNSIGNED NULL,
    title VARCHAR(160) NOT NULL DEFAULT '',
    instructor VARCHAR(120) NOT NULL DEFAULT '',
    starts_at TIME NULL,
    ends_at TIME NULL,
    FOREIGN KEY (period_id) REFERENCES course_periods(id) ON DELETE CASCADE,
    FOREIGN KEY (location_id) REFERENCES course_locations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS course_activity_graduations (
    activity_id BIGINT UNSIGNED NOT NULL,
    graduation_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (activity_id, graduation_id),
    FOREIGN KEY (activity_id) REFERENCES course_activities(id) ON DELETE CASCADE,
    FOREIGN KEY (graduation_id) REFERENCES graduations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS course_programs (
    course_id BIGINT UNSIGNED PRIMARY KEY,
    pdf MEDIUMBLOB NOT NULL,
    FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE
) ENGINE=InnoDB;
