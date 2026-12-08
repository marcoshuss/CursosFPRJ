<?php

declare(strict_types=1);

function kyuResponsible(PDO $db, string $registration): ?array
{
    return courseRows($db, 'SELECT a.registration, a.name, i.id AS institution_id, i.name AS academy, g.name AS graduation
        FROM athletes a JOIN institutions i ON i.id = a.institution_id JOIN graduations g ON g.id = a.graduation_id
        WHERE a.registration = ? AND a.is_institution_responsible = TRUE', [$registration])[0] ?? null;
}

function kyuOfficeSuggestion(PDO $db, int $institutionId, int $year): string
{
    $next = (int) courseRows($db, 'SELECT COALESCE(MAX(office_sequence), 0) + 1 AS next_sequence
        FROM kyu_requests WHERE institution_id = ? AND office_year = ?', [$institutionId, $year])[0]['next_sequence'];
    return sprintf('%02d/%04d', $next, $year);
}

function kyuAthleteLookup(PDO $db, array $responsible, int $year, string $query): array
{
    $query = trim($query);
    if ($query === '') return [];
    $byRegistration = preg_match('/^[0-9]{5}$/D', $query) === 1;
    if (!$byRegistration && strlen($query) < 2) return [];
    $condition = $byRegistration ? 'a.registration = ?' : 'a.name LIKE ?';
    $needle = $byRegistration ? $query : '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $query) . '%';
    $rows = courseRows($db, "SELECT a.registration, a.name, g.name AS graduation,
            CASE WHEN a.birth_date IS NULL THEN NULL ELSE YEAR(a.birth_date) END AS birth_year,
            COALESCE(af.amount_cents, 0) AS annual_fee_cents,
            COALESCE(kf.amount_cents, 0) AS kyu_change_fee_cents
        FROM athletes a JOIN graduations g ON g.id = a.graduation_id
        LEFT JOIN annual_fee_rate_grades ag ON ag.exercise_year = ? AND ag.graduation_id = a.graduation_id
        LEFT JOIN annual_fee_rates af ON af.exercise_year = ag.exercise_year AND af.group_code = ag.group_code
        LEFT JOIN kyu_fee_rates kf ON kf.exercise_year = ? AND kf.fee_code = 'kyu_change'
        WHERE a.institution_id = ? AND $condition ORDER BY a.name, a.registration LIMIT 12",
        [$year, $year, $responsible['institution_id'], $needle]);
    foreach ($rows as &$row) {
        $row['next_graduations'] = kyuNextGraduations($row['graduation']);
    }
    unset($row);
    return $rows;
}

function kyuNextGraduations(string $current): array
{
    $grades = [
        'Branca' => ['Branca com ponteira Cinza'],
        'Cinza' => ['Cinza com ponteira Azul', 'Azul'],
        'Azul' => ['Azul com ponteira Amarela', 'Amarela'],
        'Amarela' => ['Amarela com ponteira Laranja', 'Laranja'],
        'Laranja' => ['Verde'], 'Verde' => ['Roxa'], 'Roxa' => ['Marrom'], 'Marrom' => ['1º Dan'],
    ];
    return $grades[$current] ?? [];
}

function kyuRequestAthletes(PDO $db, int $requestId): array
{
    $rows = courseRows($db, 'SELECT id, athlete_registration AS registration, athlete_name AS name,
        athlete_graduation AS graduation, birth_year, annual_fee_cents, kyu_change_fee_cents,
        next_graduation, requests_promotion, (annual_fee_cents + IF(requests_promotion, kyu_change_fee_cents, 0)) AS total_cents
        FROM kyu_request_athletes WHERE request_id = ? ORDER BY athlete_name, athlete_registration', [$requestId]);
    return ['athletes' => $rows, 'total_cents' => array_sum(array_column($rows, 'total_cents'))];
}

function addKyuRequestAthlete(PDO $db, array $responsible, int $requestId, array $input): array
{
    $registration = courseText($input, 'registration', 32);
    $promotion = filter_var($input['requests_promotion'] ?? false, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    $nextGraduation = courseText($input, 'next_graduation', 120);
    if (!preg_match('/^[0-9]{5}$/D', $registration) || $promotion === null || ($promotion && $nextGraduation === '')) {
        throw new InvalidArgumentException('Informe um Registro F.PR.J. válido e a opção de promoção.');
    }
    $db->beginTransaction();
    try {
        $request = courseRows($db, "SELECT id, exercise_year FROM kyu_requests
            WHERE id = ? AND responsible_registration = ? AND status = 'draft' FOR UPDATE",
            [$requestId, $responsible['registration']])[0] ?? null;
        if (!$request) throw new CourseConflict('Salve primeiro o cabeçalho do pedido ou reabra um rascunho disponível.');
        $athlete = kyuAthleteLookup($db, $responsible, (int) $request['exercise_year'], $registration)[0] ?? null;
        if (!$athlete) throw new InvalidArgumentException('Atleta não encontrado nesta entidade. Confira o nome ou o Registro F.PR.J.');
        if ($promotion && !in_array($nextGraduation, kyuNextGraduations($athlete['graduation']), true)) {
            throw new InvalidArgumentException('Selecione a próxima faixa disponível para a graduação atual do atleta.');
        }
        if ((int) $athlete['annual_fee_cents'] <= 0 || ($promotion && (int) $athlete['kyu_change_fee_cents'] <= 0)) {
            throw new InvalidArgumentException('Não há tarifa configurada para a graduação ou exercício selecionado.');
        }
        courseChange($db, 'INSERT INTO kyu_request_athletes
            (request_id, athlete_registration, athlete_name, athlete_graduation, next_graduation, birth_year,
             annual_fee_cents, kyu_change_fee_cents, requests_promotion)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [$requestId, $athlete['registration'], $athlete['name'],
            $athlete['graduation'], $promotion ? $nextGraduation : null, $athlete['birth_year'], $athlete['annual_fee_cents'],
            $athlete['kyu_change_fee_cents'], (int) $promotion]);
        $result = kyuRequestAthletes($db, $requestId);
        $db->commit();
        return $result;
    } catch (Throwable $error) {
        $db->rollBack();
        if ($error instanceof PDOException && ($error->errorInfo[1] ?? null) === 1062) {
            throw new CourseConflict('Este atleta já foi incluído neste pedido.');
        }
        throw $error;
    }
}

function removeKyuRequestAthlete(PDO $db, array $responsible, int $requestId, int $rowId): array
{
    $db->beginTransaction();
    try {
        if (!courseRows($db, "SELECT id FROM kyu_requests WHERE id = ? AND responsible_registration = ?
            AND status = 'draft' FOR UPDATE", [$requestId, $responsible['registration']])) {
            throw new CourseConflict('Somente atletas de um rascunho podem ser removidos.');
        }
        courseChange($db, 'DELETE FROM kyu_request_athletes WHERE id = ? AND request_id = ?', [$rowId, $requestId]);
        $result = kyuRequestAthletes($db, $requestId);
        $db->commit();
        return $result;
    } catch (Throwable $error) {
        $db->rollBack();
        throw $error;
    }
}

function submitKyuRequest(PDO $db, array $responsible, int $requestId): array
{
    $db->beginTransaction();
    try {
        $request = courseRows($db, 'SELECT id, status FROM kyu_requests
            WHERE id = ? AND responsible_registration = ? FOR UPDATE', [$requestId, $responsible['registration']])[0] ?? null;
        if (!$request) throw new CourseConflict('Pedido não encontrado.');
        if ($request['status'] === 'submitted') {
            $db->commit();
            return ['id' => $requestId, 'status' => 'submitted'];
        }
        if (!courseRows($db, 'SELECT id FROM kyu_request_athletes WHERE request_id = ? LIMIT 1 FOR UPDATE', [$requestId])) {
            throw new InvalidArgumentException('Adicione ao menos um atleta antes de enviar o pedido.');
        }
        courseChange($db, "UPDATE kyu_requests SET status = 'submitted', submitted_at = CURRENT_TIMESTAMP
            WHERE id = ? AND status = 'draft'", [$requestId]);
        $db->commit();
        return ['id' => $requestId, 'status' => 'submitted'];
    } catch (Throwable $error) {
        $db->rollBack();
        throw $error;
    }
}

function kyuAdminRequestList(PDO $db, array $filters = []): array
{
    $institutionId = courseNumber($filters['institution_id'] ?? null);
    $regionId = courseNumber($filters['region_id'] ?? null);
    $year = courseNumber($filters['year'] ?? null, 2000, 9999);
    $month = courseNumber($filters['month'] ?? null, 1, 12);
    $where = ["r.status = 'submitted'"];
    $params = [];
    if ($institutionId) { $where[] = 'r.institution_id = ?'; $params[] = $institutionId; }
    if ($regionId) { $where[] = 'i.region_id = ?'; $params[] = $regionId; }
    if ($year) { $where[] = 'YEAR(r.issue_date) = ?'; $params[] = $year; }
    if ($month) { $where[] = 'MONTH(r.issue_date) = ?'; $params[] = $month; }
    $requests = courseRows($db, "SELECT r.id, r.institution, rg.name AS region, r.responsible_name, r.issue_date, r.office_sequence,
        r.office_year, r.exercise_year, r.submitted_at, COUNT(a.id) AS athlete_count,
        COALESCE(SUM(a.annual_fee_cents + IF(a.requests_promotion, a.kyu_change_fee_cents, 0)), 0) AS total_cents
        FROM kyu_requests r JOIN institutions i ON i.id = r.institution_id
        JOIN regions rg ON rg.id = i.region_id LEFT JOIN kyu_request_athletes a ON a.request_id = r.id
        WHERE " . implode(' AND ', $where) . " GROUP BY r.id, rg.name ORDER BY r.submitted_at DESC, r.id DESC", $params);
    return [
        'requests' => $requests,
        'filters' => [
            'institutions' => courseRows($db, 'SELECT id, name FROM institutions WHERE active = TRUE ORDER BY name'),
            'regions' => courseRows($db, 'SELECT id, name FROM regions ORDER BY name'),
            'years' => array_map('intval', array_column(courseRows($db, "SELECT DISTINCT YEAR(issue_date) AS year FROM kyu_requests WHERE status = 'submitted' ORDER BY year DESC"), 'year')),
        ],
    ];
}

function kyuAdminRequestDetail(PDO $db, int $requestId): ?array
{
    $request = courseRows($db, "SELECT r.id, r.institution, rg.name AS region, r.responsible_name, r.responsible_registration, r.responsible_graduation,
        r.issue_date, r.exercise_year, r.office_sequence, r.office_year, r.request_annuality, r.homologated, r.homologation_date, r.submitted_at
        FROM kyu_requests r JOIN institutions i ON i.id = r.institution_id JOIN regions rg ON rg.id = i.region_id
        WHERE r.id = ? AND r.status = 'submitted'", [$requestId])[0] ?? null;
    if ($request) $request['roster'] = kyuRequestAthletes($db, $requestId);
    return $request;
}

function kyuRequestCsv(array $request): string
{
    $stream = fopen('php://temp', 'w+b');
    fwrite($stream, "\xEF\xBB\xBF");
    $write = static function (array $fields) use ($stream): void {
        fputcsv($stream, $fields, ';', '"', '');
    };
    $write(['Pedido de Kyu', sprintf('%02d/%04d', $request['office_sequence'], $request['office_year'])]);
    $write(['Entidade', $request['institution']]);
    $write(['Delegacia regional', $request['region']]);
    $write(['Professor', $request['responsible_name']]);
    $write(['Registro do professor', $request['responsible_registration']]);
    $write(['Data do ofício', date('d/m/Y', strtotime($request['issue_date']))]);
    $write(['Exercício', $request['exercise_year']]);
    $write(['Enviado em', $request['submitted_at']]);
    $write([]);
    $write(['Nome do atleta', 'Registro F.PR.J.', 'Faixa atual', 'Próxima faixa', 'Ano de nascimento', 'Anuidade (R$)', 'Mudança de Kyu (R$)', 'Total (R$)']);
    foreach ($request['roster']['athletes'] as $athlete) {
        $change = (int) $athlete['requests_promotion'] ? (int) $athlete['kyu_change_fee_cents'] : 0;
        $write([$athlete['name'], $athlete['registration'], $athlete['graduation'], $athlete['next_graduation'] ?? '',
            $athlete['birth_year'] ?? '', number_format((int) $athlete['annual_fee_cents'] / 100, 2, ',', '.'),
            number_format($change / 100, 2, ',', '.'), number_format((int) $athlete['total_cents'] / 100, 2, ',', '.')]);
    }
    $write(['TOTAL DO PEDIDO', '', '', '', '', '', '', number_format((int) $request['roster']['total_cents'] / 100, 2, ',', '.')]);
    rewind($stream);
    $csv = stream_get_contents($stream);
    fclose($stream);
    return $csv;
}

function kyuMoney(int $cents): string
{
    return 'R$ ' . number_format(intdiv($cents, 100), 0, ',', '.') . ',' . str_pad((string) ($cents % 100), 2, '0', STR_PAD_LEFT);
}

function renderKyuRequestDocument(array $request): string
{
    $escape = static fn($value): string => htmlspecialchars((string) ($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $rows = '';
    foreach ($request['roster']['athletes'] as $index => $athlete) {
        $promotionFee = (int) $athlete['requests_promotion'] ? (int) $athlete['kyu_change_fee_cents'] : 0;
        $rows .= '<tr><td>' . ($index + 1) . '</td><td>' . $escape($athlete['name']) . '</td><td>' . $escape($athlete['registration'])
            . '</td><td>' . $escape($athlete['graduation']) . '</td><td>' . $escape($athlete['next_graduation'] ?: '—')
            . '</td><td>' . $escape($athlete['birth_year'] ?: '—') . '</td><td>' . kyuMoney((int) $athlete['annual_fee_cents'])
            . '</td><td>' . ($promotionFee ? kyuMoney($promotionFee) : '—') . '</td><td>' . kyuMoney((int) $athlete['total_cents']) . '</td></tr>';
    }
    $homologation = (int) $request['homologated']
        ? 'No dia ' . date('d/m/Y', strtotime($request['homologation_date'])) . ', foram homologados os atletas que estão pagando a promoção de Kyu.'
        : '';
    return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<title>Pedido ' . $escape(sprintf('%02d/%04d', $request['office_sequence'], $request['office_year'])) . ' · FPRJ</title><style>'
        . 'body{font:14px Arial,sans-serif;color:#1e2a25;margin:24px}main{max-width:1100px;margin:auto}.actions{display:flex;justify-content:flex-end;gap:8px;margin-bottom:20px}'
        . '.actions button{padding:10px 16px;border:0;border-radius:6px;background:#23483d;color:#fff;font-weight:700;cursor:pointer}'
        . 'h1{text-align:center;font-size:20px;margin:4px 0 24px}.federation{text-align:center;font-weight:bold;line-height:1.6;margin-bottom:22px}.meta{display:grid;grid-template-columns:2fr 1fr 1fr;gap:10px;margin-bottom:18px}.field{border-bottom:1px solid #66736d;padding:8px 2px}.field b{display:block;font-size:11px;color:#52615a;text-transform:uppercase;margin-bottom:5px}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{border:1px solid #87918c;padding:7px;text-align:left}th{background:#edf1ee;font-size:12px}.total{text-align:right;font-size:17px;font-weight:bold;margin-top:16px}.signature{display:grid;grid-template-columns:1fr 1fr;gap:50px;margin:60px 20px 10px;text-align:center}.signature div{border-top:1px solid #333;padding-top:8px}@page{size:A4 landscape;margin:10mm}@media print{body{margin:0}.actions{display:none}main{max-width:none}tr{break-inside:avoid}}@media(max-width:700px){body{margin:12px}.meta{grid-template-columns:1fr 1fr}table{font-size:11px}th,td{padding:4px}}</style></head><body><main>'
        . '<div class="actions"><button onclick="window.print()">Imprimir / Salvar em PDF</button></div>'
        . '<div class="federation">FEDERAÇÃO PARANAENSE DE JUDÔ<br>FILIADA À CONFEDERAÇÃO BRASILEIRA DE JUDÔ</div>'
        . '<h1>PEDIDO À F.PR.JUDÔ · OFÍCIO ' . $escape(sprintf('%02d/%04d', $request['office_sequence'], $request['office_year'])) . '</h1>'
        . '<section class="meta"><div class="field"><b>Entidade</b>' . $escape($request['institution']) . '</div><div class="field"><b>Professor</b>' . $escape($request['responsible_name'])
        . '</div><div class="field"><b>Graduação</b>' . $escape($request['responsible_graduation']) . '</div><div class="field"><b>Registro F.PR.J.</b>' . $escape($request['responsible_registration'])
        . '</div><div class="field"><b>Data</b>' . date('d/m/Y', strtotime($request['issue_date'])) . '</div><div class="field"><b>Exercício</b>' . $escape($request['exercise_year']) . '</div></section>'
        . '<p>' . ((int) $request['request_annuality'] ? '☒' : '☐') . ' Peço a anuidade dos seguintes atletas.</p>'
        . ($homologation !== '' ? '<p>☒ ' . $escape($homologation) . '</p>' : '<p>☐ No dia ______, foram homologados os atletas que estão pagando a promoção de Kyu.</p>')
        . '<table><thead><tr><th>#</th><th>Nome do atleta</th><th>Registro F.PR.J.</th><th>Faixa atual</th><th>Próxima faixa</th><th>Ano nasc.</th><th>Anuidade</th><th>Mudança de Kyu</th><th>Total</th></tr></thead><tbody>'
        . $rows . '</tbody></table><div class="total">Total do pedido: ' . kyuMoney((int) $request['roster']['total_cents']) . '</div>'
        . '<div class="signature"><div>Professor responsável</div><div>Federação Paranaense de Judô</div></div></main></body></html>';
}

function saveKyuRequest(PDO $db, array $athlete, array $input, ?int $requestId = null): array
{
    $issueDate = courseDate($input, 'issue_date', 'Y-m-d');
    $exerciseYear = courseNumber($input['exercise_year'] ?? null, 2000, 9999);
    $annuality = filter_var($input['request_annuality'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    $office = courseText($input, 'office_number', 16);
    $seals = filter_var($input['request_seals'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    $homologated = filter_var($input['homologated'] ?? null, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
    $homologationDate = courseDate($input, 'homologation_date', 'Y-m-d');

    if (!$issueDate || !$exerciseYear || !courseRows($db, 'SELECT group_code FROM annual_fee_rates WHERE exercise_year = ? LIMIT 1', [$exerciseYear])
        || !preg_match('/^([0-9]{2,4})\/([0-9]{4})$/D', $office, $matches)
        || (int) $matches[1] < 1 || (int) $matches[1] > 9999
        || (int) $matches[2] !== (int) substr($issueDate, 0, 4)
        || $annuality === null || $seals === null || $homologated === null || (!$annuality && !$seals && !$homologated)
        || ($homologated && !$homologationDate)
        || ($homologated && $homologationDate > $issueDate)) {
        throw new InvalidArgumentException('Confira a data, o número do ofício e as opções do pedido. A homologação exige uma data anterior ou igual à data do ofício.');
    }

    $sequence = (int) $matches[1];
    $year = (int) $matches[2];
    $db->beginTransaction();
    try {
        $duplicate = courseRows($db, 'SELECT id FROM kyu_requests
            WHERE institution_id = ? AND office_year = ? AND office_sequence = ? AND id <> ? FOR UPDATE',
            [$athlete['institution_id'], $year, $sequence, $requestId ?? 0]);
        if ($duplicate) {
            throw new CourseConflict('Esse número de ofício já foi usado por esta instituição neste ano. Escolha outro número.');
        }

        $values = [$athlete['academy'], $athlete['institution_id'], $athlete['registration'], $athlete['name'], $athlete['graduation'],
            $issueDate, $exerciseYear, (int) $seals, (int) $annuality, $sequence, $year, (int) $homologated, $homologated ? $homologationDate : null];
        if ($requestId === null) {
            courseChange($db, 'INSERT INTO kyu_requests
                (institution, institution_id, responsible_registration, responsible_name, responsible_graduation, issue_date,
                 exercise_year, request_seals, request_annuality, office_sequence, office_year, homologated, homologation_date)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', $values);
            $requestId = (int) $db->lastInsertId();
        } else {
            $owned = courseRows($db, "SELECT id FROM kyu_requests WHERE id = ? AND responsible_registration = ? AND status = 'draft' FOR UPDATE",
                [$requestId, $athlete['registration']]);
            if (!$owned) {
                throw new CourseConflict('Este rascunho não está disponível para edição.');
            }
            $rosterExists = courseRows($db, 'SELECT id FROM kyu_request_athletes WHERE request_id = ? LIMIT 1', [$requestId]);
            $currentYear = courseRows($db, 'SELECT exercise_year FROM kyu_requests WHERE id = ?', [$requestId])[0]['exercise_year'];
            if ($rosterExists && (int) $currentYear !== $exerciseYear) {
                throw new CourseConflict('O exercício não pode ser alterado depois que atletas forem incluídos.');
            }
            courseChange($db, 'UPDATE kyu_requests SET institution = ?, institution_id = ?, responsible_registration = ?, responsible_name = ?,
                responsible_graduation = ?, issue_date = ?, exercise_year = ?, request_seals = ?, request_annuality = ?,
                office_sequence = ?, office_year = ?,
                homologated = ?, homologation_date = ? WHERE id = ?', [...$values, $requestId]);
        }
        $db->commit();
        return ['id' => $requestId, 'office_number' => sprintf('%02d/%04d', $sequence, $year), 'status' => 'draft'];
    } catch (Throwable $error) {
        $db->rollBack();
        if ($error instanceof PDOException && ($error->errorInfo[1] ?? null) === 1062) {
            throw new CourseConflict('Esse número de ofício já foi usado por esta instituição neste ano. Escolha outro número.');
        }
        throw $error;
    }
}
