ALTER TABLE institutions
    ADD COLUMN region_id BIGINT UNSIGNED NULL AFTER name;

UPDATE institutions i
JOIN (
    SELECT institution_id, MIN(region_id) AS region_id
    FROM athletes
    GROUP BY institution_id
) current_region ON current_region.institution_id = i.id
SET i.region_id = current_region.region_id;

ALTER TABLE institutions
    MODIFY region_id BIGINT UNSIGNED NOT NULL,
    ADD CONSTRAINT institution_region FOREIGN KEY (region_id) REFERENCES regions(id);

ALTER TABLE enrollments
    ADD COLUMN region_id BIGINT UNSIGNED NULL AFTER academy;

UPDATE enrollments e
JOIN regions r ON r.name = TRIM(e.region)
SET e.region_id = r.id;

UPDATE enrollments e
JOIN athletes a ON a.registration = e.registration
JOIN institutions i ON i.id = a.institution_id
SET e.region_id = i.region_id
WHERE e.region_id IS NULL;

ALTER TABLE enrollments
    MODIFY region_id BIGINT UNSIGNED NOT NULL,
    ADD CONSTRAINT enrollment_region FOREIGN KEY (region_id) REFERENCES regions(id),
    DROP COLUMN region;

ALTER TABLE athletes
    DROP FOREIGN KEY athletes_ibfk_1,
    DROP COLUMN region_id,
    DROP COLUMN academy;
