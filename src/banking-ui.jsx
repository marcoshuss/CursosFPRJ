import React, { useEffect, useState } from 'react';
import { Alert, Button, CircularProgress, MenuItem, Paper, Stack, TextField, Typography } from '@mui/material';

const endpoint = '/api/admin/configuration/banking';
const empty = {
  label: '', beneficiary_name: '', beneficiary_document: '', bank_name: '', bank_code: '', branch: '',
  account_number: '', account_type: '', pix_key_type: '', pix_key: '', pix_city: '',
};

export function BankConfiguration({ csrf }) {
  const [accounts, setAccounts] = useState([]);
  const [banking, setBanking] = useState(empty);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível carregar a configuração.');
      if (!controller.signal.aborted) {
        setAccounts(data.accounts);
        setBanking({ ...empty, ...data.accounts[0] });
      }
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    }).finally(() => {
      if (!controller.signal.aborted) setBusy(false);
    });
    return () => controller.abort();
  }, []);

  function change(key, value) {
    setBanking((current) => ({ ...current, [key]: value }));
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const body = new FormData();
      Object.entries(banking).forEach(([key, value]) => {
        if (key !== 'updated_at') body.set(key, value ?? '');
      });
      const response = await fetch(endpoint, { method: 'POST', headers: { 'X-CSRF-Token': csrf }, body });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível salvar a configuração.');
      setAccounts(result.accounts);
      setBanking({ ...empty, ...result.accounts.find((account) => account.id === result.id) });
      setMessage('Conta salva. Selecione-a na aba Preços do curso.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  const disabled = busy || saving;
  return <Stack spacing={2}>
    <div>
      <Typography component="h1" variant="h4">Configuração bancária</Typography>
      <Typography color="text.secondary" sx={{ mt: 1 }}>
        Os dados são copiados para cada cobrança. O sistema gera um PIX BR Code com o valor e a referência daquela inscrição.
      </Typography>
    </div>
    {error && <Alert severity="error">{error}</Alert>}
    {message && <Alert severity="success">{message}</Alert>}
    {busy ? <CircularProgress aria-label="Carregando configuração bancária" /> : <Paper component="form" onSubmit={save} sx={{ p: { xs: 2, sm: 3 } }}>
      <Stack spacing={2}>
        <TextField select label="Conta cadastrada" value={banking.id ?? ''} disabled={disabled}
          onChange={(event) => {
            setBanking({ ...empty, ...accounts.find((account) => account.id === event.target.value) });
            setError('');
            setMessage('');
          }}>
          <MenuItem value="">Nova conta</MenuItem>
          {accounts.map((account) => <MenuItem key={account.id} value={account.id}>{account.label}</MenuItem>)}
        </TextField>
        <TextField label="Nome da conta" value={banking.label} disabled={disabled} required
          slotProps={{ htmlInput: { maxLength: 120 } }} onChange={(event) => change('label', event.target.value)} />
        <Typography variant="h6">Beneficiário</Typography>
        <TextField label="Nome do beneficiário" value={banking.beneficiary_name} disabled={disabled}
          slotProps={{ htmlInput: { maxLength: 160 } }} onChange={(event) => change('beneficiary_name', event.target.value)} />
        <TextField label="CPF ou CNPJ" value={banking.beneficiary_document} disabled={disabled}
          helperText="Informe um documento válido para habilitar as formas de pagamento."
          slotProps={{ htmlInput: { maxLength: 24, inputMode: 'numeric' } }} onChange={(event) => change('beneficiary_document', event.target.value)} />

        <Typography variant="h6" sx={{ pt: 1 }}>Transferência bancária</Typography>
        <TextField label="Banco" value={banking.bank_name} disabled={disabled} slotProps={{ htmlInput: { maxLength: 160 } }}
          onChange={(event) => change('bank_name', event.target.value)} />
        <TextField label="Código do banco (opcional)" value={banking.bank_code} disabled={disabled} slotProps={{ htmlInput: { maxLength: 20 } }}
          onChange={(event) => change('bank_code', event.target.value)} />
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField fullWidth label="Agência" value={banking.branch} disabled={disabled} slotProps={{ htmlInput: { maxLength: 40 } }}
            onChange={(event) => change('branch', event.target.value)} />
          <TextField fullWidth label="Conta bancária" value={banking.account_number} disabled={disabled} slotProps={{ htmlInput: { maxLength: 40 } }}
            onChange={(event) => change('account_number', event.target.value)} />
        </Stack>
        <TextField select label="Tipo de conta" value={banking.account_type} disabled={disabled}
          onChange={(event) => change('account_type', event.target.value)}>
          <MenuItem value="">Selecione</MenuItem>
          <MenuItem value="checking">Conta corrente</MenuItem>
          <MenuItem value="savings">Conta poupança</MenuItem>
          <MenuItem value="payment">Conta de pagamento</MenuItem>
        </TextField>

        <Typography variant="h6" sx={{ pt: 1 }}>PIX por cobrança</Typography>
        <Alert severity="info">
          O BR Code e o QR Code serão gerados com o valor exato e um identificador exclusivo. Informe a cidade associada à conta.
        </Alert>
        <TextField select label="Tipo de chave PIX" value={banking.pix_key_type} disabled={disabled}
          onChange={(event) => change('pix_key_type', event.target.value)}>
          <MenuItem value="">Selecione</MenuItem>
          <MenuItem value="cpf">CPF</MenuItem>
          <MenuItem value="cnpj">CNPJ</MenuItem>
          <MenuItem value="email">E-mail</MenuItem>
          <MenuItem value="phone">Telefone</MenuItem>
          <MenuItem value="random">Chave aleatória</MenuItem>
        </TextField>
        <TextField label="Chave PIX" value={banking.pix_key} disabled={disabled} slotProps={{ htmlInput: { maxLength: 254 } }}
          helperText="A chave e o tipo são validados antes de habilitar o PIX."
          onChange={(event) => change('pix_key', event.target.value)} />
        <TextField label="Cidade do beneficiário" value={banking.pix_city} disabled={disabled} slotProps={{ htmlInput: { maxLength: 80 } }}
          helperText="O BR Code normaliza o nome e a cidade conforme os limites do padrão."
          onChange={(event) => change('pix_city', event.target.value)} />
        <Button type="submit" variant="contained" disabled={disabled} sx={{ alignSelf: 'start' }}>
          {saving ? 'Salvando…' : 'Salvar dados bancários'}
        </Button>
        {banking.updated_at && <Typography variant="caption" color="text.secondary">
          Última atualização: {new Date(banking.updated_at.replace(' ', 'T') + 'Z').toLocaleString('pt-BR')}
        </Typography>}
      </Stack>
    </Paper>}
  </Stack>;
}
