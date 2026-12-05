<?php

declare(strict_types=1);

require __DIR__ . '/../src/auth.php';
require __DIR__ . '/../src/courses.php';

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
    if ($method === 'GET' && (in_array($path, ['/admin', '/admin/login'], true)
        || preg_match('~^/cursos/[a-z0-9-]+$~D', $path))) {
        if (str_starts_with($path, '/cursos/') && !courseRows(
            database(), "SELECT id FROM courses WHERE slug = ? AND status IN ('published', 'closed')", [substr($path, 8)]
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
        respond($course ? ['course' => $course] : ['error' => 'Curso não encontrado.'], $course ? 200 : 404);
    }
    if ($method === 'POST' && !hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
        respond(['error' => 'Sessão expirada. Atualize a página.'], 403);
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
    $areaRoute = $method === 'GET' && preg_match('~^/api/admin/areas/(configuration|courses|finance|attendance)$~D', $path, $matches);
    $courseRoute = preg_match('~^/api/admin/courses(?:/([1-9][0-9]{0,17})(/program)?)?$~D', $path, $coursePath);
    if (!$statusRoute && !$areaRoute && !$courseRoute) {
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
            foreach (['configuration', 'courses', 'finance', 'attendance'] as $area) {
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
                'graduations' => courseRows($db, 'SELECT id, name FROM graduations ORDER BY sort_order'),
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
        respond(['error' => 'Acesso negado para este perfil ou região.'], 403);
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
