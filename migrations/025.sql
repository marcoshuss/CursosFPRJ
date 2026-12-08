ALTER TABLE kyu_requests
    ADD COLUMN submitted_at DATETIME NULL AFTER status;
