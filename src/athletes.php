<?php

declare(strict_types=1);

const ATHLETE_CSV_COLUMNS = ['registro_fprj', 'cpf', 'nome', 'academia', 'regional', 'graduacao', 'telefone', 'email'];

function athleteRegistration(array $data, string $key): string
{
    $registration = courseText($data, $key, 40);
    if (!preg_match('/^[0-9]{5}$/D', $registration)) {
        throw new InvalidArgumentException('Informe o Registro FPRJ com exatamente 5 dígitos numéricos.');
    }
    return $registration;
}

function athleteList(PDO $db, array $filters): array
{
    $region = courseNumber($filters['region'] ?? null);
    $graduation = courseNumber($filters['graduation'] ?? null);
    $page = courseNumber($filters['page'] ?? null) ?? 1;
    $conditions = [];
    $params = [];
    if ($region !== null) {
        $conditions[] = 'a.region_id = ?';
        $params[] = $region;
    }
    if ($graduation !== null) {
        $conditions[] = 'a.graduation_id = ?';
        $params[] = $graduation;
    }
    $where = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
    $total = (int) courseRows($db, "SELECT COUNT(*) AS total FROM athletes a$where", $params)[0]['total'];
    $pageSize = 25;
    $pages = max(1, (int) ceil($total / $pageSize));
    $page = min($page, $pages);
    $offset = ($page - 1) * $pageSize;
    return [
        'athletes' => courseRows($db, "SELECT a.registration, a.name, a.academy, r.name AS region, g.name AS graduation
            FROM athletes a JOIN regions r ON r.id = a.region_id JOIN graduations g ON g.id = a.graduation_id
            $where ORDER BY a.name, a.registration LIMIT $pageSize OFFSET $offset", $params),
        'regions' => courseRows($db, 'SELECT id, name FROM regions ORDER BY name'),
        'graduations' => courseRows($db, 'SELECT id, name FROM graduations WHERE active = TRUE ORDER BY sort_order'),
        'total' => $total,
        'page' => $page,
        'pages' => $pages,
    ];
}

function athleteDetail(PDO $db, string $registration, bool $lock = false): ?array
{
    $athlete = courseRows($db, 'SELECT a.registration, a.cpf, a.name, a.academy, a.phone, a.email,
        a.region_id, a.graduation_id, r.name AS region, g.name AS graduation
        FROM athletes a JOIN regions r ON r.id = a.region_id JOIN graduations g ON g.id = a.graduation_id
        WHERE a.registration = ?' . ($lock ? ' FOR UPDATE' : ''), [$registration])[0] ?? null;
    if ($athlete !== null) {
        $athlete['version'] = hash('sha256', json_encode($athlete, JSON_THROW_ON_ERROR));
    }
    return $athlete;
}

function updateAthlete(PDO $db, string $originalRegistration, array $input): array
{
    $registration = athleteRegistration($input, 'registration');
    $cpf = preg_replace('/[. -]/', '', courseText($input, 'cpf', 20));
    $name = courseText($input, 'name', 160);
    $academy = courseText($input, 'academy', 160);
    $phone = courseText($input, 'phone', 40);
    $email = courseText($input, 'email', 254);
    $region = courseNumber($input['region_id'] ?? null);
    $grade = courseNumber($input['graduation_id'] ?? null);
    $version = courseText($input, 'version', 64);
    if (!preg_match('/^[0-9]{11}$/D', $cpf)
        || $name === '' || $academy === '') {
        throw new InvalidArgumentException('Confira CPF, nome e academia.');
    }
    if (!$region || !$grade || !courseRows($db, 'SELECT id FROM regions WHERE id = ?', [$region])
        || !courseRows($db, 'SELECT id FROM graduations WHERE id = ? AND active = TRUE', [$grade])) {
        throw new InvalidArgumentException('Selecione uma regional e uma graduação cadastradas.');
    }
    if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        throw new InvalidArgumentException('Informe um e-mail válido.');
    }

    $db->beginTransaction();
    try {
        $current = athleteDetail($db, $originalRegistration, true);
        if (!$current || !hash_equals($current['version'], $version)) {
            throw new CourseConflict('O cadastro mudou. Feche a ficha e abra novamente antes de editar.');
        }
        courseChange($db, 'UPDATE athletes SET registration = ?, cpf = ?, name = ?, academy = ?,
            region_id = ?, graduation_id = ?, phone = ?, email = ? WHERE registration = ?',
            [$registration, $cpf, $name, $academy, $region, $grade, $phone, $email, $originalRegistration]);
        $saved = athleteDetail($db, $registration);
        $db->commit();
        return $saved;
    } catch (Throwable $error) {
        $db->rollBack();
        if ($error instanceof PDOException && ($error->errorInfo[1] ?? null) === 1062) {
            throw new CourseConflict('Já existe outro atleta com esse CPF ou Registro FPRJ.');
        }
        throw $error;
    }
}

function athleteCsv(?array $file): array
{
    if (!$file || $file['error'] !== UPLOAD_ERR_OK || $file['size'] > 5 * 1024 * 1024) {
        throw new InvalidArgumentException('Envie um arquivo CSV de até 5 MB.');
    }
    $stream = fopen($file['tmp_name'], 'rb');
    try {
        $header = ltrim((string) fgets($stream), "\xEF\xBB\xBF");
        $delimiter = str_contains($header, ';') ? ';' : ',';
        if (array_map('trim', str_getcsv(trim($header), $delimiter, '"', '')) !== ATHLETE_CSV_COLUMNS) {
            throw new InvalidArgumentException('Use as colunas do modelo CSV e salve o arquivo em UTF-8.');
        }
        $rows = [];
        $line = 1;
        while (($values = fgetcsv($stream, null, $delimiter, '"', '')) !== false) {
            ++$line;
            if ($values === [null]) {
                continue;
            }
            if (count($rows) >= 20000) {
                throw new InvalidArgumentException('Divida o arquivo em lotes de até 20.000 atletas.');
            }
            $rows[$line] = count($values) === count(ATHLETE_CSV_COLUMNS)
                ? array_combine(ATHLETE_CSV_COLUMNS, $values) : [];
        }
    } finally {
        fclose($stream);
    }
    if (!$rows) {
        throw new InvalidArgumentException('O arquivo está sem registros.');
    }
    return $rows;
}

function athleteImportPlan(PDO $db, array $rows): array
{
    $regions = array_column(courseRows($db, 'SELECT id, name FROM regions'), 'id', 'name');
    $grades = array_column(courseRows($db, 'SELECT id, name FROM graduations WHERE active = TRUE'), 'id', 'name');
    $existing = courseRows($db, 'SELECT registration, cpf FROM athletes');
    $byRegistration = array_column($existing, 'cpf', 'registration');
    $byCpf = array_column($existing, 'registration', 'cpf');
    $seenRegistration = [];
    $seenCpf = [];
    $plan = ['new' => 0, 'updates' => 0, 'errors' => [], 'error_count' => 0, 'records' => []];
    foreach ($rows as $line => $row) {
        try {
            $registration = athleteRegistration($row, 'registro_fprj');
            $cpf = preg_replace('/[. -]/', '', courseText($row, 'cpf', 20));
            $name = courseText($row, 'nome', 160);
            $academy = courseText($row, 'academia', 160);
            $region = $regions[courseText($row, 'regional', 120)] ?? null;
            $grade = $grades[courseText($row, 'graduacao', 80)] ?? null;
            $phone = courseText($row, 'telefone', 40);
            $email = courseText($row, 'email', 254);
            if (!preg_match('/^[0-9]{11}$/D', $cpf)
                || $name === '' || $academy === '') {
                throw new InvalidArgumentException('Confira CPF, nome e academia.');
            }
            if (!$region || !$grade) {
                throw new InvalidArgumentException('A regional ou graduação precisa corresponder ao catálogo.');
            }
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new InvalidArgumentException('E-mail inválido.');
            }
            if (isset($seenRegistration[$registration]) || isset($seenCpf[$cpf])) {
                throw new InvalidArgumentException('Registro ou CPF repetido no arquivo.');
            }
            if (isset($byCpf[$cpf]) && (string) $byCpf[$cpf] !== $registration) {
                throw new InvalidArgumentException('O CPF já está vinculado a outro registro.');
            }
            if (isset($byRegistration[$registration]) && $byRegistration[$registration] !== $cpf) {
                throw new InvalidArgumentException('O registro já está vinculado a outro CPF.');
            }
            $seenRegistration[$registration] = $seenCpf[$cpf] = true;
            $exists = isset($byRegistration[$registration]);
            ++$plan[$exists ? 'updates' : 'new'];
            $plan['records'][] = [$exists, $registration, $cpf, $name, $academy, $region, $grade, $phone, $email];
        } catch (InvalidArgumentException $error) {
            ++$plan['error_count'];
            if (count($plan['errors']) < 50) {
                $plan['errors'][] = ['line' => $line, 'error' => $error->getMessage()];
            }
        }
    }
    return $plan;
}

function applyAthleteImport(PDO $db, array $rows): array
{
    $db->beginTransaction();
    try {
        $plan = athleteImportPlan($db, $rows);
        if ($plan['error_count'] === 0) {
            $insert = $db->prepare('INSERT INTO athletes
                (registration, cpf, name, academy, region_id, graduation_id, phone, email) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            $update = $db->prepare('UPDATE athletes SET name = ?, academy = ?, region_id = ?, graduation_id = ?, phone = ?, email = ?
                WHERE registration = ? AND cpf = ?');
            foreach ($plan['records'] as [$exists, $registration, $cpf, $name, $academy, $region, $grade, $phone, $email]) {
                $details = [$name, $academy, $region, $grade, $phone, $email];
                if ($exists) {
                    $update->execute([...$details, $registration, $cpf]);
                } else {
                    $insert->execute([$registration, $cpf, ...$details]);
                }
            }
        }
        $db->commit();
        return $plan;
    } catch (Throwable $error) {
        $db->rollBack();
        if ($error instanceof PDOException && (string) $error->getCode() === '23000') {
            throw new CourseConflict('A base mudou durante a importação. Gere uma nova prévia.');
        }
        throw $error;
    }
}

function enrollmentOpen(array $course): bool
{
    return $course['status'] === 'published'
        && $course['deadline'] > (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d\TH:i');
}

function enrollmentCourse(PDO $db, string $slug): array
{
    $course = courseDetail($db, $slug, true);
    if (!$course || !enrollmentOpen($course)) {
        throw new InvalidArgumentException('Este curso está com as inscrições indisponíveis.');
    }
    return $course;
}

function enrollmentOptions(PDO $db, array $course, string $kind, string $identifier): array
{
    $lookup = match ($kind) {
        'registration' => ['a.registration', trim($identifier), '/^[0-9]{5}$/D'],
        'cpf' => ['a.cpf', preg_replace('/[. -]/', '', trim($identifier)), '/^[0-9]{11}$/D'],
        default => throw new InvalidArgumentException('Selecione Registro FPRJ ou CPF.'),
    };
    [$column, $value, $pattern] = $lookup;
    if (!preg_match($pattern, $value)) {
        throw new InvalidArgumentException($kind === 'registration'
            ? 'Informe o Registro FPRJ com exatamente 5 dígitos numéricos.' : 'Confira o CPF informado.');
    }
    $athlete = courseRows($db, "SELECT a.registration, a.name, a.academy, a.region_id, a.graduation_id,
        a.email <> '' AS has_email, a.phone <> '' AS has_phone, r.name AS region, g.name AS graduation
        FROM athletes a JOIN regions r ON r.id = a.region_id JOIN graduations g ON g.id = a.graduation_id
        WHERE $column = ?", [$value])[0] ?? null;
    if (!$athlete) {
        throw new InvalidArgumentException('Cadastro federativo não localizado. Confira o identificador ou procure a Federação.');
    }
    $prices = array_column($course['prices'], 'amount_cents', 'graduation_id');
    $price = $prices[$athlete['graduation_id']] ?? null;
    if ($price === null || (!$course['allow_other_regions'] && (int) $athlete['region_id'] !== (int) $course['region_id'])) {
        throw new InvalidArgumentException('Seu cadastro federativo não atende aos critérios de graduação ou regional deste curso.');
    }
    $periods = [];
    foreach ($course['periods'] as $period) {
        $period['activities'] = array_values(array_filter($period['activities'], static fn ($activity) =>
            !$activity['graduation_ids'] || in_array((int) $athlete['graduation_id'], array_map('intval', $activity['graduation_ids']), true)));
        if ($period['activities']) {
            $periods[] = $period;
        }
    }
    unset($athlete['graduation_id'], $athlete['region_id']);
    return ['athlete' => $athlete, 'amount_cents' => $price, 'periods' => $periods];
}

function enrollmentVersion(array $options): string
{
    return hash('sha256', json_encode($options, JSON_THROW_ON_ERROR));
}

function confirmEnrollment(PDO $db, string $slug, string $registration, string $version): string
{
    $db->beginTransaction();
    try {
        $row = courseRows($db, 'SELECT id FROM courses WHERE slug = ? FOR UPDATE', [$slug])[0] ?? null;
        if (!$row) {
            throw new InvalidArgumentException('Curso não encontrado.');
        }
        courseRows($db, 'SELECT registration FROM athletes WHERE registration = ? FOR UPDATE', [$registration]);
        $course = enrollmentCourse($db, $slug);
        $existing = courseRows($db, 'SELECT id FROM enrollments WHERE course_id = ? AND registration = ?', [$row['id'], $registration])[0] ?? null;
        if ($existing) {
            $db->commit();
            return (string) $existing['id'];
        }
        $options = enrollmentOptions($db, $course, 'registration', $registration);
        if (!hash_equals($version, enrollmentVersion($options))) {
            throw new CourseConflict('Os dados da inscrição mudaram. Consulte o cadastro novamente.');
        }
        $athlete = $options['athlete'];
        courseChange($db, 'INSERT INTO enrollments (course_id, registration, athlete_name, academy, region, graduation, amount_cents)
            VALUES (?, ?, ?, ?, ?, ?, ?)', [$row['id'], $registration, $athlete['name'], $athlete['academy'],
            $athlete['region'], $athlete['graduation'], $options['amount_cents']]);
        $id = $db->lastInsertId();
        $db->commit();
        return $id;
    } catch (Throwable $error) {
        $db->rollBack();
        throw $error;
    }
}

function enrollmentReceipt(PDO $db, string $slug, string $id): ?array
{
    return courseRows($db, 'SELECT e.id, e.athlete_name, e.academy, e.graduation, e.amount_cents, c.name AS course_name
        FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE c.slug = ? AND e.id = ?', [$slug, $id])[0] ?? null;
}
