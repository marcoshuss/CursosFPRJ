ALTER TABLE graduations ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE graduations
SET active = FALSE
WHERE name IN ('6º Dan', '7º Dan', '8º Dan', '9º Dan', '10º Dan');
