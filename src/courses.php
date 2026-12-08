<?php

declare(strict_types=1);

final class CourseConflict extends RuntimeException {}

function courseRows(PDO $db, string $sql, array $params = []): array
{
    $query = $db->prepare($sql);
    $query->execute($params);
    return $query->fetchAll(PDO::FETCH_ASSOC);
}

function courseChange(PDO $db, string $sql, array $params): void
{
    $query = $db->prepare($sql);
    $query->execute($params);
}

function courseText(array $input, string $key, int $limit): string
{
    $value = $input[$key] ?? '';
    if (!is_string($value) || strlen($value) > $limit || !preg_match('//u', $value)) {
        throw new InvalidArgumentException("Campo inválido ou muito longo: $key.");
    }
    return trim($value);
}

function courseList(array $input, string $key, int $limit): array
{
    $list = $input[$key] ?? [];
    if (!is_array($list) || !array_is_list($list) || count($list) > $limit) {
        throw new InvalidArgumentException("Lista inválida: $key.");
    }
    return $list;
}

function courseNumber(mixed $input, int $min = 1, int $max = 100000000): ?int
{
    if ($input === null || $input === '') {
        return null;
    }
    $number = filter_var($input, FILTER_VALIDATE_INT, ['options' => ['min_range' => $min, 'max_range' => $max]]);
    if ($number === false || is_bool($input)) {
        throw new InvalidArgumentException('Informe um número inteiro dentro dos limites permitidos.');
    }
    return $number;
}

function courseDate(array $input, string $key, string $format): ?string
{
    $value = courseText($input, $key, 20);
    if ($value === '') {
        return null;
    }
    $parsed = DateTimeImmutable::createFromFormat('!' . $format, $value, new DateTimeZone('America/Sao_Paulo'));
    if (!$parsed || $parsed->format($format) !== $value || ($format !== 'H:i' && (int) $parsed->format('Y') < 1000)) {
        throw new InvalidArgumentException("Data ou horário inválido: $key.");
    }
    return $value;
}

function courseInput(PDO $db, array $input): array
{
    $region = courseNumber($input['region_id'] ?? null);
    if ($region && !courseRows($db, 'SELECT id FROM regions WHERE id = ?', [$region])) {
        throw new InvalidArgumentException('Selecione uma delegacia regional cadastrada.');
    }
    $course = [
        'name' => courseText($input, 'name', 160),
        'region_id' => $region,
        'starts_on' => courseDate($input, 'starts_on', 'Y-m-d'),
        'ends_on' => courseDate($input, 'ends_on', 'Y-m-d'),
        'deadline' => courseDate($input, 'deadline', 'Y-m-d\TH:i'),
        'seats' => courseNumber($input['seats'] ?? null, 1, 1000000),
        'allow_other_regions' => (int) (($input['allow_other_regions'] ?? false) === true),
        'requirements' => courseText($input, 'requirements', 10000),
    ];

    if (array_key_exists('banking_id', $input)) {
        $bankingId = courseNumber($input['banking_id']);
        if ($bankingId === null || !courseRows($db, 'SELECT id FROM banking_settings WHERE id = ?', [$bankingId])) {
            throw new InvalidArgumentException('Selecione uma conta bancária cadastrada.');
        }
        $course['banking_id'] = $bankingId;
    }

    $catalog = array_column(courseRows($db, 'SELECT id FROM graduations WHERE active = TRUE'), 'id');
    $graduation = static function (mixed $value) use ($catalog): int {
        $id = courseNumber($value);
        if ($id === null || !in_array($id, $catalog, false)) {
            throw new InvalidArgumentException('Selecione uma graduação cadastrada.');
        }
        return $id;
    };

    $prices = [];
    if (array_key_exists('price_groups', $input)) {
        $groups = [];
        foreach (courseList($input, 'price_groups', 100) as $group) {
            if (!is_array($group)) {
                throw new InvalidArgumentException('Grupo de preço inválido.');
            }
            $amount = courseNumber($group['amount_cents'] ?? null, 0);
            $ids = array_map($graduation, courseList($group, 'graduation_ids', 100));
            $name = courseText($group, 'name', 120);
            if ($ids && $name === '') {
                throw new InvalidArgumentException('Informe um nome para cada grupo de preço com graduações.');
            }
            foreach ($ids as $id) {
                if (array_key_exists($id, $prices)) {
                    throw new InvalidArgumentException('Cada graduação pode pertencer a apenas um grupo de preço.');
                }
                $prices[$id] = $amount;
            }
            $groups[] = [
                'name' => $name,
                'amount_cents' => $amount,
                'graduation_ids' => $ids,
            ];
        }
        $course['price_groups'] = json_encode($groups, JSON_THROW_ON_ERROR);
    } else {
        $course['price_groups'] = null;
        foreach (courseList($input, 'prices', 100) as $row) {
            if (!is_array($row)) {
                throw new InvalidArgumentException('Preço inválido.');
            }
            if (($row['graduation_id'] ?? '') === '' && ($row['amount_cents'] ?? '') === '') {
                continue;
            }
            $id = $graduation($row['graduation_id'] ?? null);
            if (array_key_exists($id, $prices)) {
                throw new InvalidArgumentException('Informe apenas um preço por graduação.');
            }
            $prices[$id] = courseNumber($row['amount_cents'] ?? null, 0);
        }
    }

    $periods = [];
    foreach (courseList($input, 'periods', 50) as $period) {
        if (!is_array($period)) {
            throw new InvalidArgumentException('Período inválido.');
        }
        $activities = [];
        foreach (courseList($period, 'activities', 30) as $activity) {
            if (!is_array($activity)) {
                throw new InvalidArgumentException('Atividade inválida.');
            }
            $mapsUrl = courseText($activity, 'maps_url', 2048);
            if ($mapsUrl !== '' && (!filter_var($mapsUrl, FILTER_VALIDATE_URL)
                || !preg_match('~^https://(?:maps\.app\.goo\.gl/|goo\.gl/maps/|maps\.google\.com(?:\.br)?[/?]|(?:www\.)?google\.com(?:\.br)?/maps(?:[/?]|$))~i', $mapsUrl))) {
                throw new InvalidArgumentException('Informe um link HTTPS válido do Google Maps.');
            }
            $mapsEmbedUrl = courseText($activity, 'maps_embed_url', 2048);
            if ($mapsEmbedUrl !== '') {
                $embedParts = parse_url($mapsEmbedUrl);
                $validEmbedHost = in_array(strtolower($embedParts['host'] ?? ''), ['www.google.com', 'maps.google.com'], true);
                $validEmbedPath = preg_match('~^/maps/embed(?:/v1/(?:place|view|directions|streetview|search))?$~D', $embedParts['path'] ?? '') === 1
                    || (($embedParts['path'] ?? '') === '/maps' && str_contains($embedParts['query'] ?? '', 'output=embed'));
                if (!filter_var($mapsEmbedUrl, FILTER_VALIDATE_URL) || strtolower($embedParts['scheme'] ?? '') !== 'https'
                    || !$validEmbedHost || !$validEmbedPath || isset($embedParts['user']) || isset($embedParts['pass'])
                    || (isset($embedParts['port']) && (int) $embedParts['port'] !== 443)) {
                    throw new InvalidArgumentException('Use o endereço HTTPS de incorporação do Google Maps gerado em Compartilhar → Incorporar mapa.');
                }
            }
            $activities[] = [
                'title' => courseText($activity, 'title', 160),
                'instructor' => courseText($activity, 'instructor', 120),
                'location' => courseText($activity, 'location', 160),
                'maps_url' => $mapsUrl === '' ? null : $mapsUrl,
                'maps_embed_url' => $mapsEmbedUrl === '' ? null : $mapsEmbedUrl,
                'starts_at' => courseDate($activity, 'starts_at', 'H:i'),
                'ends_at' => courseDate($activity, 'ends_at', 'H:i'),
                'graduation_ids' => array_values(array_unique(array_map($graduation, courseList($activity, 'graduation_ids', 100)))),
            ];
        }
        $periods[] = [
            'label' => courseText($period, 'label', 120),
            'event_date' => courseDate($period, 'event_date', 'Y-m-d'),
            'required' => (int) (($period['required'] ?? false) === true),
            'activities' => $activities,
        ];
    }
    return [$course, $prices, $periods];
}

function validatePublication(array $course, array $prices, array $periods, bool $first): void
{
    if (!$course['name'] || !$course['region_id'] || !$course['starts_on'] || !$course['ends_on']
        || !$course['deadline'] || $course['ends_on'] < $course['starts_on']
        || substr($course['deadline'], 0, 10) > $course['starts_on']) {
        throw new InvalidArgumentException('Informe nome, delegacia regional e datas válidas. O prazo deve terminar até o dia de início do curso.');
    }
    $now = new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo'));
    if ($first && $course['deadline'] <= $now->format('Y-m-d\TH:i')) {
        throw new InvalidArgumentException('O prazo de inscrição deve estar no futuro para publicar.');
    }
    if (!$prices || in_array(null, $prices, true) || !$periods) {
        throw new InvalidArgumentException('Preencha os preços dos grupos com graduações elegíveis e cadastre a programação.');
    }

    $schedule = [];
    foreach ($periods as $period) {
        $date = $period['event_date'];
        if (!$period['label'] || !$date || $date < $course['starts_on'] || $date > $course['ends_on'] || !$period['activities']) {
            throw new InvalidArgumentException('Cada período precisa de nome, data dentro do curso e pelo menos uma atividade.');
        }
        foreach ($period['activities'] as $activity) {
            $start = $activity['starts_at'];
            $end = $activity['ends_at'];
            if (!$activity['title'] || !$activity['location'] || !$start || !$end || $start >= $end) {
                throw new InvalidArgumentException('Preencha título, local e horários válidos de cada atividade.');
            }
            $ids = $activity['graduation_ids'] ?: array_keys($prices);
            foreach ($ids as $id) {
                if (!array_key_exists($id, $prices)) {
                    throw new InvalidArgumentException('A programação contém uma graduação que não está na lista de preços.');
                }
                foreach ($schedule[$date][$id] ?? [] as [$previousStart, $previousEnd]) {
                    if ($start < $previousEnd && $end > $previousStart) {
                        throw new InvalidArgumentException("Há atividades simultâneas para a mesma graduação em $date.");
                    }
                }
                $schedule[$date][$id][] = [$start, $end];
            }
        }
    }
}

function uploadedProgram(?array $file): ?string
{
    if (!$file || ($file['error'] ?? null) === UPLOAD_ERR_NO_FILE) {
        return null;
    }
    if ($file['error'] !== UPLOAD_ERR_OK || $file['size'] < 5 || $file['size'] > 5 * 1024 * 1024
        || !is_uploaded_file($file['tmp_name'])) {
        throw new InvalidArgumentException('Envie um programa em PDF de até 5 MB.');
    }
    $pdf = file_get_contents($file['tmp_name']);
    if ($pdf === false || !str_starts_with($pdf, '%PDF-')
        || (new finfo(FILEINFO_MIME_TYPE))->buffer($pdf) !== 'application/pdf') {
        throw new InvalidArgumentException('O arquivo do programa precisa ser um PDF válido.');
    }
    return $pdf;
}

function saveCourse(PDO $db, ?int $id, array $input, ?string $pdf): array
{
    [$course, $prices, $periods] = courseInput($db, $input);
    $status = $input['status'] ?? 'draft';
    $db->beginTransaction();
    try {
        $old = $id ? (courseRows($db, 'SELECT * FROM courses WHERE id = ? FOR UPDATE', [$id])[0] ?? null) : null;
        if ($id && (!$old || (int) $old['revision'] !== courseNumber($input['revision'] ?? null))) {
            throw new CourseConflict('O curso mudou desde a abertura do editor. Recarregue a lista antes de salvar.');
        }
        $allowed = match ($old['status'] ?? 'draft') {
            'draft' => ['draft', 'published'],
            'published' => ['published', 'closed'],
            'closed' => ['closed'],
        };
        if (!in_array($status, $allowed, true)) {
            throw new InvalidArgumentException('Esta mudança de estado não é permitida.');
        }
        if ($status === 'closed' && ($old['status'] ?? '') === 'published') {
            courseChange($db, "UPDATE courses SET status = 'closed', revision = revision + 1 WHERE id = ?", [$id]);
            $saved = courseDetail($db, $id);
            $db->commit();
            return $saved;
        }
        if ($status === 'closed') {
            throw new InvalidArgumentException('O curso está encerrado.');
        }
        $slug = $old['slug'] ?? null;
        if ($status === 'published') {
            validatePublication($course, $prices, $periods, $slug === null);
            if ($slug === null) {
                $ascii = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $course['name']);
                $prefix = trim(substr(preg_replace('/[^a-z0-9]+/', '-', strtolower($ascii ?: 'curso')), 0, 90), '-');
                $slug = ($prefix ?: 'curso') . '-' . bin2hex(random_bytes(6));
            }
        }

        $course += ['status' => $status, 'slug' => $slug];
        $columns = array_keys($course);
        if ($id) {
            $set = implode(', ', array_map(static fn ($key) => "$key = ?", $columns));
            courseChange($db, "UPDATE courses SET $set, revision = revision + 1 WHERE id = ?", [...array_values($course), $id]);
            courseChange($db, 'DELETE FROM course_prices WHERE course_id = ?', [$id]);
            courseChange($db, 'DELETE FROM course_periods WHERE course_id = ?', [$id]);
            courseChange($db, 'DELETE FROM course_locations WHERE course_id = ?', [$id]);
        } else {
            $fields = implode(', ', $columns);
            $params = implode(', ', array_fill(0, count($columns), '?'));
            courseChange($db, "INSERT INTO courses ($fields) VALUES ($params)", array_values($course));
            $id = (int) $db->lastInsertId();
        }

        foreach ($prices as $grade => $price) {
            courseChange($db, 'INSERT INTO course_prices VALUES (?, ?, ?)', [$id, $grade, $price]);
        }
        $locations = [];
        foreach ($periods as $period) {
            courseChange($db, 'INSERT INTO course_periods (course_id, label, event_date, required) VALUES (?, ?, ?, ?)',
                [$id, $period['label'], $period['event_date'], $period['required']]);
            $periodId = $db->lastInsertId();
            foreach ($period['activities'] as $activity) {
                $location = $activity['location'];
                if ($location !== '' && !isset($locations[$location])) {
                    courseChange($db, 'INSERT INTO course_locations (course_id, name) VALUES (?, ?)', [$id, $location]);
                    $locations[$location] = $db->lastInsertId();
                }
                courseChange($db, 'INSERT INTO course_activities (period_id, location_id, title, instructor, starts_at, ends_at, maps_url, maps_embed_url)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [$periodId, $locations[$location] ?? null, $activity['title'],
                    $activity['instructor'], $activity['starts_at'], $activity['ends_at'], $activity['maps_url'], $activity['maps_embed_url']]);
                $activityId = $db->lastInsertId();
                foreach ($activity['graduation_ids'] as $grade) {
                    courseChange($db, 'INSERT INTO course_activity_graduations VALUES (?, ?)', [$activityId, $grade]);
                }
            }
        }
        if ($pdf !== null) {
            courseChange($db, 'INSERT INTO course_programs VALUES (?, ?) ON DUPLICATE KEY UPDATE pdf = VALUES(pdf)', [$id, $pdf]);
        }
        $saved = courseDetail($db, $id);
        $db->commit();
    } catch (Throwable $error) {
        $db->rollBack();
        throw $error;
    }
    return $saved;
}

function courseDetail(PDO $db, int|string $identifier, bool $public = false): ?array
{
    $where = $public ? "c.slug = ? AND c.status IN ('published', 'closed')" : 'c.id = ?';
    $course = courseRows($db, "SELECT c.*, r.name AS region, EXISTS (
        SELECT 1 FROM course_programs p WHERE p.course_id = c.id
    ) AS has_program FROM courses c LEFT JOIN regions r ON r.id = c.region_id WHERE $where", [$identifier])[0] ?? null;
    if (!$course) {
        return null;
    }
    unset($course['contact_name'], $course['contact_email'], $course['contact_phone']);
    $id = $course['id'];
    $course['deadline'] = $course['deadline'] ? str_replace(' ', 'T', substr($course['deadline'], 0, 16)) : null;
    $course['prices'] = courseRows($db, 'SELECT p.graduation_id, p.amount_cents, g.name FROM course_prices p
        JOIN graduations g ON g.id = p.graduation_id WHERE p.course_id = ? ORDER BY g.sort_order', [$id]);
    if ($course['price_groups'] !== null) {
        $course['price_groups'] = json_decode($course['price_groups'], true, flags: JSON_THROW_ON_ERROR);
    } else {
        $groups = [];
        foreach ($course['prices'] as $price) {
            $amount = $price['amount_cents'];
            $key = $amount ?? 'pending';
            $groups[$key] ??= ['name' => '', 'amount_cents' => $amount, 'graduation_ids' => []];
            $groups[$key]['graduation_ids'][] = $price['graduation_id'];
        }
        $course['price_groups'] = array_values($groups);
    }
    $course['periods'] = courseRows($db, 'SELECT id, label, event_date, required FROM course_periods
        WHERE course_id = ? ORDER BY event_date, id', [$id]);
    $activities = courseRows($db, 'SELECT a.id, a.period_id, a.title, a.instructor, l.name AS location, a.maps_url, a.maps_embed_url,
        LEFT(a.starts_at, 5) AS starts_at, LEFT(a.ends_at, 5) AS ends_at
        FROM course_activities a JOIN course_periods p ON p.id = a.period_id
        LEFT JOIN course_locations l ON l.id = a.location_id WHERE p.course_id = ? ORDER BY a.starts_at, a.id', [$id]);
    $grades = courseRows($db, 'SELECT ag.activity_id, g.id, g.name FROM course_activity_graduations ag
        JOIN graduations g ON g.id = ag.graduation_id JOIN course_activities a ON a.id = ag.activity_id
        JOIN course_periods p ON p.id = a.period_id WHERE p.course_id = ? ORDER BY g.sort_order', [$id]);
    $byActivity = [];
    $byPeriod = [];
    foreach ($grades as $grade) {
        $byActivity[$grade['activity_id']][] = $grade;
    }
    foreach ($activities as $activity) {
        $activity['graduations'] = $byActivity[$activity['id']] ?? [];
        $activity['graduation_ids'] = array_column($activity['graduations'], 'id');
        $byPeriod[$activity['period_id']][] = $activity;
    }
    foreach ($course['periods'] as &$period) {
        $period['activities'] = $byPeriod[$period['id']] ?? [];
    }
    unset($period);
    if ($public) {
        unset($course['revision'], $course['created_at'], $course['updated_at']);
    }
    return $course;
}

function sendProgram(PDO $db, string $identifier, bool $public): never
{
    $where = $public ? "c.slug = ? AND c.status IN ('published', 'closed')" : 'c.id = ?';
    $file = courseRows($db, "SELECT p.pdf FROM course_programs p JOIN courses c ON c.id = p.course_id WHERE $where", [$identifier])[0] ?? null;
    if (!$file) {
        respond(['error' => 'Programa não encontrado.'], 404);
    }
    header('Content-Type: application/pdf');
    header('Content-Disposition: attachment; filename="programa-fprj.pdf"');
    header('Content-Length: ' . strlen($file['pdf']));
    echo $file['pdf'];
    exit;
}
