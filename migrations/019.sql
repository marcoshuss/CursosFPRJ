UPDATE regions SET name = 'Regional Norte' WHERE name = 'Região Norte';

INSERT IGNORE INTO regions (name) VALUES
    ('Regional Norte'),
    ('Regional Sul'),
    ('Regional Oeste'),
    ('Regional Noroeste'),
    ('Regional Centro Sul');
