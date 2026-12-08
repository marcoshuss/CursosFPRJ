<?php

declare(strict_types=1);

require __DIR__ . '/../src/auth.php';
require __DIR__ . '/../src/courses.php';
require __DIR__ . '/../src/payments.php';
require __DIR__ . '/../src/athletes.php';
require __DIR__ . '/../src/kyu.php';
require __DIR__ . '/../src/institutions.php';
require __DIR__ . '/../src/kyu-fees.php';

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'];

if ($path === '/assets/app.js') {
    return false;
}

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');

session_set_cookie_params([
    'path' => '/',
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'httponly' => true,
    'samesite' => 'Lax',
]);
ini_set('session.use_strict_mode', '1');
session_start();

function respond(array $body, int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=UTF-8');
    echo json_encode($body, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    exit;
}

$_SESSION['csrf'] ??= bin2hex(random_bytes(32));

if ($path === '/' || $path === '/admin') {
    if ($method !== 'GET') {
        respond(['error' => 'Método inválido.'], 405);
    }
    if ($path === '/' || empty($_SESSION['admin']) || ($_SESSION['expires'] ?? 0) <= time()) {
        header('Location: /admin/login', true, 303);
        exit;
    }
}

try {
    if ($method === 'GET' && in_array($path, ['/pedido-de-kyu/login', '/pedido-de-kyu'], true)) {
        if ($path === '/pedido-de-kyu' && (empty($_SESSION['kyu_registration']) || ($_SESSION['kyu_expires'] ?? 0) <= time())) {
            header('Location: /pedido-de-kyu/login', true, 303);
            exit;
        }
        if ($path === '/pedido-de-kyu/login' && !empty($_SESSION['kyu_registration']) && ($_SESSION['kyu_expires'] ?? 0) > time()) {
            header('Location: /pedido-de-kyu', true, 303);
            exit;
        }
        echo '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">'
            . '<meta name="viewport" content="width=device-width,initial-scale=1">'
            . '<title>Pedido de Kyu · FPRJ</title></head>'
            . '<body><div id="app"></div><script defer src="/assets/app.js"></script></body></html>';
        exit;
    }

    $coursePage = preg_match('~^/cursos/([a-z0-9-]+)(?:/detalhes|/inscricao(?:/comprovante)?)?$~D', $path, $coursePagePath);
    if ($method === 'GET' && (in_array($path, ['/admin', '/admin/login'], true) || $coursePage)) {
        if ($coursePage && !courseRows(
            database(), "SELECT id FROM courses WHERE slug = ? AND status IN ('published', 'closed')", [$coursePagePath[1]]
        )) {
            http_response_code(404);
        }
        echo '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">'
            . '<meta name="viewport" content="width=device-width,initial-scale=1">'
            . '<title>Cursos FPRJ</title></head>'
            . '<body><div id="app"></div><script defer src="/assets/app.js"></script></body></html>';
        exit;
    }

    if ($method === 'GET' && preg_match('~^/api/courses/([a-z0-9-]+)(/program)?$~D', $path, $publicCourse)) {
        $db = database();
        if (isset($publicCourse[2])) {
            sendProgram($db, $publicCourse[1], true);
        }
        $course = courseDetail($db, $publicCourse[1], true);
        $accepting = $course && enrollmentOpen($course);
        respond($course ? ['course' => $course, 'accepting' => $accepting, 'csrf' => $_SESSION['csrf']]
            : ['error' => 'Curso não encontrado.'], $course ? 200 : 404);
    }
    if ($method === 'GET' && preg_match('~^/api/courses/([a-z0-9-]+)/enrollment/receipt$~D', $path, $receiptPath)) {
        $db = database();
        $paymentToken = $_SERVER['HTTP_X_PAYMENT_ACCESS_TOKEN'] ?? '';
        $receipt = $paymentToken !== '' ? enrollmentReceiptByAccessToken($db, $receiptPath[1], $paymentToken) : null;
        $sessionToken = null;
        if ($paymentToken === '') {
            $access = $_SESSION['enrollment_receipt'] ?? [];
            $receipt = ($access['slug'] ?? null) === $receiptPath[1] && ($access['expires'] ?? 0) > time()
                ? enrollmentReceipt($db, $receiptPath[1], (string) $access['id']) : null;
            $sessionToken = $receipt ? ($_SESSION['payment_access'][$receipt['id']] ?? null) : null;
        }
        respond($receipt ? ['receipt' => $receipt, 'csrf' => $_SESSION['csrf'], 'access_token' => $sessionToken] :
            ['error' => 'Comprovante indisponível. Abra o link seguro da inscrição.'], $receipt ? 200 : 404);
    }
    if ($method === 'GET' && preg_match('~^/api/courses/([a-z0-9-]+)/payment/proofs/([1-9][0-9]*)$~D', $path, $proofPath)) {
        $proof = paymentProofForAccessToken(database(), $proofPath[1], $_SERVER['HTTP_X_PAYMENT_ACCESS_TOKEN'] ?? '', (int) $proofPath[2]);
        $storageName = $proof['storage_name'] ?? '';
        if (!$proof || !preg_match('/^[a-f0-9]{32}\.(pdf|jpg|png)$/D', $storageName)) {
            respond(['error' => 'Comprovante não encontrado.'], 404);
        }
        $filePath = paymentProofStorageDirectory() . DIRECTORY_SEPARATOR . $storageName;
        if (!is_file($filePath)) {
            respond(['error' => 'Comprovante não encontrado.'], 404);
        }
        header('Content-Type: ' . $proof['mime_type']);
        header('Content-Disposition: inline; filename="comprovante.' . pathinfo($storageName, PATHINFO_EXTENSION) . '"');
        header('Content-Length: ' . filesize($filePath));
        header('Cache-Control: private, no-store');
        readfile($filePath);
        exit;
    }

    if ($method === 'GET' && $path === '/api/kyu/athletes') {
        $registration = $_SESSION['kyu_registration'] ?? '';
        if (!is_string($registration) || ($_SESSION['kyu_expires'] ?? 0) <= time()) {
            respond(['error' => 'Sua sessão expirou. Entre novamente.'], 401);
        }
        $db = database();
        $responsible = kyuResponsible($db, $registration);
        if (!$responsible) respond(['error' => 'O acesso de responsável não está mais ativo.'], 403);
        $year = courseNumber($_GET['year'] ?? null, 2000, 9999);
        $query = courseText($_GET, 'q', 160);
        if (!$year || !courseRows($db, 'SELECT group_code FROM annual_fee_rates WHERE exercise_year = ? LIMIT 1', [$year])) {
            respond(['error' => 'Exercício sem tabela de anuidades.'], 422);
        }
        respond(['athletes' => kyuAthleteLookup($db, $responsible, $year, $query)]);
    }

    if ($method === 'GET' && preg_match('~^/api/kyu/requests/([1-9][0-9]{0,17})/document$~D', $path, $documentPath)) {
        $db = database();
        $request = kyuAdminRequestDetail($db, (int) $documentPath[1]);
        if (!$request) respond(['error' => 'Documento não encontrado.'], 404);
        $owner = ($_SESSION['kyu_registration'] ?? '') === $request['responsible_registration']
            && ($_SESSION['kyu_expires'] ?? 0) > time();
        $adminAllowed = false;
        if (!empty($_SESSION['admin']) && ($_SESSION['expires'] ?? 0) > time()) {
            $admin = courseRows($db, 'SELECT id, role FROM admins WHERE id = ? AND active = TRUE', [$_SESSION['admin']])[0] ?? null;
            $adminAllowed = $admin && permitted($db, $admin, 'kyu_requests');
        }
        if (!$owner && !$adminAllowed) respond(['error' => 'Acesso negado ao documento.'], 403);
        header('Content-Type: text/html; charset=UTF-8');
        header('Content-Disposition: inline; filename="pedido-kyu-' . (int) $request['id'] . '.html"');
        echo renderKyuRequestDocument($request);
        exit;
    }

    if ($method === 'GET' && $path === '/api/kyu/session') {
        $registration = $_SESSION['kyu_registration'] ?? null;
        $athlete = null;
        if (is_string($registration) && ($_SESSION['kyu_expires'] ?? 0) > time()) {
            $db = database();
            $athlete = kyuResponsible($db, $registration);
            if (!$athlete) {
                unset($_SESSION['kyu_registration'], $_SESSION['kyu_expires']);
            }
        }
        $currentYear = (int) (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y');
        $requestedYear = filter_var($_GET['year'] ?? $currentYear, FILTER_VALIDATE_INT,
            ['options' => ['min_range' => 1000, 'max_range' => 9999]]);
        $year = $requestedYear === false ? $currentYear : $requestedYear;
        $draft = $athlete ? (courseRows($db, "SELECT id, issue_date, exercise_year, office_sequence, office_year, request_seals, request_annuality, homologated, homologation_date, status, submitted_at
            FROM kyu_requests WHERE responsible_registration = ? AND status = 'draft'
            ORDER BY updated_at DESC, id DESC LIMIT 1", [$athlete['registration']])[0] ?? null) : null;
        if ($athlete && !$draft && ($_GET['new_request'] ?? '') !== '1') {
            $draft = courseRows($db, "SELECT id, issue_date, exercise_year, office_sequence, office_year, request_seals, request_annuality, homologated, homologation_date, status, submitted_at
                FROM kyu_requests WHERE responsible_registration = ? AND status = 'submitted'
                ORDER BY submitted_at DESC, id DESC LIMIT 1", [$athlete['registration']])[0] ?? null;
        }
        if ($draft) {
            $draft['office_number'] = sprintf('%02d/%04d', (int) $draft['office_sequence'], (int) $draft['office_year']);
            $draft['roster'] = kyuRequestAthletes($db, (int) $draft['id']);
        }
        $feeYears = $athlete ? kyuFeeConfiguration($db)['years'] : [];
        respond(['csrf' => $_SESSION['csrf'], 'athlete' => $athlete,
            'today' => (new DateTimeImmutable('now', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d'),
            'suggested_office' => $athlete ? kyuOfficeSuggestion($db, (int) $athlete['institution_id'], $year) : null,
            'fee_years' => $feeYears, 'draft' => $draft]);
    }

    if ($method === 'POST' && !hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
        respond(['error' => 'Sessão expirada. Atualize a página.'], 403);
    }

    if ($method === 'POST' && $path === '/api/kyu/login') {
        $data = json_decode(file_get_contents('php://input', false, null, 0, 2048), true);
        $cpf = is_string($data['cpf'] ?? null) ? preg_replace('/\D/', '', $data['cpf']) : '';
        $birthDate = is_string($data['birth_date'] ?? null) ? $data['birth_date'] : '';
        $db = database();
        $ip = $_SERVER['REMOTE_ADDR'];
        $cpfKey = hash('sha256', $cpf);
        if (!loginAllowed($db, 'kyu-ip:' . $ip, 20) || !loginAllowed($db, 'kyu-user:' . $ip . ':' . $cpfKey, 8)) {
            respond(['error' => 'Muitas tentativas. Aguarde 15 minutos.'], 429);
        }
        if (!preg_match('/^[0-9]{11}$/D', $cpf) || !validAthleteBirthDate($birthDate)) {
            respond(['error' => 'CPF, data de nascimento ou permissão inválidos. Confira os dados e tente novamente.'], 401);
        }
        $athlete = courseRows($db, 'SELECT registration FROM athletes
            WHERE cpf = ? AND birth_date = ? AND is_institution_responsible = TRUE', [$cpf, $birthDate])[0] ?? null;
        if (!$athlete) {
            respond(['error' => 'CPF, data de nascimento ou permissão inválidos. Confira os dados e tente novamente.'], 401);
        }
        session_regenerate_id(true);
        $_SESSION = [
            'csrf' => bin2hex(random_bytes(32)),
            'kyu_registration' => $athlete['registration'],
            'kyu_expires' => time() + 12 * 3600,
        ];
        respond(['ok' => true]);
    }

    if (($method === 'POST' || $method === 'GET') && preg_match('~^/api/kyu/requests/([1-9][0-9]{0,17})/athletes$~D', $path, $rosterPath)) {
        $registration = $_SESSION['kyu_registration'] ?? '';
        if (!is_string($registration) || ($_SESSION['kyu_expires'] ?? 0) <= time()) {
            respond(['error' => 'Sua sessão expirou. Entre novamente.'], 401);
        }
        $db = database();
        $responsible = kyuResponsible($db, $registration);
        if (!$responsible) respond(['error' => 'O acesso de responsável não está mais ativo.'], 403);
        $requestId = (int) $rosterPath[1];
        if ($method === 'GET') {
            if (!courseRows($db, 'SELECT id FROM kyu_requests WHERE id = ? AND responsible_registration = ?', [$requestId, $registration])) {
                respond(['error' => 'Pedido não encontrado.'], 404);
            }
            respond(kyuRequestAthletes($db, $requestId));
        }
        $input = json_decode(file_get_contents('php://input', false, null, 0, 2048), true);
        if (!is_array($input)) throw new InvalidArgumentException('Dados do atleta inválidos.');
        respond(addKyuRequestAthlete($db, $responsible, $requestId, $input));
    }
    if ($method === 'POST' && preg_match('~^/api/kyu/requests/([1-9][0-9]{0,17})/athletes/([1-9][0-9]{0,17})/remove$~D', $path, $removeRosterPath)) {
        $registration = $_SESSION['kyu_registration'] ?? '';
        if (!is_string($registration) || ($_SESSION['kyu_expires'] ?? 0) <= time()) {
            respond(['error' => 'Sua sessão expirou. Entre novamente.'], 401);
        }
        $db = database();
        $responsible = kyuResponsible($db, $registration);
        if (!$responsible) respond(['error' => 'O acesso de responsável não está mais ativo.'], 403);
        respond(removeKyuRequestAthlete($db, $responsible, (int) $removeRosterPath[1], (int) $removeRosterPath[2]));
    }

    if ($method === 'POST' && preg_match('~^/api/kyu/requests(?:/([1-9][0-9]{0,17}))?$~D', $path, $kyuRequestPath)) {
        $registration = $_SESSION['kyu_registration'] ?? '';
        if (!is_string($registration) || ($_SESSION['kyu_expires'] ?? 0) <= time()) {
            respond(['error' => 'Sua sessão expirou. Entre novamente.'], 401);
        }
        $db = database();
        $athlete = kyuResponsible($db, $registration);
        if (!$athlete) {
            unset($_SESSION['kyu_registration'], $_SESSION['kyu_expires']);
            respond(['error' => 'O acesso de responsável não está mais ativo.'], 403);
        }
        $input = json_decode(file_get_contents('php://input', false, null, 0, 8192), true);
        if (!is_array($input)) {
            throw new InvalidArgumentException('Dados do pedido inválidos.');
        }
        $requestId = isset($kyuRequestPath[1]) ? (int) $kyuRequestPath[1] : null;
        respond(['request' => saveKyuRequest($db, $athlete, $input, $requestId)], $requestId === null ? 201 : 200);
    }
    if ($method === 'POST' && preg_match('~^/api/kyu/requests/([1-9][0-9]{0,17})/submit$~D', $path, $submitKyuPath)) {
        $registration = $_SESSION['kyu_registration'] ?? '';
        if (!is_string($registration) || ($_SESSION['kyu_expires'] ?? 0) <= time()) {
            respond(['error' => 'Sua sessão expirou. Entre novamente.'], 401);
        }
        $db = database();
        $responsible = kyuResponsible($db, $registration);
        if (!$responsible) respond(['error' => 'O acesso de responsável não está mais ativo.'], 403);
        respond(['request' => submitKyuRequest($db, $responsible, (int) $submitKyuPath[1])]);
    }

    if ($method === 'POST' && preg_match('~^/api/courses/([a-z0-9-]+)/payment/proof$~D', $path, $proofUpload)) {
        $result = submitPaymentProof(database(), $proofUpload[1], $_SERVER['HTTP_X_PAYMENT_ACCESS_TOKEN'] ?? '', $_FILES['proof'] ?? null);
        respond($result);
    }

    if ($method === 'POST' && preg_match('~^/api/courses/([a-z0-9-]+)/enrollment/cancel$~D', $path, $enrollmentCancel)) {
        respond(cancelEnrollmentParticipation(database(), $enrollmentCancel[1], $_SERVER['HTTP_X_PAYMENT_ACCESS_TOKEN'] ?? ''));
    }

    if ($method === 'POST' && preg_match('~^/api/courses/([a-z0-9-]+)/enrollment/recover-payment$~D', $path, $recover)) {
        $db = database();
        if (!loginAllowed($db, 'enrollment:' . $_SERVER['REMOTE_ADDR'], 25)) {
            respond(['error' => 'Muitas consultas. Aguarde 15 minutos.'], 429);
        }
        $input = json_decode(file_get_contents('php://input', false, null, 0, 2048), true);
        if (!is_array($input)) {
            throw new InvalidArgumentException('Dados inválidos.');
        }
        $registration = courseText($input, 'registration', 5);
        $cpf = courseText($input, 'cpf', 20);
        $accessToken = recoverEnrollmentPaymentAccess($db, $recover[1], $registration, $cpf);
        if (!$accessToken) {
            respond(['error' => 'Não localizamos uma inscrição paga com esses dados. Confira o Registro FPRJ e o CPF.'], 404);
        }
        respond(['access_token' => $accessToken]);
    }

    if ($method === 'POST' && preg_match('~^/api/courses/([a-z0-9-]+)/enrollment/(lookup|confirm)$~D', $path, $enroll)) {
        [, $slug, $action] = $enroll;
        $db = database();
        $input = json_decode(file_get_contents('php://input', false, null, 0, 2048), true);
        if (!is_array($input)) {
            throw new InvalidArgumentException('Dados da inscrição inválidos.');
        }
        if ($action === 'lookup') {
            if (!loginAllowed($db, 'enrollment:' . $_SERVER['REMOTE_ADDR'], 25)) {
                respond(['error' => 'Muitas consultas. Aguarde 15 minutos.'], 429);
            }
            $course = courseDetail($db, $slug, true);
            if (!$course) {
                throw new InvalidArgumentException('Curso não encontrado.');
            }
            $identifier = courseText($input, 'identifier', 40);
            $digits = preg_replace('/[. -]/', '', $identifier);
            $kind = $input['kind'] ?? match (true) {
                preg_match('/^[0-9]{5}$/D', $identifier) === 1 => 'registration',
                preg_match('/^[0-9]{11}$/D', $digits) === 1 => 'cpf',
                default => throw new InvalidArgumentException('Informe um Registro FPRJ de 5 dígitos ou um CPF de 11 dígitos.'),
            };
            if (!is_string($kind)) {
                throw new InvalidArgumentException('Dados da inscrição inválidos.');
            }
            $options = enrollmentOptions($db, $course, $kind, $identifier);
            $alreadyEnrolled = (bool) ($options['already_enrolled'] ?? false);
            if (!$alreadyEnrolled && !enrollmentOpen($course)) {
                throw new InvalidArgumentException('Este curso está com as inscrições indisponíveis.');
            }
            if ($alreadyEnrolled) {
                $paymentId = $options['payment_id'];
                unset($options['payment_id']);
                $accessToken = $paymentId ? issuePaymentAccessToken($db, $paymentId) : null;
                respond($options + ['access_token' => $accessToken]);
            }
            $token = bin2hex(random_bytes(32));
            $_SESSION['enrollment'] = [
                'slug' => $slug, 'registration' => $options['athlete']['registration'],
                'version' => enrollmentVersion($options), 'expires' => time() + 900, 'token' => $token,
            ];
            unset($options['athlete']['registration']);
            respond($options + ['token' => $token]);
        }
        $pending = $_SESSION['enrollment'] ?? [];
        if (($pending['slug'] ?? null) !== $slug || $pending['expires'] <= time()
            || !hash_equals($pending['token'] ?? '', courseText($input, 'token', 64))) {
            respond(['error' => 'A consulta expirou. Busque o cadastro novamente.'], 409);
        }
        $paymentMethod = isset($input['payment_method']) && is_string($input['payment_method'])
            ? $input['payment_method'] : null;
        $confirmation = confirmEnrollment($db, $slug, $pending['registration'], $pending['version'], $paymentMethod);
        $id = $confirmation['id'];
        $_SESSION['enrollment_receipt'] = ['slug' => $slug, 'id' => $id, 'expires' => time() + 3600];
        if ($confirmation['access_token']) {
            $_SESSION['payment_access'][$id] = $confirmation['access_token'];
        }
        respond($confirmation);
    }

    if ($method === 'POST' && $path === '/api/admin/logout') {
        $_SESSION = [];
        $cookie = session_get_cookie_params();
        unset($cookie['lifetime']);
        setcookie(session_name(), '', ['expires' => time() - 3600] + $cookie);
        session_destroy();
        respond(['ok' => true]);
    }

    if ($method === 'POST' && $path === '/api/admin/login') {
        $data = json_decode(file_get_contents('php://input', false, null, 0, 8192), true);
        $email = is_string($data['email'] ?? null) ? strtolower(trim($data['email'])) : '';
        $password = is_string($data['password'] ?? null) ? $data['password'] : '';
        $db = database();
        $ip = $_SERVER['REMOTE_ADDR'];
        if (!loginAllowed($db, "ip:$ip", 20) || !loginAllowed($db, "login:$ip:$email", 8)) {
            respond(['error' => 'Muitas tentativas. Aguarde 15 minutos.'], 429);
        }
        $lookup = $db->prepare('SELECT id, password_hash FROM admins WHERE email = ? AND active = TRUE');
        $lookup->execute([$email]);
        $admin = $lookup->fetch(PDO::FETCH_ASSOC);
        $hash = $admin['password_hash'] ?? '$2y$12$A6MyXTT5z7QaBFNrPjGeYuZ.r9VQpiX4KJllHLJB8TwYz9T.pImAi';
        if (strlen($password) > 72 || str_contains($password, "\0") || !password_verify($password, $hash) || !$admin) {
            respond(['error' => 'E-mail ou senha inválidos.'], 401);
        }

        session_regenerate_id(true);
        $_SESSION = [
            'admin' => $admin['id'],
            'expires' => time() + 12 * 3600,
            'csrf' => bin2hex(random_bytes(32)),
        ];
        respond(['ok' => true]);
    }

    $statusRoute = $method === 'GET' && $path === '/api/admin/session';
    $areaRoute = $method === 'GET' && preg_match('~^/api/admin/areas/(configuration|courses|athletes|institutions|finance|attendance|kyu_requests)$~D', $path, $matches);
    $kyuAdminListRoute = $method === 'GET' && $path === '/api/admin/kyu-requests';
    $kyuAdminCsvRoute = $method === 'GET' && preg_match('~^/api/admin/kyu-requests/([1-9][0-9]{0,17})/csv$~D', $path, $kyuAdminCsvPath);
    $institutionRoute = preg_match('~^/api/admin/institutions(?:/([1-9][0-9]{0,17}))?$~D', $path, $institutionPath);
    $kyuFeeConfigRoute = $method === 'GET' && $path === '/api/admin/kyu-fees';
    $kyuFeeSaveRoute = $method === 'POST' && $path === '/api/admin/kyu-fees';
    $kyuFeeCopyRoute = $method === 'POST' && $path === '/api/admin/kyu-fees/copy';
    $configurationRoute = preg_match('~^/api/admin/configuration/banking$~D', $path) === 1;
    $courseRoute = preg_match('~^/api/admin/courses(?:/([1-9][0-9]{0,17})(/program)?)?$~D', $path, $coursePath);
    $athleteRoute = preg_match('~^/api/admin/athletes(?:/(template|preview|import))?$~D', $path, $athletePath);
    $enrollmentAdminRoute = $method === 'GET' && $path === '/api/admin/enrollments';
    $enrollmentPaymentRoute = $method === 'POST' && preg_match('~^/api/admin/enrollments/([1-9][0-9]{0,17})/payment$~D', $path, $enrollmentPaymentPath);
    $enrollmentProofsRoute = $method === 'GET' && preg_match('~^/api/admin/enrollments/([1-9][0-9]{0,17})/proofs$~D', $path, $enrollmentProofsPath);
    $adminProofFileRoute = $method === 'GET' && preg_match('~^/api/admin/payment-proofs/([1-9][0-9]{0,17})$~D', $path, $adminProofPath);
    if (!$statusRoute && !$areaRoute && !$kyuAdminListRoute && !$kyuAdminCsvRoute && !$institutionRoute && !$kyuFeeConfigRoute && !$kyuFeeSaveRoute && !$kyuFeeCopyRoute
        && !$configurationRoute && !$courseRoute && !$athleteRoute && !$enrollmentAdminRoute
        && !$enrollmentPaymentRoute && !$enrollmentProofsRoute && !$adminProofFileRoute) {
        respond(['error' => 'Página não encontrada.'], 404);
    }

    $admin = null;
    $regions = [];
    $areas = [];
    if (!empty($_SESSION['admin']) && $_SESSION['expires'] > time()) {
        $db = database();
        $lookup = $db->prepare('SELECT id, email, role FROM admins WHERE id = ? AND active = TRUE');
        $lookup->execute([$_SESSION['admin']]);
        $admin = $lookup->fetch(PDO::FETCH_ASSOC) ?: null;

        if ($admin && in_array($admin['role'], ['finance', 'attendance'], true)) {
            $lookup = $db->prepare('SELECT r.id, r.name FROM regions r JOIN admin_regions ar ON ar.region_id = r.id WHERE ar.admin_id = ? ORDER BY r.name');
            $lookup->execute([$admin['id']]);
            $regions = $lookup->fetchAll(PDO::FETCH_ASSOC);
        }
        if ($admin) {
            foreach (['configuration', 'courses', 'athletes', 'institutions', 'finance', 'attendance', 'kyu_requests'] as $area) {
                if (permitted($db, $admin, $area, isset($regions[0]) ? (int) $regions[0]['id'] : null)) {
                    $areas[] = $area;
                }
            }
        }
    }

    if ($statusRoute) {
        respond(['admin' => $admin, 'areas' => $areas, 'regions' => $regions, 'csrf' => $_SESSION['csrf']]);
    }
    if (!$admin) {
        respond(['error' => 'Entre para continuar.'], 401);
    }
    if ($kyuAdminListRoute) {
        if (!permitted($db, $admin, 'kyu_requests')) respond(['error' => 'Somente administradores gerais podem consultar pedidos de Kyu.'], 403);
        respond(kyuAdminRequestList($db, $_GET));
    }
    if ($kyuAdminCsvRoute) {
        if (!permitted($db, $admin, 'kyu_requests')) respond(['error' => 'Somente administradores gerais podem exportar pedidos de Kyu.'], 403);
        $request = kyuAdminRequestDetail($db, (int) $kyuAdminCsvPath[1]);
        if (!$request) respond(['error' => 'Pedido não encontrado.'], 404);
        header('Content-Type: text/csv; charset=UTF-8');
        header('Content-Disposition: attachment; filename="pedido-kyu-' . sprintf('%02d-%04d', $request['office_sequence'], $request['office_year']) . '.csv"');
        echo kyuRequestCsv($request);
        exit;
    }
    if ($configurationRoute) {
        if (!permitted($db, $admin, 'configuration')) {
            respond(['error' => 'Somente o administrador geral pode configurar os dados bancários.'], 403);
        }
        if ($method === 'GET') {
            respond(['accounts' => bankingAccountsForAdmin($db)]);
        }
        if ($method === 'POST') {
            respond(saveBankingSettings($db, $_POST));
        }
        respond(['error' => 'Método inválido.'], 405);
    }
    if ($kyuFeeConfigRoute || $kyuFeeSaveRoute || $kyuFeeCopyRoute) {
        if (!permitted($db, $admin, 'configuration')) {
            respond(['error' => 'Somente o administrador geral pode configurar anuidades e taxas de Kyu.'], 403);
        }
        if ($kyuFeeConfigRoute) {
            $year = array_key_exists('year', $_GET) ? courseNumber($_GET['year'], 2000, 9999) : null;
            respond(kyuFeeConfiguration($db, $year));
        }
        $input = json_decode(file_get_contents('php://input', false, null, 0, 8192), true);
        if (!is_array($input)) {
            throw new InvalidArgumentException('Dados das tarifas inválidos.');
        }
        if ($kyuFeeCopyRoute) {
            respond(copyKyuFeeExercise($db, $input));
        }
        respond(saveKyuFeeConfiguration($db, $input));
    }
    if ($institutionRoute) {
        if (!permitted($db, $admin, 'institutions')) {
            respond(['error' => 'Seu perfil não pode consultar as entidades.'], 403);
        }
        if ($method === 'GET' && !isset($institutionPath[1])) {
            respond(['institutions' => institutionList($db),
                'regions' => courseRows($db, 'SELECT id, name FROM regions ORDER BY name')]);
        }
        if ($method === 'POST' && isset($institutionPath[1])) {
            $input = json_decode(file_get_contents('php://input', false, null, 0, 2048), true);
            if (!is_array($input)) {
                throw new InvalidArgumentException('Dados da entidade inválidos.');
            }
            respond(['institution' => updateInstitution($db, (int) $institutionPath[1], $input)]);
        }
        respond(['error' => 'Método inválido.'], 405);
    }
    if ($enrollmentAdminRoute) {
        if (!in_array('finance', $areas, true)) {
            respond(['error' => 'Seu perfil não pode consultar inscrições.'], 403);
        }
        respond(adminEnrollmentList($db, $admin, $_GET));
    }
    if ($enrollmentPaymentRoute) {
        if (!in_array('finance', $areas, true)) {
            respond(['error' => 'Seu perfil não pode alterar pagamentos.'], 403);
        }
        $data = json_decode(file_get_contents('php://input', false, null, 0, 8192), true);
        respond(['payment_status' => updateEnrollmentPaymentStatus($db, $admin, (int) $enrollmentPaymentPath[1],
            $data['payment_status'] ?? null, $data['previous_status'] ?? null)]);
    }
    if ($enrollmentProofsRoute) {
        if (!in_array('finance', $areas, true)) {
            respond(['error' => 'Seu perfil não pode consultar comprovantes.'], 403);
        }
        respond(['proofs' => adminEnrollmentProofs($db, $admin, (int) $enrollmentProofsPath[1])]);
    }
    if ($adminProofFileRoute) {
        if (!in_array('finance', $areas, true)) {
            respond(['error' => 'Seu perfil não pode consultar comprovantes.'], 403);
        }
        $proof = adminPaymentProofFile($db, $admin, (int) $adminProofPath[1]);
        if (!$proof) {
            respond(['error' => 'Comprovante não encontrado.'], 404);
        }
        $filePath = paymentProofStorageDirectory() . DIRECTORY_SEPARATOR . $proof['storage_name'];
        if (!is_file($filePath)) {
            respond(['error' => 'Comprovante não encontrado.'], 404);
        }
        header('Content-Type: ' . $proof['mime_type']);
        header('Content-Disposition: inline; filename="comprovante.' . pathinfo($proof['storage_name'], PATHINFO_EXTENSION) . '"');
        header('Content-Length: ' . filesize($filePath));
        header('Cache-Control: private, no-store');
        readfile($filePath);
        exit;
    }
    if ($athleteRoute) {
        if (!permitted($db, $admin, 'athletes')) {
            respond(['error' => 'Seu perfil não pode acessar o cadastro de atletas.'], 403);
        }
        $action = $athletePath[1] ?? '';
        if ($action === '' && array_key_exists('registration', $_GET)) {
            $registration = courseText($_GET, 'registration', 32);
            if ($method === 'GET') {
                $athlete = athleteDetail($db, $registration);
                respond($athlete ? ['athlete' => $athlete] : ['error' => 'Atleta não encontrado.'], $athlete ? 200 : 404);
            }
            if ($method === 'POST') {
                $input = json_decode(file_get_contents('php://input', false, null, 0, 8192), true);
                if (!is_array($input)) {
                    throw new InvalidArgumentException('Dados do atleta inválidos.');
                }
                respond(['athlete' => updateAthlete($db, $registration, $input)]);
            }
        }
        if ($method === 'GET' && $action === '') {
            respond(athleteList($db, $_GET));
        }
        if ($method === 'GET' && $action === 'template') {
            header('Content-Type: text/csv; charset=UTF-8');
            header('Content-Disposition: attachment; filename="modelo-atletas-fprj.csv"');
            echo "\xEF\xBB\xBF", implode(';', ATHLETE_CSV_COLUMNS), "\r\n";
            exit;
        }
        if ($method !== 'POST' || !in_array($action, ['preview', 'import'], true)) {
            respond(['error' => 'Método inválido.'], 405);
        }
        $file = $_FILES['athletes'] ?? null;
        $rows = athleteCsv($file);
        $hash = hash_file('sha256', $file['tmp_name']);
        if ($action === 'preview') {
            $plan = athleteImportPlan($db, $rows);
            $_SESSION['athlete_import'] = $plan['error_count'] === 0 ? $hash : null;
        } else {
            if (!hash_equals($_SESSION['athlete_import'] ?? '', $hash)) {
                respond(['error' => 'Gere uma prévia deste arquivo antes de importar.'], 409);
            }
            $plan = applyAthleteImport($db, $rows);
            unset($_SESSION['athlete_import']);
        }
        unset($plan['records']);
        respond($plan);
    }
    if ($courseRoute) {
        if (!permitted($db, $admin, 'courses')) {
            respond(['error' => 'Seu perfil não pode gerenciar cursos.'], 403);
        }
        $id = isset($coursePath[1]) ? (int) $coursePath[1] : null;
        if ($method === 'GET' && isset($coursePath[2])) {
            sendProgram($db, (string) $id, false);
        }
        if ($method === 'GET' && $id !== null) {
            $course = courseDetail($db, $id);
            respond($course ? ['course' => $course] : ['error' => 'Curso não encontrado.'], $course ? 200 : 404);
        }
        if ($method === 'GET') {
            respond([
                'courses' => courseRows($db, 'SELECT c.id, c.name, c.status, c.slug, c.starts_on, r.name AS region
                    FROM courses c LEFT JOIN regions r ON r.id = c.region_id ORDER BY c.updated_at DESC, c.id DESC'),
                'regions' => courseRows($db, 'SELECT id, name FROM regions ORDER BY name'),
                'banking_accounts' => courseRows($db, 'SELECT id, label FROM banking_settings ORDER BY id'),
                'graduations' => courseRows($db, 'SELECT id, name FROM graduations WHERE active = TRUE ORDER BY sort_order'),
            ]);
        }
        if ($method === 'POST' && !isset($coursePath[2])) {
            $input = json_decode($_POST['course'] ?? '', true);
            if (!is_array($input)) {
                respond(['error' => 'Dados do curso inválidos ou acima do limite de envio.'], 422);
            }
            respond(['course' => saveCourse($db, $id, $input, uploadedProgram($_FILES['program'] ?? null))], $id ? 200 : 201);
        }
        respond(['error' => 'Método inválido.'], 405);
    }
    $region = filter_input(INPUT_GET, 'region', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if (!permitted($db, $admin, $matches[1], $region ?: null)) {
        respond(['error' => 'Acesso negado para este perfil ou delegacia regional.'], 403);
    }
    respond(['area' => $matches[1]]);
} catch (CourseConflict $error) {
    respond(['error' => $error->getMessage()], 409);
} catch (InvalidArgumentException $error) {
    respond(['error' => $error->getMessage()], 422);
} catch (Throwable $error) {
    error_log((string) $error);
    respond(['error' => 'Serviço temporariamente indisponível.'], 500);
}
