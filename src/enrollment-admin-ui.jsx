import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Menu, MenuItem, Pagination, Paper, Stack, SvgIcon,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import { StatusBadge } from './status-ui';

const statusLabels = {
  awaiting_payment: 'Aguardando pagamento', under_review: 'Em análise', confirmed: 'Confirmado',
  rejected: 'Recusado', exempt: 'Isento', cancelled: 'Cancelado',
};
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const proofStatusLabels = { under_review: 'Em análise', rejected: 'Recusado', accepted: 'Aceito', superseded: 'Substituído' };

export function EnrollmentAdmin({ csrf }) {
  const [course, setCourse] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [feedback, setFeedback] = useState(null);
  const [selectedEnrollment, setSelectedEnrollment] = useState(null);
  const [paymentMenu, setPaymentMenu] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ course, search, page: String(page) });
    setLoading(true);
    setError('');
    fetch('/api/admin/enrollments?' + query, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Não foi possível carregar as inscrições.');
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [course, search, page, refresh]);

  async function changePayment(item, status) {
    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch('/api/admin/enrollments/' + item.id + '/payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ payment_status: status, previous_status: item.payment_status }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409) setRefresh((current) => current + 1);
        throw new Error(data.error || 'Não foi possível atualizar o pagamento.');
      }
      setResult((current) => ({
        ...current,
        enrollments: current.enrollments.map((row) =>
          row.id === item.id ? { ...row, payment_status: data.payment_status } : row),
      }));
      setFeedback({ severity: 'success', text: 'Pagamento atualizado.' });
    } catch (failure) {
      setFeedback({ severity: 'error', text: failure.message });
    } finally {
      setSaving(false);
    }
  }

  return <Stack spacing={2} aria-busy={loading || saving}>
    <Typography component="h1" variant="h4">Inscrições</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    {feedback && <Alert severity={feedback.severity}>{feedback.text}</Alert>}
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
      <TextField select fullWidth label="Curso" value={course} disabled={!result} onChange={(event) => {
        setCourse(event.target.value);
        setPage(1);
      }}>
        <MenuItem value="">Selecione um curso</MenuItem>
        {result?.courses.map((item) => <MenuItem key={item.id} value={String(item.id)}>
          {item.name}{item.region ? ` · ${item.region}` : ''}
        </MenuItem>)}
      </TextField>
      <TextField fullWidth label="Buscar participante, academia ou Registro FPRJ" value={search}
        disabled={!course} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
    </Stack>
    {loading && <Typography role="status">Carregando inscrições…</Typography>}
    {!loading && !error && result && course && <>
      <Typography variant="body2">{result.total === 1 ? '1 inscrição' : `${result.total} inscrições`}</Typography>
      {result.enrollments.length === 0 ? <Alert severity="info">Nenhuma inscrição encontrada para este curso.</Alert> :
        <TableContainer component={Paper}>
          <Table size="small" aria-label="Inscrições do curso">
            <TableHead><TableRow>
              {['Participante', 'Registro FPRJ', 'Academia', 'Graduação', 'Valor', 'Participação', 'Pagamento', 'Inscrição'].map((label) =>
                <TableCell key={label} scope="col">{label}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>{result.enrollments.map((item) => <TableRow key={item.id}>
              <TableCell component="th" scope="row">{item.athlete_name}</TableCell>
              <TableCell>{item.registration}</TableCell>
              <TableCell>{item.academy}</TableCell>
              <TableCell>{item.graduation}</TableCell>
              <TableCell>{money.format(Number(item.amount_cents) / 100)}</TableCell>
              <TableCell><StatusBadge status={item.participation_status} label={item.participation_status === 'cancelled' ? 'Cancelada' : 'Ativa'} /></TableCell>
              <TableCell>
                <Stack direction="row" spacing={0.5} alignItems="center">
                  {item.participation_status !== 'cancelled' &&
                    ['awaiting_payment', 'under_review', 'confirmed', 'rejected'].includes(item.payment_status) ?
                    <StatusBadge status={item.payment_status} label={statusLabels[item.payment_status]}
                      disabled={saving} aria-label={'Alterar pagamento de ' + item.athlete_name + ' — ' + statusLabels[item.payment_status]}
                      aria-haspopup="menu" aria-expanded={paymentMenu?.item.id === item.id}
                      onClick={(event) => setPaymentMenu({ item, anchor: event.currentTarget })} /> :
                    <StatusBadge status={item.payment_status || 'exempt'}
                      label={statusLabels[item.payment_status] || 'Sem cobrança'} />}
                  {item.charge_reference && <Tooltip title={Number(item.has_proof) ? 'Ver comprovantes' : 'Sem comprovante'}>
                    <IconButton size="small" aria-label={'Ver comprovantes de ' + item.athlete_name}
                      onClick={() => setSelectedEnrollment(item)}
                      sx={{ width: 22, height: 22, p: 0, flexShrink: 0, color: Number(item.has_proof) ? 'success.main' : 'text.secondary' }}>
                      <SvgIcon sx={{ fontSize: 16, display: 'block' }}><path d="M6 2h9l5 5v15H4V2h2Zm0 2v16h12V8h-4V4H6Zm2 7h8v2H8v-2Zm0 4h8v2H8v-2Z" /></SvgIcon>
                    </IconButton>
                  </Tooltip>}
                </Stack>
              </TableCell>
              <TableCell>{new Date(item.created_at.replace(' ', 'T') + 'Z').toLocaleString('pt-BR')}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </TableContainer>}
      {result.pages > 1 && <Pagination count={result.pages} page={result.page} onChange={(_, value) => setPage(value)} />}
    </>}
    {!loading && result && !course && <Alert severity="info">Selecione um curso para consultar seus inscritos.</Alert>}
    <Menu anchorEl={paymentMenu?.anchor} open={Boolean(paymentMenu)} onClose={() => setPaymentMenu(null)}
      slotProps={{ list: { 'aria-label': 'Alterar situação do pagamento' } }}>
      {['awaiting_payment', 'confirmed', 'rejected'].map((status) =>
        <MenuItem key={status} disabled={paymentMenu?.item.payment_status === status} onClick={() => {
          const { item } = paymentMenu;
          setPaymentMenu(null);
          changePayment(item, status);
        }}>{statusLabels[status]}</MenuItem>)}
    </Menu>
    {selectedEnrollment && <ProofReviewDialog enrollment={selectedEnrollment} onClose={() => setSelectedEnrollment(null)} />}
  </Stack>;
}

function ProofReviewDialog({ enrollment, onClose }) {
  const [proofs, setProofs] = useState(null);
  const [selected, setSelected] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/enrollments/' + enrollment.id + '/proofs', { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Não foi possível carregar os comprovantes.');
        if (!controller.signal.aborted) {
          setProofs(data.proofs);
          setSelected(data.proofs[0] || null);
        }
      })
      .catch((failure) => { if (!controller.signal.aborted) setError(failure.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [enrollment.id]);

  useEffect(() => {
    if (!selected) {
      setPreviewUrl('');
      return undefined;
    }
    let active = true;
    let objectUrl = '';
    fetch('/api/admin/payment-proofs/' + selected.id)
      .then(async (response) => {
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error || 'Não foi possível abrir o comprovante.');
        }
        return response.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setPreviewUrl(objectUrl);
      })
      .catch((failure) => { if (active) setError(failure.message); });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selected]);

  return <Dialog open onClose={onClose} fullWidth maxWidth="md" aria-labelledby="proof-review-title">
    <DialogTitle id="proof-review-title">Comprovantes · {enrollment.athlete_name}</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={2}>
        <Typography variant="body2">{enrollment.academy} · Registro FPRJ {enrollment.registration}</Typography>
        {error && <Alert severity="error">{error}</Alert>}
        {loading && <Typography role="status">Carregando comprovantes…</Typography>}
        {!loading && proofs?.length === 0 && <Alert severity="info">Nenhum comprovante foi encontrado.</Alert>}
        {proofs?.length > 0 && <>
          <Stack spacing={0.5}>
            <Typography variant="subtitle2">Histórico</Typography>
            {proofs.map((proof) => <Typography key={proof.id} variant="body2">
              {proofStatusLabels[proof.status] || proof.status} · {new Date(proof.submitted_at.replace(' ', 'T') + 'Z').toLocaleString('pt-BR')} · {proof.original_name}
            </Typography>)}
          </Stack>
          {selected && <Stack spacing={1}>
            <Typography variant="subtitle2">{selected.original_name} · {(Number(selected.size_bytes) / (1024 * 1024)).toFixed(2)} MB</Typography>
            {selected.review_note && <Alert severity={selected.status === 'rejected' ? 'error' : 'info'}>{selected.review_note}</Alert>}
            {previewUrl ? selected.mime_type === 'application/pdf' ?
              <Box component="iframe" src={previewUrl} title={'Comprovante ' + selected.original_name}
                sx={{ width: '100%', height: { xs: '55vh', md: '70vh' }, border: 1, borderColor: 'divider', borderRadius: 1 }} /> :
              <Box component="img" src={previewUrl} alt={'Comprovante ' + selected.original_name}
                sx={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain', alignSelf: 'center' }} /> :
              <Typography role="status">Abrindo comprovante…</Typography>}
          </Stack>}
        </>}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose}>Fechar</Button>
    </DialogActions>
  </Dialog>;
}
