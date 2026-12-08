ALTER TABLE kyu_request_athletes
    ADD COLUMN next_graduation VARCHAR(120) NULL AFTER athlete_graduation;
