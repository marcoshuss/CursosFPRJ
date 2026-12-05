ALTER TABLE enrollments
    DROP FOREIGN KEY IF EXISTS enrollments_ibfk_2,
    ADD CONSTRAINT enrollment_athlete_registration FOREIGN KEY (registration) REFERENCES athletes(registration) ON UPDATE CASCADE;
