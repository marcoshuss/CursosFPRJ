import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Pagination, Paper, Stack,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { StatusBadge } from './status-ui';

const statusLabels = {
  awaiting_payment: 'Aguardando pagamento', under_review: 'Em análise', confirmed: 'Confirmado',
  rejected: 'Recusado', exempt: 'Isento', cancelled: 'Cancelado',
};
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const proofStatusLabels = { under_review: 'Em análise', rejected: 'Recusado', accepted: 'Aceito', superseded: 'Substituído' };

export function EnrollmentAdmin() {
  const [course, setCourse] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedEnrollment, setSelectedEnrollment] = useState(null);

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
  }, [course, search, page]);

  return <Stack spacing={2} aria-busy={loading}>
    <Typography component="h1" variant="h4">Inscrições</Typography>
    {error && <Alert severity="error">{error}</Alert>}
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
              {['Participante', 'Registro FPRJ', 'Academia', 'Graduação', 'Valor', 'Participação', 'Pagamento', 'Protocolo', 'Inscrição'].map((label) =>
                <TableCell key={label} scope="col">{label}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>{result.enrollments.map((item) => <TableRow key={item.id}>
              <TableCell component="th" scope="row">{item.athlete_name}</TableCell>
              <TableCell>{item.registration}</TableCell>
              <TableCell>{item.academy}</TableCell>
              <TableCell>{item.graduation}</TableCell>
              <TableCell>{money.format(Number(item.amount_cents) / 100)}</TableCell>
              <TableCell><StatusBadge status={item.participation_status} label={item.participation_status === 'cancelled' ? 'Cancelada' : 'Ativa'} /></TableCell>
              <TableCell>{item.payment_status === 'under_review' ?
                <StatusBadge status="under_review" label="Em análise" onClick={() => setSelectedEnrollment(item)} /> :
                <StatusBadge status={item.payment_status || 'exempt'} label={item.payment_status ? statusLabels[item.payment_status] || item.payment_status : 'Sem cobrança'} />}</TableCell>
              <TableCell>{item.charge_reference || '—'}</TableCell>
              <TableCell>{new Date(item.created_at.replace(' ', 'T') + 'Z').toLocaleString('pt-BR')}</TableCell>
            </TableRow>)}</TableBody>
          </Table>
        </TableContainer>}
      {result.pages > 1 && <Pagination count={result.pages} page={result.page} onChange={(_, value) => setPage(value)} />}
    </>}
    {!loading && result && !course && <Alert severity="info">Selecione um curso para consultar seus inscritos.</Alert>}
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
