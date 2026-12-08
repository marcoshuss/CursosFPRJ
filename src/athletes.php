<?php

declare(strict_types=1);

const ATHLETE_CSV_COLUMNS = ['registro_fprj', 'cpf', 'nome', 'academia', 'regional', 'graduacao', 'telefone', 'email', 'data_nascimento'];
const ATHLETE_CSV_LEGACY_COLUMNS = ['registro_fprj', 'cpf', 'nome', 'academia', 'regional', 'graduacao', 'telefone', 'email'];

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
    $institution = courseNumber($filters['institution'] ?? null);
    $name = courseText($filters, 'name', 160);
    $page = courseNumber($filters['page'] ?? null) ?? 1;
    $conditions = [];
    $params = [];
    if ($region !== null) {
        $conditions[] = 'i.region_id = ?';
        $params[] = $region;
    }
    if ($graduation !== null) {
        $conditions[] = 'a.graduation_id = ?';
        $params[] = $graduation;
    }
    if ($institution !== null) {
        $conditions[] = 'a.institution_id = ?';
        $params[] = $institution;
    }
    if (strlen($name) >= 2) {
        $conditions[] = 'a.name LIKE ?';
        $params[] = '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $name) . '%';
    }
    $where = $conditions ? ' WHERE ' . implode(' AND ', $conditions) : '';
    $total = (int) courseRows($db, "SELECT COUNT(*) AS total FROM athletes a JOIN institutions i ON i.id = a.institution_id$where", $params)[0]['total'];
    $pageSize = 25;
    $pages = max(1, (int) ceil($total / $pageSize));
    $page = min($page, $pages);
    $offset = ($page - 1) * $pageSize;
    return [
        'athletes' => courseRows($db, "SELECT a.registration, a.name, i.name AS academy, a.is_institution_responsible,
            r.name AS region, g.name AS graduation
            FROM athletes a JOIN institutions i ON i.id = a.institution_id
            JOIN regions r ON r.id = i.region_id JOIN graduations g ON g.id = a.graduation_id
            $where ORDER BY a.name, a.registration LIMIT $pageSize OFFSET $offset", $params),
        'regions' => courseRows($db, 'SELECT id, name FROM regions ORDER BY name'),
        'institutions' => courseRows($db, 'SELECT i.id, i.name, i.region_id, r.name AS region FROM institutions i
            JOIN regions r ON r.id = i.region_id WHERE i.active = TRUE ORDER BY i.name'),
        'graduations' => courseRows($db, 'SELECT id, name FROM graduations WHERE active = TRUE ORDER BY sort_order'),
        'total' => $total,
        'page' => $page,
        'pages' => $pages,
    ];
}

function athleteDetail(PDO $db, string $registration, bool $lock = false): ?array
{
    $athlete = courseRows($db, 'SELECT a.registration, a.cpf, a.name, i.name AS academy, a.institution_id, a.phone, a.email,
        a.birth_date, a.is_institution_responsible, i.region_id, a.graduation_id, r.name AS region, g.name AS graduation
        FROM athletes a JOIN institutions i ON i.id = a.institution_id
        JOIN regions r ON r.id = i.region_id JOIN graduations g ON g.id = a.graduation_id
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
    $institutionId = courseNumber($input['institution_id'] ?? null);
    $phone = courseText($input, 'phone', 40);
    $email = courseText($input, 'email', 254);
    $birthDate = courseText($input, 'birth_date', 10);
    if ($birthDate !== '' && !validAthleteBirthDate($birthDate)) {
        throw new InvalidArgumentException('Informe uma data de nascimento válida.');
    }
    $responsible = filter_var($input['is_institution_responsible'] ?? false, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    $grade = courseNumber($input['graduation_id'] ?? null);
    $version = courseText($input, 'version', 64);
    if ($responsible === null || !preg_match('/^[0-9]{11}$/D', $cpf)
        || $name === '' || !$institutionId) {
        throw new InvalidArgumentException('Confira CPF, nome e entidade.');
    }
    if (!courseRows($db, 'SELECT id FROM institutions WHERE id = ? AND active = TRUE', [$institutionId])
        || !$grade || !courseRows($db, 'SELECT id FROM graduations WHERE id = ? AND active = TRUE', [$grade])) {
        throw new InvalidArgumentException('Selecione uma entidade e uma graduação cadastradas.');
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
        if (!courseRows($db, 'SELECT id FROM institutions WHERE id = ? AND active = TRUE FOR UPDATE', [$institutionId])) {
            throw new InvalidArgumentException('Entidade não encontrada.');
        }
        courseChange($db, 'UPDATE athletes SET registration = ?, cpf = ?, name = ?,
            institution_id = ?, graduation_id = ?, phone = ?, email = ?,
            is_institution_responsible = ?, birth_date = ? WHERE registration = ?',
            [$registration, $cpf, $name, $institutionId, $grade, $phone, $email,
                (int) $responsible, $birthDate ?: null, $originalRegistration]);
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
        $columns = array_map('trim', str_getcsv(trim($header), $delimiter, '"', ''));
        if (!in_array($columns, [ATHLETE_CSV_COLUMNS, ATHLETE_CSV_LEGACY_COLUMNS], true)) {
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
            $rows[$line] = count($values) === count($columns) ? array_combine($columns, $values) : [];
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
    $institutionRows = courseRows($db, 'SELECT name, region_id FROM institutions WHERE active = TRUE');
    $institutionRegions = [];
    foreach ($institutionRows as $institutionRow) {
        $institutionRegions[strtolower(trim($institutionRow['name']))] = (int) $institutionRow['region_id'];
    }
    $newInstitutionRegions = [];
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
            $birthDate = courseText($row, 'data_nascimento', 10);
            if (!preg_match('/^[0-9]{11}$/D', $cpf)
                || $name === '' || $academy === '') {
                throw new InvalidArgumentException('Confira CPF, nome e academia.');
            }
            if (!$region || !$grade) {
                throw new InvalidArgumentException('A delegacia regional ou graduação precisa corresponder ao catálogo.');
            }
            $institutionKey = strtolower(trim($academy));
            if (isset($institutionRegions[$institutionKey]) && $institutionRegions[$institutionKey] !== (int) $region) {
                throw new InvalidArgumentException('A delegacia regional do atleta diverge da vinculada à entidade.');
            }
            if (isset($newInstitutionRegions[$institutionKey]) && $newInstitutionRegions[$institutionKey] !== (int) $region) {
                throw new InvalidArgumentException('A mesma entidade aparece vinculada a delegacias regionais diferentes no arquivo.');
            }
            $newInstitutionRegions[$institutionKey] = (int) $region;
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new InvalidArgumentException('E-mail inválido.');
            }
            if ($birthDate !== '' && !validAthleteBirthDate($birthDate)) {
                throw new InvalidArgumentException('Data de nascimento inválida; use AAAA-MM-DD.');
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
            $plan['records'][] = [$exists, $registration, $cpf, $name, $academy, $region, $grade, $phone, $email, $birthDate];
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
                (registration, cpf, name, institution_id, graduation_id, phone, email, birth_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            $update = $db->prepare('UPDATE athletes SET name = ?, institution_id = ?, graduation_id = ?,
                phone = ?, email = ?, birth_date = COALESCE(?, birth_date)
                WHERE registration = ? AND cpf = ?');
            foreach ($plan['records'] as [$exists, $registration, $cpf, $name, $academy, $region, $grade, $phone, $email, $birthDate]) {
                $institutionId = institutionEnsure($db, $academy, (int) $region);
                $details = [$name, $institutionId, $grade, $phone, $email];
                if ($exists) {
                    $update->execute([...$details, $birthDate ?: null, $registration, $cpf]);
                } else {
                    $insert->execute([$registration, $cpf, ...$details, $birthDate ?: null]);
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

function validAthleteBirthDate(string $date): bool
{
    $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
    return $parsed !== false && $parsed->format('Y-m-d') === $date
        && $parsed <= new DateTimeImmutable('today');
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
    $athlete = courseRows($db, "SELECT a.registration, a.name, i.name AS academy, i.region_id, a.graduation_id,
        a.email <> '' AS has_email, a.phone <> '' AS has_phone, r.name AS region, g.name AS graduation
        FROM athletes a JOIN institutions i ON i.id = a.institution_id
        JOIN regions r ON r.id = i.region_id JOIN graduations g ON g.id = a.graduation_id
        WHERE $column = ?", [$value])[0] ?? null;
    if (!$athlete) {
        throw new InvalidArgumentException('Cadastro federativo não localizado. Confira o identificador ou procure a Federação.');
    }
    $priceGroupName = null;
    $bankingId = (int) $course['banking_id'];
    foreach ($course['price_groups'] as $index => $group) {
        if (in_array((string) $athlete['graduation_id'], array_map('strval', $group['graduation_ids'] ?? []), true)) {
            $priceGroupName = trim((string) ($group['name'] ?? '')) ?: 'Grupo ' . ($index + 1);
            break;
        }
    }
    $existingEnrollment = courseRows($db, 'SELECT e.id, e.amount_cents, p.id AS payment_id, p.payment_status, p.charge_reference
        FROM enrollments e LEFT JOIN enrollment_payment_details p ON p.enrollment_id = e.id
        WHERE e.course_id = ? AND e.registration = ?', [$course['id'], $athlete['registration']])[0] ?? null;
    if ($existingEnrollment) {
        unset($athlete['graduation_id'], $athlete['region_id']);
        return [
            'athlete' => $athlete,
            'amount_cents' => (int) $existingEnrollment['amount_cents'],
            'price_group_name' => $priceGroupName,
            'periods' => [],
            'banking_id' => $bankingId,
            'payment_methods' => [],
            'already_enrolled' => true,
            'payment_id' => $existingEnrollment['payment_id'] === null ? null : (int) $existingEnrollment['payment_id'],
            'existing_payment' => [
                'status' => $existingEnrollment['payment_status'],
                'charge_reference' => $existingEnrollment['charge_reference'],
            ],
        ];
    }
    $prices = array_column($course['prices'], 'amount_cents', 'graduation_id');
    $price = $prices[$athlete['graduation_id']] ?? null;
    if ($price === null || (!$course['allow_other_regions'] && (int) $athlete['region_id'] !== (int) $course['region_id'])) {
        throw new InvalidArgumentException('Seu cadastro federativo não atende aos critérios de graduação ou delegacia regional deste curso.');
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
    return [
        'athlete' => $athlete,
        'amount_cents' => $price,
        'price_group_name' => $priceGroupName,
        'periods' => $periods,
        'banking_id' => $bankingId,
        'payment_methods' => $price > 0 ? bankingMethods(bankingSettings($db, $bankingId)) : [],
    ];
}

function enrollmentVersion(array $options): string
{
    return hash('sha256', json_encode($options, JSON_THROW_ON_ERROR));
}

function confirmEnrollment(PDO $db, string $slug, string $registration, string $version, ?string $paymentMethod): array
{
    $db->beginTransaction();
    try {
        $row = courseRows($db, 'SELECT id FROM courses WHERE slug = ? FOR UPDATE', [$slug])[0] ?? null;
        if (!$row) {
            throw new InvalidArgumentException('Curso não encontrado.');
        }
        courseRows($db, 'SELECT registration FROM athletes WHERE registration = ? FOR UPDATE', [$registration]);
        $course = enrollmentCourse($db, $slug);
        $existing = courseRows($db, 'SELECT id, amount_cents FROM enrollments WHERE course_id = ? AND registration = ? FOR UPDATE',
            [$row['id'], $registration])[0] ?? null;
        if ($existing) {
            $existingPayment = courseRows($db, 'SELECT id FROM enrollment_payment_details WHERE enrollment_id = ?', [$existing['id']])[0] ?? null;
            $accessToken = null;
            if (!$existingPayment && (int) $existing['amount_cents'] > 0) {
                $options = enrollmentOptions($db, $course, 'registration', $registration);
                if (!hash_equals($version, enrollmentVersion($options))) {
                    throw new CourseConflict('Os dados da inscrição mudaram. Consulte o cadastro novamente.');
                }
                if (!is_string($paymentMethod) || !in_array($paymentMethod, $options['payment_methods'], true)) {
                    throw new InvalidArgumentException('Selecione uma forma de pagamento disponível.');
                }
                $accessToken = createEnrollmentPayment($db, (int) $existing['id'], (int) $existing['amount_cents'], $paymentMethod, $options['banking_id']);
            } elseif ($existingPayment) {
                $accessToken = issuePaymentAccessToken($db, (int) $existingPayment['id']);
            }
            $db->commit();
            return ['id' => (string) $existing['id'], 'access_token' => $accessToken];
        }
        $options = enrollmentOptions($db, $course, 'registration', $registration);
        if (!hash_equals($version, enrollmentVersion($options))) {
            throw new CourseConflict('Os dados da inscrição mudaram. Consulte o cadastro novamente.');
        }
        $athlete = $options['athlete'];
        $athleteRegion = courseRows($db, 'SELECT i.region_id FROM athletes a
            JOIN institutions i ON i.id = a.institution_id WHERE a.registration = ?', [$registration])[0] ?? null;
        if (!$athleteRegion) {
            throw new CourseConflict('A delegacia regional da entidade não está mais disponível. Consulte o cadastro novamente.');
        }
        courseChange($db, 'INSERT INTO enrollments (course_id, registration, athlete_name, academy, region_id, graduation, amount_cents)
            VALUES (?, ?, ?, ?, ?, ?, ?)', [$row['id'], $registration, $athlete['name'], $athlete['academy'],
            (int) $athleteRegion['region_id'], $athlete['graduation'], $options['amount_cents']]);
        $id = (int) $db->lastInsertId();
        $accessToken = null;
        if ($options['amount_cents'] > 0) {
            if (!is_string($paymentMethod) || !in_array($paymentMethod, $options['payment_methods'], true)) {
                throw new InvalidArgumentException('Selecione uma forma de pagamento disponível.');
            }
            $accessToken = createEnrollmentPayment($db, $id, (int) $options['amount_cents'], $paymentMethod, $options['banking_id']);
        }
        $db->commit();
        return ['id' => (string) $id, 'access_token' => $accessToken];
    } catch (Throwable $error) {
        $db->rollBack();
        throw $error;
    }
}

function enrollmentReceipt(PDO $db, string $slug, string $id): ?array
{
    $receipt = courseRows($db, 'SELECT e.id, e.course_id, e.athlete_name, e.academy, e.graduation, e.amount_cents,
        e.participation_status, c.name AS course_name
        FROM enrollments e JOIN courses c ON c.id = e.course_id WHERE c.slug = ? AND e.id = ?', [$slug, $id])[0] ?? null;
    if (!$receipt) {
        return null;
    }
    $payment = courseRows($db, 'SELECT id, charge_reference, method, amount_cents, bank_snapshot, payment_status, created_at
        FROM enrollment_payment_details WHERE enrollment_id = ?', [$id])[0] ?? null;
    if ($payment) {
        $paymentId = (int) $payment['id'];
        $payment['bank_snapshot'] = json_decode($payment['bank_snapshot'], true, flags: JSON_THROW_ON_ERROR);
        $payment['proofs'] = paymentProofHistory($db, $paymentId);
        unset($payment['id']);
    }
    $receipt['course'] = courseDetail($db, $slug, true);
    $receipt['payment'] = $payment;
    return $receipt;
}

function enrollmentReceiptByAccessToken(PDO $db, string $slug, string $accessToken): ?array
{
    $paymentId = paymentIdForAccessToken($db, $slug, $accessToken);
    if (!$paymentId) {
        return null;
    }
    $row = courseRows($db, 'SELECT e.id FROM enrollment_payment_details p
        JOIN enrollments e ON e.id = p.enrollment_id WHERE p.id = ?', [$paymentId])[0] ?? null;
    return $row ? enrollmentReceipt($db, $slug, (string) $row['id']) : null;
}

function recoverEnrollmentPaymentAccess(PDO $db, string $slug, string $registration, string $cpf): ?string
{
    $registration = trim($registration);
    $cpf = preg_replace('/[. -]/', '', trim($cpf));
    if (!preg_match('/^[0-9]{5}$/D', $registration) || !preg_match('/^[0-9]{11}$/D', $cpf)) {
        throw new InvalidArgumentException('Informe o Registro FPRJ com 5 dígitos e o CPF com 11 dígitos.');
    }
    $row = courseRows($db, 'SELECT p.id AS payment_id FROM courses c
        JOIN enrollments e ON e.course_id = c.id
        JOIN athletes a ON a.registration = e.registration
        JOIN enrollment_payment_details p ON p.enrollment_id = e.id
        WHERE c.slug = ? AND a.registration = ? AND a.cpf = ?', [$slug, $registration, $cpf])[0] ?? null;
    if (!$row) {
        return null;
    }
    return issuePaymentAccessToken($db, (int) $row['payment_id']);
}

function adminEnrollmentList(PDO $db, array $admin, array $query): array
{
    $courseId = filter_var($query['course'] ?? '', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) ?: null;
    $page = max(1, min(100000, (int) ($query['page'] ?? 1)));
    $searchValue = $query['search'] ?? '';
    if (!is_string($searchValue)) {
        throw new InvalidArgumentException('Pesquisa inválida.');
    }
    $search = trim($searchValue);
    if (strlen($search) > 120) {
        throw new InvalidArgumentException('A pesquisa deve ter até 120 caracteres.');
    }
    $regionFilter = '';
    $courseParams = [];
    if (!in_array($admin['role'], ['administrator', 'state_manager'], true)) {
        $regions = courseRows($db, 'SELECT region_id FROM admin_regions WHERE admin_id = ?', [$admin['id']]);
        if (!$regions) {
            return ['courses' => [], 'enrollments' => [], 'total' => 0, 'page' => 1, 'pages' => 0];
        }
        $regionIds = array_map(static fn ($row) => (int) $row['region_id'], $regions);
        $regionFilter = ' WHERE c.region_id IN (' . implode(',', array_fill(0, count($regionIds), '?')) . ')';
        $courseParams = $regionIds;
    }
    $courses = courseRows($db, 'SELECT c.id, c.name, r.name AS region FROM courses c
        LEFT JOIN regions r ON r.id = c.region_id' . $regionFilter . ' ORDER BY c.starts_on DESC, c.name', $courseParams);
    if ($courseId !== null) {
        $course = courseRows($db, 'SELECT id, region_id FROM courses WHERE id = ?', [$courseId])[0] ?? null;
        if (!$course || !permitted($db, $admin, 'finance', $course['region_id'] === null ? null : (int) $course['region_id'])) {
            throw new InvalidArgumentException('Curso não encontrado ou sem permissão.');
        }
    }
    if ($courseId === null) {
        return ['courses' => $courses, 'enrollments' => [], 'total' => 0, 'page' => 1, 'pages' => 0];
    }
    $where = ['e.course_id = ?'];
    $params = [$courseId];
    if ($search !== '') {
        $where[] = '(e.athlete_name LIKE ? OR e.academy LIKE ? OR e.registration LIKE ?)';
        $term = '%' . $search . '%';
        array_push($params, $term, $term, $term);
    }
    $clause = implode(' AND ', $where);
    $total = (int) (courseRows($db, 'SELECT COUNT(*) AS count FROM enrollments e WHERE ' . $clause, $params)[0]['count'] ?? 0);
    $perPage = 25;
    $pages = (int) ceil($total / $perPage);
    $page = $pages ? min($page, $pages) : 1;
    $enrollments = courseRows($db, 'SELECT e.id, e.registration, e.athlete_name, e.academy, r.name AS region, e.graduation,
        e.participation_status,
        e.amount_cents, e.created_at, p.charge_reference, p.method, p.payment_status,
        EXISTS (SELECT 1 FROM payment_proofs f WHERE f.payment_id = p.id) AS has_proof
        FROM enrollments e JOIN regions r ON r.id = e.region_id
        LEFT JOIN enrollment_payment_details p ON p.enrollment_id = e.id
        WHERE ' . $clause . ' ORDER BY e.created_at DESC, e.id DESC LIMIT ' . $perPage . ' OFFSET ' . (($page - 1) * $perPage), $params);
    return ['courses' => $courses, 'enrollments' => $enrollments, 'total' => $total, 'page' => $page, 'pages' => $pages];
}

function adminEnrollmentProofs(PDO $db, array $admin, int $enrollmentId): array
{
    $enrollment = courseRows($db, 'SELECT e.id, c.region_id FROM enrollments e
        JOIN courses c ON c.id = e.course_id WHERE e.id = ?', [$enrollmentId])[0] ?? null;
    if (!$enrollment || !permitted($db, $admin, 'finance', $enrollment['region_id'] === null ? null : (int) $enrollment['region_id'])) {
        throw new InvalidArgumentException('Inscrição não encontrada ou sem permissão.');
    }
    return courseRows($db, 'SELECT f.id, f.original_name, f.mime_type, f.size_bytes, f.status, f.submitted_at, f.review_note
        FROM payment_proofs f JOIN enrollment_payment_details p ON p.id = f.payment_id
        WHERE p.enrollment_id = ? ORDER BY f.submitted_at DESC, f.id DESC', [$enrollmentId]);
}

function adminPaymentProofFile(PDO $db, array $admin, int $proofId): ?array
{
    $proof = courseRows($db, 'SELECT f.storage_name, f.mime_type, f.original_name, c.region_id
        FROM payment_proofs f JOIN enrollment_payment_details p ON p.id = f.payment_id
        JOIN enrollments e ON e.id = p.enrollment_id JOIN courses c ON c.id = e.course_id
        WHERE f.id = ?', [$proofId])[0] ?? null;
    if (!$proof || !permitted($db, $admin, 'finance', $proof['region_id'] === null ? null : (int) $proof['region_id'])
        || !preg_match('/^[a-f0-9]{32}\.(pdf|jpg|png)$/D', $proof['storage_name'])) {
        return null;
    }
    return $proof;
}
