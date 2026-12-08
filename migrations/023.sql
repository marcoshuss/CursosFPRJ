ALTER TABLE kyu_requests
    ADD COLUMN request_annuality BOOLEAN NOT NULL DEFAULT TRUE AFTER request_seals;
