import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Divider, MenuItem, Paper, Stack, TextField, Typography,
} from '@mui/material';

const endpoint = '/api/admin/kyu-fees';

function reais(cents) {
  if (cents === null || cents === undefined || cents === '') return '';
  const value = Number(cents);
  return `${Math.floor(value / 100)},${String(value % 100).padStart(2, '0')}`;
}

function centavos(value, required = true) {
  const input = String(value).trim().replace(',', '.');
  if (!input && !required) return null;
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(input)) {
    throw new Error('Informe os valores em reais, com até duas casas decimais.');
  }
  const [reaisInteiros, centavosDecimais = ''] = input.split('.');
  return Number(reaisInteiros) * 100 + Number(centavosDecimais.padEnd(2, '0'));
}

export function KyuFeesConfiguration({ csrf }) {
  const [year, setYear] = useState('');
  const [years, setYears] = useState([]);
  const [annualFees, setAnnualFees] = useState([]);
  const [kyuFees, setKyuFees] = useState({ kyu_change: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  function applyConfiguration(data) {
    setYear(String(data.year));
    setYears(data.years.map(String));
    setAnnualFees(data.annual_fees.map((fee) => ({ ...fee, amount: reais(fee.amount_cents) })));
    const fees = Object.fromEntries(data.kyu_fees.map((fee) => [fee.fee_code, reais(fee.amount_cents)]));
    setKyuFees({ kyu_change: fees.kyu_change ?? '' });
    setDirty(false);
  }

  async function loadConfiguration(exerciseYear) {
    setLoading(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(endpoint + (exerciseYear ? '?year=' + exerciseYear : ''));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível carregar as tarifas.');
      applyConfiguration(data);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadConfiguration(''); }, []);

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const annual = annualFees.map((fee) => ({ group_code: fee.group_code, amount_cents: centavos(fee.amount) }));
      const body = {
        year: Number(year),
        annual_fees: annual,
        kyu_fees: { kyu_change: centavos(kyuFees.kyu_change) },
      };
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível salvar as tarifas.');
      applyConfiguration(data);
      setMessage(`Tabela de ${data.year} salva.`);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  async function copyNextYear() {
    setCopying(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(endpoint + '/copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ from_year: Number(year), to_year: Number(year) + 1 }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível criar o exercício seguinte.');
      applyConfiguration(data);
      setMessage(`Tabela de ${data.year} criada com os valores salvos de ${Number(year)}. Revise os valores e salve as alterações.`);
      setDirty(false);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setCopying(false);
    }
  }

  function changeAnnualFee(groupCode, value) {
    setAnnualFees((current) => current.map((fee) => fee.group_code === groupCode ? { ...fee, amount: value } : fee));
    setDirty(true);
    setMessage('');
  }

  function changeKyuFee(code, value) {
    setKyuFees((current) => ({ ...current, [code]: value }));
    setDirty(true);
    setMessage('');
  }

  const nextYearExists = years.includes(String(Number(year) + 1));
  return <Stack spacing={2} aria-busy={loading}>
    <Box>
      <Typography component="h1" variant="h4">Anuidades e Kyus</Typography>
      <Typography color="text.secondary" sx={{ mt: 1 }}>
        Configure valores por exercício. A anuidade considera somente a faixa base cadastrada para o atleta, sem diferenciar ponteiras.
      </Typography>
    </Box>
    {error && <Alert severity="error">{error}</Alert>}
    {message && <Alert severity="success">{message}</Alert>}
    {loading ? <CircularProgress aria-label="Carregando tarifas" /> : <>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
        <TextField select label="Exercício" value={year} disabled={saving || copying || dirty}
          onChange={(event) => loadConfiguration(event.target.value)} sx={{ minWidth: 180 }}>
          {years.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
        </TextField>
        <Button variant="outlined" disabled={saving || copying || dirty || nextYearExists}
          onClick={copyNextYear}>
          {copying ? 'Criando…' : `Criar ${Number(year) + 1} copiando ${year}`}
        </Button>
        {dirty && <Typography variant="body2" color="text.secondary">Salve as alterações antes de trocar ou copiar o exercício.</Typography>}
      </Stack>
      <Paper component="form" onSubmit={save} sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2.5}>
          <Box>
            <Typography variant="h6">Anuidades de atletas</Typography>
            <Typography variant="body2" color="text.secondary">Os valores são iguais para atletas de qualquer sexo.</Typography>
          </Box>
          {annualFees.map((fee, index) => <React.Fragment key={fee.group_code}>
            {index > 0 && <Divider />}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) 190px' }, gap: 2, alignItems: 'center' }}>
              <Box>
                <Typography fontWeight={600}>{fee.label}</Typography>
                <Typography variant="body2" color="text.secondary">Faixas base: {fee.base_grades || 'Nenhuma associada'}</Typography>
              </Box>
              <TextField label="Valor (R$)" value={fee.amount} required disabled={saving || copying}
                slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 12 } }}
                onChange={(event) => changeAnnualFee(fee.group_code, event.target.value)} />
            </Box>
          </React.Fragment>)}
          <Divider />
          <Box>
            <Typography variant="h6">Taxas de Kyu</Typography>
            <Typography variant="body2" color="text.secondary">Taxa de mudança de Kyu</Typography>
          </Box>
          <TextField label="Registro de mudança de Kyu / promoção de faixa (R$)" value={kyuFees.kyu_change} required disabled={saving || copying}
            slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 12 } }}
            onChange={(event) => changeKyuFee('kyu_change', event.target.value)} />
          <Button type="submit" variant="contained" disabled={saving || copying || !dirty} sx={{ alignSelf: 'start' }}>
            {saving ? 'Salvando…' : `Salvar valores de ${year}`}
          </Button>
        </Stack>
      </Paper>
    </>}
  </Stack>;
}
