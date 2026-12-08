<?php

declare(strict_types=1);

function kyuFeeConfiguration(PDO $db, ?int $year = null): array
{
    $years = array_map('intval', array_column(courseRows($db, 'SELECT exercise_year FROM annual_fee_rates
        UNION SELECT exercise_year FROM kyu_fee_rates ORDER BY exercise_year'), 'exercise_year'));
    if (!$years) {
        throw new RuntimeException('Nenhuma tabela de anuidades foi configurada.');
    }
    $year ??= in_array((int) date('Y'), $years, true) ? (int) date('Y') : max($years);
    if (!in_array($year, $years, true)) {
        throw new InvalidArgumentException('Exercício sem tabela cadastrada. Crie-o copiando o exercício anterior.');
    }
    return [
        'year' => $year,
        'years' => $years,
        'annual_fees' => courseRows($db, 'SELECT f.group_code, f.label, f.amount_cents, f.sort_order,
            GROUP_CONCAT(g.name ORDER BY g.sort_order SEPARATOR ", ") AS base_grades
            FROM annual_fee_rates f LEFT JOIN annual_fee_rate_grades fg
                ON fg.exercise_year = f.exercise_year AND fg.group_code = f.group_code
            LEFT JOIN graduations g ON g.id = fg.graduation_id
            WHERE f.exercise_year = ? GROUP BY f.exercise_year, f.group_code, f.label, f.amount_cents, f.sort_order
            ORDER BY f.sort_order', [$year]),
        'kyu_fees' => courseRows($db, 'SELECT fee_code, label, amount_cents, sort_order
            FROM kyu_fee_rates WHERE exercise_year = ? ORDER BY sort_order', [$year]),
    ];
}

function saveKyuFeeConfiguration(PDO $db, array $input): array
{
    $year = courseNumber($input['year'] ?? null, 2000, 9999);
    $annualFees = $input['annual_fees'] ?? null;
    $kyuFees = $input['kyu_fees'] ?? null;
    if (!$year || !is_array($annualFees) || !array_is_list($annualFees) || !is_array($kyuFees)) {
        throw new InvalidArgumentException('Dados da tabela anual inválidos.');
    }

    $existingGroups = array_column(courseRows($db, 'SELECT group_code FROM annual_fee_rates WHERE exercise_year = ?', [$year]), 'group_code');
    if (!$existingGroups || count($annualFees) !== count($existingGroups)) {
        throw new InvalidArgumentException('A tabela de anuidades está incompleta.');
    }
    $amounts = [];
    foreach ($annualFees as $row) {
        if (!is_array($row)) {
            throw new InvalidArgumentException('Faixa de anuidade inválida.');
        }
        $groupCode = courseText($row, 'group_code', 40);
        $amount = courseNumber($row['amount_cents'] ?? null, 0, 100000000);
        if (!in_array($groupCode, $existingGroups, true) || $amount === null || isset($amounts[$groupCode])) {
            throw new InvalidArgumentException('Confira os valores de todas as faixas.');
        }
        $amounts[$groupCode] = $amount;
    }
    if (count($amounts) !== count($existingGroups)) {
        throw new InvalidArgumentException('Informe o valor de todas as faixas.');
    }

    $kyuCodes = array_column(courseRows($db, 'SELECT fee_code FROM kyu_fee_rates WHERE exercise_year = ?', [$year]), 'fee_code');
    if (!$kyuCodes || count($kyuFees) !== count($kyuCodes)) {
        throw new InvalidArgumentException('A tabela de taxas de Kyu está incompleta.');
    }
    $kyuAmounts = [];
    foreach ($kyuFees as $code => $value) {
        if (!in_array($code, $kyuCodes, true) || array_key_exists($code, $kyuAmounts)) {
            throw new InvalidArgumentException('Tipo de taxa de Kyu inválido.');
        }
        if ($value === null || $value === '') {
            $kyuAmounts[$code] = null;
        } else {
            $amount = courseNumber($value, 0, 100000000);
            if ($amount === null) {
                throw new InvalidArgumentException('Informe valores de Kyu em centavos inteiros.');
            }
            $kyuAmounts[$code] = $amount;
        }
    }
    if (count($kyuAmounts) !== count($kyuCodes) || ($kyuAmounts['kyu_change'] ?? null) === null) {
        throw new InvalidArgumentException('Informe o valor do registro de mudança de Kyu.');
    }

    $db->beginTransaction();
    try {
        $lock = courseRows($db, 'SELECT group_code FROM annual_fee_rates WHERE exercise_year = ? FOR UPDATE', [$year]);
        if (count($lock) !== count($existingGroups)) {
            throw new CourseConflict('A tabela mudou durante a edição. Atualize a página.');
        }
        $updateAnnual = $db->prepare('UPDATE annual_fee_rates SET amount_cents = ? WHERE exercise_year = ? AND group_code = ?');
        foreach ($amounts as $groupCode => $amount) {
            $updateAnnual->execute([$amount, $year, $groupCode]);
        }
        $updateKyu = $db->prepare('UPDATE kyu_fee_rates SET amount_cents = ? WHERE exercise_year = ? AND fee_code = ?');
        foreach ($kyuAmounts as $code => $amount) {
            $updateKyu->execute([$amount, $year, $code]);
        }
        $db->commit();
        return kyuFeeConfiguration($db, $year);
    } catch (Throwable $error) {
        $db->rollBack();
        throw $error;
    }
}

function copyKyuFeeExercise(PDO $db, array $input): array
{
    $fromYear = courseNumber($input['from_year'] ?? null, 2000, 9998);
    $toYear = courseNumber($input['to_year'] ?? null, 2001, 9999);
    if (!$fromYear || !$toYear || $toYear !== $fromYear + 1) {
        throw new InvalidArgumentException('O novo exercício deve ser o ano seguinte à tabela selecionada.');
    }
    if (!courseRows($db, 'SELECT group_code FROM annual_fee_rates WHERE exercise_year = ?', [$fromYear])) {
        throw new InvalidArgumentException('O exercício de origem não possui uma tabela cadastrada.');
    }

    $db->beginTransaction();
    try {
        if (courseRows($db, 'SELECT group_code FROM annual_fee_rates WHERE exercise_year = ? FOR UPDATE', [$toYear])) {
            throw new CourseConflict('Já existe uma tabela para esse exercício. Selecione-a para editar.');
        }
        courseChange($db, 'INSERT INTO annual_fee_rates (exercise_year, group_code, label, amount_cents, sort_order)
            SELECT ?, group_code, label, amount_cents, sort_order FROM annual_fee_rates WHERE exercise_year = ?', [$toYear, $fromYear]);
        courseChange($db, 'INSERT INTO annual_fee_rate_grades (exercise_year, group_code, graduation_id)
            SELECT ?, group_code, graduation_id FROM annual_fee_rate_grades WHERE exercise_year = ?', [$toYear, $fromYear]);
        courseChange($db, 'INSERT INTO kyu_fee_rates (exercise_year, fee_code, label, amount_cents, sort_order)
            SELECT ?, fee_code, label, amount_cents, sort_order FROM kyu_fee_rates WHERE exercise_year = ?', [$toYear, $fromYear]);
        $db->commit();
        return kyuFeeConfiguration($db, $toYear);
    } catch (Throwable $error) {
        $db->rollBack();
        if ($error instanceof PDOException && ($error->errorInfo[1] ?? null) === 1062) {
            throw new CourseConflict('Já existe uma tabela para esse exercício. Selecione-a para editar.');
        }
        throw $error;
    }
}
