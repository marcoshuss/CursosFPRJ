<?php

declare(strict_types=1);

function validCpf(string $value): bool
{
    $digits = preg_replace('/\D/', '', $value);
    if (!preg_match('/^\d{11}$/D', $digits) || preg_match('/^(\d)\1{10}$/D', $digits)) {
        return false;
    }
    for ($position = 9; $position < 11; ++$position) {
        $sum = 0;
        for ($index = 0; $index < $position; ++$index) {
            $sum += (int) $digits[$index] * (($position + 1) - $index);
        }
        $digit = ($sum * 10) % 11;
        $digit = $digit === 10 ? 0 : $digit;
        if ((int) $digits[$position] !== $digit) {
            return false;
        }
    }
    return true;
}

function validCnpj(string $value): bool
{
    $digits = preg_replace('/\D/', '', $value);
    if (!preg_match('/^\d{14}$/D', $digits) || preg_match('/^(\d)\1{13}$/D', $digits)) {
        return false;
    }
    foreach ([12, 13] as $position) {
        $weights = $position === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
        $sum = 0;
        foreach ($weights as $index => $weight) {
            $sum += (int) $digits[$index] * $weight;
        }
        $remainder = $sum % 11;
        $digit = $remainder < 2 ? 0 : 11 - $remainder;
        if ((int) $digits[$position] !== $digit) {
            return false;
        }
    }
    return true;
}

function pixKeyIsValid(string $type, string $value): bool
{
    if (strlen($value) > 77) {
        return false;
    }
    return match ($type) {
        'cpf' => validCpf($value),
        'cnpj' => validCnpj($value),
        'email' => filter_var($value, FILTER_VALIDATE_EMAIL) !== false,
        'phone' => preg_match('/^(?:\+?55)?\s*\(?\d{2}\)?\s*9?\d{4}[- ]?\d{4}$/D', $value) === 1,
        'random' => preg_match('/^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/iD', $value) === 1,
        default => false,
    };
}

function pixMerchantField(string $value, int $limit): string
{
    $ascii = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $value);
    $ascii = strtoupper($ascii === false ? '' : $ascii);
    $ascii = preg_replace('/[^A-Z0-9 ]/', ' ', $ascii);
    $ascii = preg_replace('/\s+/', ' ', trim($ascii));
    return substr($ascii, 0, $limit);
}

function normalizedPixKey(string $type, string $value): string
{
    return match ($type) {
        'cpf', 'cnpj' => preg_replace('/\D/', '', $value),
        'email' => strtolower($value),
        'phone' => (function () use ($value): string {
            $digits = preg_replace('/\D/', '', $value);
            return '+' . (str_starts_with($digits, '55') ? $digits : '55' . $digits);
        })(),
        'random' => strtolower($value),
        default => throw new InvalidArgumentException('Tipo de chave PIX inválido.'),
    };
}

function brCodeTlv(string $id, string $value): string
{
    $length = strlen($value);
    if (strlen($id) !== 2 || $length < 1 || $length > 99) {
        throw new InvalidArgumentException('Os dados informados não cabem no padrão BR Code do PIX.');
    }
    return $id . str_pad((string) $length, 2, '0', STR_PAD_LEFT) . $value;
}

function brCodeCrc16(string $value): string
{
    $crc = 0xFFFF;
    for ($index = 0, $length = strlen($value); $index < $length; ++$index) {
        $crc ^= ord($value[$index]) << 8;
        for ($bit = 0; $bit < 8; ++$bit) {
            $crc = ($crc & 0x8000) !== 0 ? (($crc << 1) ^ 0x1021) & 0xFFFF : ($crc << 1) & 0xFFFF;
        }
    }
    return strtoupper(str_pad(dechex($crc), 4, '0', STR_PAD_LEFT));
}

function pixBrCode(array $settings, int $amountCents, string $txid): string
{
    if ($amountCents <= 0 || !preg_match('/^[A-Z0-9]{1,25}$/D', $txid)) {
        throw new InvalidArgumentException('Não foi possível gerar o código PIX desta cobrança.');
    }
    $key = normalizedPixKey((string) $settings['pix_key_type'], (string) $settings['pix_key']);
    if ($key === '' || strlen($key) > 77) {
        throw new InvalidArgumentException('A chave PIX excede o limite do padrão BR Code.');
    }
    $merchant = pixMerchantField((string) $settings['beneficiary_name'], 25);
    $city = pixMerchantField((string) $settings['pix_city'], 15);
    if ($merchant === '' || $city === '') {
        throw new InvalidArgumentException('Informe o nome do beneficiário e a cidade para gerar o código PIX.');
    }
    $amount = intdiv($amountCents, 100) . '.' . str_pad((string) ($amountCents % 100), 2, '0', STR_PAD_LEFT);
    $account = brCodeTlv('00', 'br.gov.bcb.pix') . brCodeTlv('01', $key);
    $additionalData = brCodeTlv('05', $txid);
    $payload = brCodeTlv('00', '01')
        . brCodeTlv('01', '12')
        . brCodeTlv('26', $account)
        . brCodeTlv('52', '0000')
        . brCodeTlv('53', '986')
        . brCodeTlv('54', $amount)
        . brCodeTlv('58', 'BR')
        . brCodeTlv('59', $merchant)
        . brCodeTlv('60', $city)
        . brCodeTlv('62', $additionalData)
        . '6304';
    return $payload . brCodeCrc16($payload);
}

function bankingSettings(PDO $db, int $id): array
{
    return courseRows($db, 'SELECT * FROM banking_settings WHERE id = ?', [$id])[0] ?? [];
}

function bankingMethods(array $settings): array
{
    $document = $settings['beneficiary_document'] ?? '';
    $identityReady = ($settings['beneficiary_name'] ?? '') !== ''
        && (validCpf((string) $document) || validCnpj((string) $document));
    $methods = [];
    if ($identityReady && pixKeyIsValid((string) ($settings['pix_key_type'] ?? ''), (string) ($settings['pix_key'] ?? ''))
        && pixMerchantField((string) $settings['beneficiary_name'], 25) !== ''
        && pixMerchantField((string) ($settings['pix_city'] ?? ''), 15) !== '') {
        $methods[] = 'pix';
    }
    if ($identityReady && ($settings['bank_name'] ?? '') !== '' && ($settings['branch'] ?? '') !== ''
        && ($settings['account_number'] ?? '') !== '' && in_array($settings['account_type'] ?? '', ['checking', 'savings', 'payment'], true)) {
        $methods[] = 'transfer';
    }
    return $methods;
}

function bankingSnapshot(array $settings): array
{
    $snapshot = [
        'beneficiary_name' => $settings['beneficiary_name'],
        'beneficiary_document' => $settings['beneficiary_document'],
        'bank_name' => $settings['bank_name'],
        'bank_code' => $settings['bank_code'],
        'branch' => $settings['branch'],
        'account_number' => $settings['account_number'],
        'account_type' => $settings['account_type'],
        'pix_key_type' => $settings['pix_key_type'],
        'pix_key' => $settings['pix_key'],
        'pix_city' => $settings['pix_city'] ?? '',
    ];
    return $snapshot;
}

function bankingAccountsForAdmin(PDO $db): array
{
    return courseRows($db, 'SELECT id, label, beneficiary_name, beneficiary_document, bank_name, bank_code,
        branch, account_number, account_type, pix_key_type, pix_key, pix_city, updated_at
        FROM banking_settings ORDER BY id');
}

function saveBankingSettings(PDO $db, array $input): array
{
    $id = courseNumber($input['id'] ?? null);
    $label = courseText($input, 'label', 120);
    if ($label === '') {
        throw new InvalidArgumentException('Informe um nome para identificar a conta.');
    }
    $fields = [
        'label' => $label,
        'beneficiary_name' => courseText($input, 'beneficiary_name', 160),
        'beneficiary_document' => preg_replace('/\D/', '', courseText($input, 'beneficiary_document', 24)),
        'bank_name' => courseText($input, 'bank_name', 160),
        'bank_code' => courseText($input, 'bank_code', 20),
        'branch' => courseText($input, 'branch', 40),
        'account_number' => courseText($input, 'account_number', 40),
        'account_type' => courseText($input, 'account_type', 32),
        'pix_key_type' => courseText($input, 'pix_key_type', 16),
        'pix_key' => courseText($input, 'pix_key', 254),
        'pix_city' => courseText($input, 'pix_city', 80),
    ];
    if ($fields['beneficiary_document'] !== ''
        && !validCpf($fields['beneficiary_document']) && !validCnpj($fields['beneficiary_document'])) {
        throw new InvalidArgumentException('Informe um CPF ou CNPJ válido do beneficiário.');
    }
    if (!in_array($fields['account_type'], ['', 'checking', 'savings', 'payment'], true)) {
        throw new InvalidArgumentException('Selecione um tipo de conta válido.');
    }
    if (($fields['pix_key'] === '') !== ($fields['pix_key_type'] === '')) {
        throw new InvalidArgumentException('Informe o tipo e o valor da chave PIX.');
    }
    if ($fields['pix_key'] !== '' && !pixKeyIsValid($fields['pix_key_type'], $fields['pix_key'])) {
        throw new InvalidArgumentException('A chave PIX não corresponde ao tipo selecionado ou é inválida.');
    }
    if ($fields['pix_key'] !== '' && $fields['pix_city'] === '') {
        throw new InvalidArgumentException('Informe a cidade do beneficiário para gerar o PIX com valor e referência.');
    }

    $assignments = implode(', ', array_map(static fn ($key) => "$key = ?", array_keys($fields)));
    if ($id === null) {
        courseChange($db, "INSERT INTO banking_settings SET $assignments", array_values($fields));
        $id = (int) $db->lastInsertId();
    } else {
        if (!bankingSettings($db, $id)) {
            throw new InvalidArgumentException('Conta bancária não encontrada.');
        }
        courseChange($db, "UPDATE banking_settings SET $assignments WHERE id = ?", [...array_values($fields), $id]);
    }
    return ['id' => $id, 'accounts' => bankingAccountsForAdmin($db)];
}

function issuePaymentAccessToken(PDO $db, int $paymentId): string
{
    $token = bin2hex(random_bytes(32));
    $query = $db->prepare('UPDATE enrollment_payment_details SET access_token_hash = ?,
        access_token_expires_at = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 365 DAY) WHERE id = ?');
    $query->execute([hash('sha256', $token), $paymentId]);
    return $token;
}

function paymentIdForAccessToken(PDO $db, string $slug, string $token, bool $lock = false): ?int
{
    if (!preg_match('/^[a-f0-9]{64}$/D', $token)) {
        return null;
    }
    $sql = 'SELECT p.id FROM enrollment_payment_details p
        JOIN enrollments e ON e.id = p.enrollment_id JOIN courses c ON c.id = e.course_id
        WHERE c.slug = ? AND p.access_token_hash = ? AND p.access_token_expires_at > CURRENT_TIMESTAMP';
    if ($lock) {
        $sql .= ' FOR UPDATE';
    }
    $rows = courseRows($db, $sql, [$slug, hash('sha256', $token)]);
    return isset($rows[0]) ? (int) $rows[0]['id'] : null;
}

function cancelEnrollmentParticipation(PDO $db, string $slug, string $accessToken): array
{
    $db->beginTransaction();
    try {
        $paymentId = paymentIdForAccessToken($db, $slug, $accessToken, true);
        if (!$paymentId) {
            throw new InvalidArgumentException('O link da inscrição expirou ou não é válido.');
        }
        $payment = courseRows($db, 'SELECT id, enrollment_id, payment_status FROM enrollment_payment_details WHERE id = ? FOR UPDATE', [$paymentId])[0] ?? null;
        if (!$payment) {
            throw new InvalidArgumentException('Cobrança não encontrada.');
        }
        $enrollment = courseRows($db, 'SELECT participation_status FROM enrollments WHERE id = ? FOR UPDATE', [$payment['enrollment_id']])[0] ?? null;
        if (($enrollment['participation_status'] ?? '') === 'cancelled') {
            $db->commit();
            return ['participation_status' => 'cancelled', 'payment_status' => 'cancelled'];
        }
        if ($payment['payment_status'] === 'confirmed') {
            throw new CourseConflict('O pagamento já foi confirmado. Para cancelar a participação, entre em contato com a organização do curso.');
        }
        courseChange($db, 'UPDATE enrollments SET participation_status = \'cancelled\', cancelled_at = CURRENT_TIMESTAMP WHERE id = ?', [$payment['enrollment_id']]);
        courseChange($db, 'UPDATE enrollment_payment_details SET payment_status = \'cancelled\' WHERE id = ?', [$paymentId]);
        $db->commit();
        return ['participation_status' => 'cancelled', 'payment_status' => 'cancelled'];
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        throw $error;
    }
}

function paymentProofHistory(PDO $db, int $paymentId): array
{
    return courseRows($db, 'SELECT id, original_name, mime_type, size_bytes, status, submitted_at, review_note
        FROM payment_proofs WHERE payment_id = ? ORDER BY submitted_at DESC, id DESC', [$paymentId]);
}

function paymentProofStorageDirectory(): string
{
    $directory = getenv('PAYMENT_PROOF_DIR') ?: dirname(__DIR__) . '/var/private-payments';
    if (!is_dir($directory) && !mkdir($directory, 0700, true) && !is_dir($directory)) {
        throw new RuntimeException('O armazenamento protegido de comprovantes está indisponível.');
    }
    if (!is_writable($directory)) {
        throw new RuntimeException('O armazenamento protegido de comprovantes não permite gravação.');
    }
    return rtrim($directory, DIRECTORY_SEPARATOR);
}

function validatePaymentProofUpload(?array $upload): array
{
    if (!$upload || ($upload['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || empty($upload['tmp_name'])) {
        throw new InvalidArgumentException('Selecione um comprovante para enviar.');
    }
    $size = (int) ($upload['size'] ?? 0);
    if ($size < 1 || $size > 10 * 1024 * 1024) {
        throw new InvalidArgumentException('O comprovante deve ter até 10 MB.');
    }
    $extension = strtolower(pathinfo((string) ($upload['name'] ?? ''), PATHINFO_EXTENSION));
    $types = ['pdf' => 'application/pdf', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png'];
    if (!isset($types[$extension])) {
        throw new InvalidArgumentException('Envie o comprovante em PDF, JPG ou PNG.');
    }
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = $finfo->file($upload['tmp_name']);
    if ($mime !== $types[$extension]) {
        throw new InvalidArgumentException('A extensão do arquivo não corresponde ao seu conteúdo.');
    }
    if ($mime === 'application/pdf') {
        $handle = fopen($upload['tmp_name'], 'rb');
        $signature = $handle ? fread($handle, 5) : false;
        if ($handle) {
            fseek($handle, max(0, $size - 2048));
            $tail = stream_get_contents($handle);
            fclose($handle);
        } else {
            $tail = false;
        }
        if ($signature !== '%PDF-' || !is_string($tail) || !str_contains($tail, '%%EOF')) {
            throw new InvalidArgumentException('O arquivo não contém um PDF válido.');
        }
    } else {
        $image = getimagesize($upload['tmp_name']);
        if (!$image || ($image['mime'] ?? '') !== $mime) {
            throw new InvalidArgumentException('O arquivo não contém uma imagem JPG ou PNG válida.');
        }
    }
    $originalName = basename(str_replace('\\', '/', (string) ($upload['name'] ?? 'comprovante')));
    if (!preg_match('//u', $originalName)) {
        $originalName = 'comprovante.' . $extension;
    }
    $originalName = preg_replace('/[^\pL\pN._ -]+/u', '_', $originalName);
    $originalName = substr(trim($originalName), 0, 240);
    return [
        'tmp_name' => $upload['tmp_name'],
        'size' => $size,
        'mime' => $mime,
        'extension' => $extension === 'jpeg' ? 'jpg' : $extension,
        'sha256' => hash_file('sha256', $upload['tmp_name']),
        'original_name' => $originalName ?: 'comprovante.' . $extension,
    ];
}

function submitPaymentProof(PDO $db, string $slug, string $accessToken, ?array $upload): array
{
    $file = validatePaymentProofUpload($upload);
    $directory = paymentProofStorageDirectory();
    $storageName = bin2hex(random_bytes(16)) . '.' . $file['extension'];
    $target = $directory . DIRECTORY_SEPARATOR . $storageName;
    $stored = false;
    $db->beginTransaction();
    try {
        $paymentId = paymentIdForAccessToken($db, $slug, $accessToken, true);
        if (!$paymentId) {
            throw new InvalidArgumentException('O link de pagamento expirou ou não é válido.');
        }
        $payment = courseRows($db, 'SELECT payment_status FROM enrollment_payment_details WHERE id = ? FOR UPDATE', [$paymentId])[0] ?? null;
        if (!$payment || !in_array($payment['payment_status'], ['awaiting_payment', 'rejected'], true)) {
            throw new CourseConflict('Este comprovante não pode ser enviado no estado atual do pagamento.');
        }
        if (!move_uploaded_file($file['tmp_name'], $target)) {
            throw new RuntimeException('Não foi possível salvar o comprovante com segurança.');
        }
        $stored = true;
        chmod($target, 0600);
        $insert = $db->prepare('INSERT INTO payment_proofs
            (payment_id, original_name, storage_name, mime_type, size_bytes, sha256, status, submitted_by)
            VALUES (?, ?, ?, ?, ?, ?, \'under_review\', \'participant\')');
        $insert->execute([$paymentId, $file['original_name'], $storageName, $file['mime'], $file['size'], $file['sha256']]);
        courseChange($db, 'UPDATE enrollment_payment_details SET payment_status = \'under_review\' WHERE id = ?', [$paymentId]);
        $proofId = (int) $db->lastInsertId();
        $db->commit();
        return ['payment_status' => 'under_review', 'proofs' => paymentProofHistory($db, $paymentId), 'proof_id' => $proofId];
    } catch (Throwable $error) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        if ($stored && is_file($target)) {
            unlink($target);
        }
        throw $error;
    }
}

function paymentProofForAccessToken(PDO $db, string $slug, string $accessToken, int $proofId): ?array
{
    if (!preg_match('/^[a-f0-9]{64}$/D', $accessToken)) {
        return null;
    }
    return courseRows($db, 'SELECT f.storage_name, f.original_name, f.mime_type, f.size_bytes
        FROM payment_proofs f JOIN enrollment_payment_details p ON p.id = f.payment_id
        JOIN enrollments e ON e.id = p.enrollment_id JOIN courses c ON c.id = e.course_id
        WHERE c.slug = ? AND f.id = ? AND p.access_token_hash = ? AND p.access_token_expires_at > CURRENT_TIMESTAMP',
        [$slug, $proofId, hash('sha256', $accessToken)])[0] ?? null;
}

function updateEnrollmentPaymentStatus(PDO $db, array $admin, int $enrollmentId, mixed $status, mixed $previousStatus): string
{
    $proofStatus = match ($status) {
        'confirmed' => 'accepted',
        'rejected' => 'rejected',
        'awaiting_payment' => 'superseded',
        default => throw new InvalidArgumentException('Selecione uma situação de pagamento válida.'),
    };

    $db->beginTransaction();
    try {
        $payment = courseRows($db, 'SELECT p.id, p.payment_status, e.participation_status, c.region_id
            FROM enrollments e JOIN enrollment_payment_details p ON p.enrollment_id = e.id
            JOIN courses c ON c.id = e.course_id WHERE e.id = ? FOR UPDATE', [$enrollmentId])[0] ?? null;
        if (!$payment || !permitted($db, $admin, 'finance', isset($payment['region_id']) ? (int) $payment['region_id'] : null)) {
            throw new InvalidArgumentException('Cobrança não encontrada ou sem permissão.');
        }
        if ($payment['participation_status'] === 'cancelled' || in_array($payment['payment_status'], ['cancelled', 'exempt'], true)) {
            throw new CourseConflict('Esta cobrança não pode ser alterada.');
        }
        if ($payment['payment_status'] !== $previousStatus) {
            throw new CourseConflict('O pagamento mudou. Consulte a lista atualizada.');
        }

        if ($payment['payment_status'] !== $status) {
            courseChange($db, 'UPDATE enrollment_payment_details SET payment_status = ? WHERE id = ?', [$status, $payment['id']]);
            courseChange($db, "UPDATE payment_proofs SET status = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP,
                review_note = '' WHERE payment_id = ? AND status <> 'superseded'
                ORDER BY submitted_at DESC, id DESC LIMIT 1", [$proofStatus, $admin['id'], $payment['id']]);
        }
        $db->commit();
        return $status;
    } catch (Throwable $error) {
        $db->rollBack();
        throw $error;
    }
}

function createEnrollmentPayment(PDO $db, int $enrollmentId, int $amountCents, string $method, int $bankingId): ?string
{
    if ($amountCents <= 0) {
        return null;
    }
    $settings = bankingSettings($db, $bankingId);
    if (!in_array($method, bankingMethods($settings), true)) {
        throw new InvalidArgumentException('A forma de pagamento selecionada não está configurada. Atualize os dados e tente novamente.');
    }
    $reference = 'FPRJ' . date('ymd') . strtoupper(bin2hex(random_bytes(5)));
    $snapshot = bankingSnapshot($settings);
    $snapshot['pix_copy_paste'] = in_array('pix', bankingMethods($settings), true)
        ? pixBrCode($settings, $amountCents, $reference) : null;
    $query = $db->prepare('INSERT INTO enrollment_payment_details
        (enrollment_id, charge_reference, method, amount_cents, bank_snapshot) VALUES (?, ?, ?, ?, ?)');
    $query->execute([$enrollmentId, $reference, $method, $amountCents,
        json_encode($snapshot, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)]);
    return issuePaymentAccessToken($db, (int) $db->lastInsertId());
}
