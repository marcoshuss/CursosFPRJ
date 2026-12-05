<?php

declare(strict_types=1);

require __DIR__ . '/../src/auth.php';

try {
    $db = database();
    if (($argv[1] ?? '') === 'migrate') {
        $db->exec('CREATE TABLE IF NOT EXISTS schema_migrations (
            name VARCHAR(100) PRIMARY KEY
        ) ENGINE=InnoDB');
        $lookup = $db->prepare('SELECT 1 FROM schema_migrations WHERE name = ?');
        $record = $db->prepare('INSERT INTO schema_migrations (name) VALUES (?)');
        foreach (glob(__DIR__ . '/../migrations/*.sql') as $file) {
            $name = basename($file);
            $lookup->execute([$name]);
            if (!$lookup->fetchColumn()) {
                $db->exec(file_get_contents($file));
                $record->execute([$name]);
                echo "Migração $name aplicada.\n";
            }
        }
        exit;
    }
    if (($argv[1] ?? '') === 'add-region') {
        $name = trim($argv[2] ?? '');
        if ($name === '' || strlen($name) > 120) {
            throw new RuntimeException('Informe o nome da região entre aspas.');
        }
        $query = $db->prepare('INSERT INTO regions (name) VALUES (?)');
        $query->execute([$name]);
        echo "Região cadastrada.\n";
        exit;
    }
    if (($argv[1] ?? '') !== 'create-first') {
        throw new RuntimeException('Use migrate, create-first ou add-region.');
    }

    fwrite(STDERR, 'E-mail: ');
    $email = strtolower(trim((string) fgets(STDIN)));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 254) {
        throw new RuntimeException('E-mail inválido.');
    }

    if (stream_isatty(STDIN)) {
        $terminal = trim((string) shell_exec('stty -g'));
        if ($terminal === '' || system('stty -echo', $status) === false || $status !== 0) {
            throw new RuntimeException('Não foi possível ocultar a entrada da senha.');
        }
        register_shutdown_function(static fn() => system('stty ' . escapeshellarg($terminal)));
    }
    fwrite(STDERR, 'Senha (mínimo de 12 caracteres): ');
    $password = rtrim((string) fgets(STDIN), "\r\n");
    fwrite(STDERR, "\n");
    if (strlen($password) < 12 || strlen($password) > 72 || str_contains($password, "\0")) {
        throw new RuntimeException('Use uma senha de 12 a 72 bytes, sem caracteres nulos.');
    }

    if (!(int) $db->query("SELECT GET_LOCK('cursos_fprj_first_admin', 5)")->fetchColumn()) {
        throw new RuntimeException('Outra configuração inicial está em andamento.');
    }

    try {
        if ($db->query('SELECT id FROM admins LIMIT 1')->fetchColumn()) {
            throw new RuntimeException('O primeiro administrador já existe.');
        }
        $statement = $db->prepare("INSERT INTO admins (email, password_hash, role) VALUES (?, ?, 'administrator')");
        $statement->execute([$email, password_hash($password, PASSWORD_DEFAULT)]);
    } finally {
        $db->query("SELECT RELEASE_LOCK('cursos_fprj_first_admin')");
    }
    echo "Administrador geral criado.\n";
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . "\n");
    exit(1);
}
