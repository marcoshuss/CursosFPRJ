<?php

declare(strict_types=1);

function institutionEnsure(PDO $db, string $name, int $regionId): int
{
    $name = trim($name);
    if ($name === '') {
        throw new InvalidArgumentException('Informe o nome da entidade.');
    }
    if (!courseRows($db, 'SELECT id FROM regions WHERE id = ?', [$regionId])) {
        throw new InvalidArgumentException('Selecione uma delegacia regional cadastrada.');
    }
    courseChange($db, 'INSERT INTO institutions (name, region_id) VALUES (?, ?)
        ON DUPLICATE KEY UPDATE id = id', [$name, $regionId]);
    $institution = courseRows($db, 'SELECT id, region_id FROM institutions WHERE name = ?', [$name])[0] ?? null;
    if (!$institution || (int) $institution['region_id'] !== $regionId) {
        throw new InvalidArgumentException('A delegacia regional informada diverge da vinculada à entidade.');
    }
    return (int) $institution['id'];
}

function institutionList(PDO $db): array
{
    return courseRows($db, 'SELECT i.id, i.name, i.active, i.region_id, r.name AS region,
        COUNT(a.registration) AS athlete_count,
        SUM(CASE WHEN a.is_institution_responsible = TRUE THEN 1 ELSE 0 END) AS responsible_count
        FROM institutions i JOIN regions r ON r.id = i.region_id LEFT JOIN athletes a ON a.institution_id = i.id
        GROUP BY i.id, i.name, i.active ORDER BY i.name');
}

function updateInstitution(PDO $db, int $institutionId, array $input): array
{
    $name = courseText($input, 'name', 160);
    $regionId = courseNumber($input['region_id'] ?? null);
    if ($name === '' || !$regionId || !courseRows($db, 'SELECT id FROM regions WHERE id = ?', [$regionId])) {
        throw new InvalidArgumentException('Informe o nome da entidade e selecione uma delegacia regional cadastrada.');
    }

    $db->beginTransaction();
    try {
        $current = courseRows($db, 'SELECT id FROM institutions WHERE id = ? FOR UPDATE', [$institutionId])[0] ?? null;
        if (!$current) {
            throw new InvalidArgumentException('Entidade não encontrada.');
        }
        if (courseRows($db, 'SELECT id FROM institutions WHERE name = ? AND id <> ?', [$name, $institutionId])) {
            throw new CourseConflict('Já existe uma entidade com esse nome.');
        }
        courseChange($db, 'UPDATE institutions SET name = ?, region_id = ? WHERE id = ?',
            [$name, $regionId, $institutionId]);
        $institution = courseRows($db, 'SELECT i.id, i.name, i.region_id, r.name AS region FROM institutions i
            JOIN regions r ON r.id = i.region_id WHERE i.id = ?', [$institutionId])[0];
        $db->commit();
        return $institution;
    } catch (Throwable $error) {
        $db->rollBack();
        if ($error instanceof PDOException && ($error->errorInfo[1] ?? null) === 1062) {
            throw new CourseConflict('Já existe uma entidade com esse nome.');
        }
        throw $error;
    }
}
