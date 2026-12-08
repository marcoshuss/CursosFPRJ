<?php

declare(strict_types=1);

function database(): PDO
{
    return new PDO(
        'mysql:host=' . getenv('DB_HOST') . ';dbname=' . getenv('DB_NAME') . ';charset=utf8mb4',
        getenv('DB_USER'),
        getenv('DB_PASSWORD'),
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_EMULATE_PREPARES => false]
    );
}

function permitted(PDO $db, array $admin, string $area, ?int $region = null): bool
{
    $areas = [
        'administrator' => ['configuration', 'courses', 'athletes', 'institutions', 'finance', 'attendance', 'kyu_requests'],
        'state_manager' => ['courses', 'finance', 'attendance'],
        'finance' => ['finance'],
        'attendance' => ['attendance'],
    ];

    if (!in_array($area, $areas[$admin['role']] ?? [], true)) {
        return false;
    }
    if (in_array($admin['role'], ['administrator', 'state_manager'], true)) {
        return true;
    }
    if ($region === null) {
        return false;
    }
    $query = $db->prepare('SELECT 1 FROM admin_regions WHERE admin_id = ? AND region_id = ?');
    $query->execute([$admin['id'], $region]);
    return (bool) $query->fetchColumn();
}

function loginAllowed(PDO $db, string $key, int $limit): bool
{
    $now = time();
    $bucket = hash('sha256', $key, true);
    $cleanup = $db->prepare('DELETE FROM login_limits WHERE expires_at <= ?');
    $cleanup->execute([$now]);

    $write = $db->prepare(
        'INSERT INTO login_limits (bucket, attempts, expires_at) VALUES (?, 1, ?)
        ON DUPLICATE KEY UPDATE attempts = LEAST(attempts + 1, 100)'
    );
    $write->execute([$bucket, $now + 900]);
    $read = $db->prepare('SELECT attempts FROM login_limits WHERE bucket = ?');
    $read->execute([$bucket]);
    return (int) $read->fetchColumn() <= $limit;
}
