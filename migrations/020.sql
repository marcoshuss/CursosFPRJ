CREATE TABLE IF NOT EXISTS annual_fee_rates (
    exercise_year SMALLINT UNSIGNED NOT NULL,
    group_code VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    label VARCHAR(160) NOT NULL,
    amount_cents INT UNSIGNED NOT NULL,
    sort_order SMALLINT UNSIGNED NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (exercise_year, group_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS annual_fee_rate_grades (
    exercise_year SMALLINT UNSIGNED NOT NULL,
    group_code VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    graduation_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (exercise_year, group_code, graduation_id),
    CONSTRAINT annual_fee_group FOREIGN KEY (exercise_year, group_code)
        REFERENCES annual_fee_rates(exercise_year, group_code) ON DELETE CASCADE,
    CONSTRAINT annual_fee_graduation FOREIGN KEY (graduation_id) REFERENCES graduations(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kyu_fee_rates (
    exercise_year SMALLINT UNSIGNED NOT NULL,
    fee_code VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    label VARCHAR(160) NOT NULL,
    amount_cents INT UNSIGNED NULL,
    sort_order SMALLINT UNSIGNED NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (exercise_year, fee_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO annual_fee_rates (exercise_year, group_code, label, amount_cents, sort_order) VALUES
    (2026, 'up_to_gray_blue_tip', 'Até faixa Cinza com ponteira Azul', 7300, 10),
    (2026, 'blue_yellow_tip', 'Faixa Azul e Azul com ponteira Amarela', 8700, 20),
    (2026, 'yellow_orange_tip', 'Faixa Amarela e Amarela com ponteira Laranja', 10300, 30),
    (2026, 'orange', 'Faixa Laranja', 13000, 40),
    (2026, 'green', 'Faixa Verde', 15800, 50),
    (2026, 'purple_brown', 'Faixa Roxa e Marrom', 17600, 60),
    (2026, 'black', 'Faixa Preta', 39500, 70);

INSERT IGNORE INTO annual_fee_rate_grades (exercise_year, group_code, graduation_id)
SELECT 2026, 'up_to_gray_blue_tip', id FROM graduations WHERE name IN ('Branca', 'Cinza');
INSERT IGNORE INTO annual_fee_rate_grades (exercise_year, group_code, graduation_id)
SELECT 2026, 'blue_yellow_tip', id FROM graduations WHERE name = 'Azul';
INSERT IGNORE INTO annual_fee_rate_grades (exercise_year, group_code, graduation_id)
SELECT 2026, 'yellow_orange_tip', id FROM graduations WHERE name = 'Amarela';
INSERT IGNORE INTO annual_fee_rate_grades (exercise_year, group_code, graduation_id)
SELECT 2026, 'orange', id FROM graduations WHERE name = 'Laranja';
INSERT IGNORE INTO annual_fee_rate_grades (exercise_year, group_code, graduation_id)
SELECT 2026, 'green', id FROM graduations WHERE name = 'Verde';
INSERT IGNORE INTO annual_fee_rate_grades (exercise_year, group_code, graduation_id)
SELECT 2026, 'purple_brown', id FROM graduations WHERE name IN ('Roxa', 'Marrom');
INSERT IGNORE INTO annual_fee_rate_grades (exercise_year, group_code, graduation_id)
SELECT 2026, 'black', id FROM graduations WHERE name LIKE '%Dan';

INSERT IGNORE INTO kyu_fee_rates (exercise_year, fee_code, label, amount_cents, sort_order) VALUES
    (2026, 'kyu_change', 'Registro de mudança de Kyu', 3500, 10),
    (2026, 'kyu_promotion', 'Promoção de faixa', NULL, 20);
