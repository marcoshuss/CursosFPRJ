UPDATE kyu_fee_rates
SET label = 'Registro de mudança de Kyu / promoção de faixa'
WHERE fee_code = 'kyu_change';

DELETE FROM kyu_fee_rates WHERE fee_code = 'kyu_promotion';
