import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { StatusBadge } from './status-ui';
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, Container, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  FormControl, FormLabel, MenuItem, Paper, Radio, RadioGroup, Stack, Tab, Tabs, TextField, Typography,
} from '@mui/material';

const statusNames = { draft: 'Rascunho', published: 'Publicado', closed: 'Encerrado' };
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const allGraduationNames = ['Branca', 'Cinza', 'Azul', 'Amarela', 'Laranja', 'Verde', 'Roxa', 'Marrom', '1º Dan', '2º Dan', '3º Dan', '4º Dan', '5º Dan'];
const date = (value) => value ? value.slice(0, 10).split('-').reverse().join('/') : '';
const newPriceGroup = () => ({ name: '', amount_cents: '', graduation_ids: [] });
const newCourse = {
  name: '', region_id: '', starts_on: '', ends_on: '', deadline: '', seats: '',
  banking_id: 1, allow_other_regions: false, requirements: '', status: 'draft', price_groups: [newPriceGroup()], periods: [],
};
const groupName = (group, index) => group.name.trim() || 'Grupo ' + (index + 1);
const newPeriod = () => ({ label: '', event_date: '', required: false, activities: [] });
const newActivity = () => ({ title: '', instructor: '', location: '', maps_url: '', maps_embed_url: '', starts_at: '', ends_at: '', graduation_ids: [] });
const replaceAt = (rows, index, row) => rows.map((old, position) => position === index ? row : old);
const removeAt = (rows, index) => rows.filter((_, position) => position !== index);

async function request(path, options) {
  const response = await fetch(path, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Não foi possível concluir a operação.');
  return body;
}

function CourseDates({ course }) {
  return <>
    {course.starts_on && <Typography>Data do curso {date(course.starts_on)}{course.ends_on && course.starts_on !== course.ends_on
      ? ' a ' + date(course.ends_on) : ''}</Typography>}
    {course.deadline && <Typography>Prazo de inscrição {date(course.deadline)} às {course.deadline.slice(11)} (horário de Brasília)</Typography>}
  </>;
}

function CourseSummary({ course, programUrl, grades = course.prices, showHeader = true }) {
  return <Stack spacing={2}>
    {showHeader && <Box>
      <Chip label={statusNames[course.status]} size="small" />
      <Typography component="h1" variant="h4" sx={{ mt: 1 }}>{course.name || 'Curso sem nome'}</Typography>
      {course.region && <Typography color="text.secondary">{course.region}</Typography>}
    </Box>}
    <CourseDates course={course} />
    <Typography>{course.seats ? `${course.seats} vagas` : 'Sem limite de vagas definido'}</Typography>
    <Typography>{course.allow_other_regions ? 'Aceita atletas de outras delegacias regionais.' : 'Inscrição restrita à delegacia regional responsável.'}</Typography>
    {course.requirements && <Typography sx={{ whiteSpace: 'pre-wrap' }}>{course.requirements}</Typography>}
    {programUrl && <Button component="a" href={programUrl} variant="outlined" sx={{ alignSelf: 'start' }}>Baixar programa em PDF</Button>}
    <Typography component="h2" variant="h6">Preços por grupo</Typography>
    {course.price_groups.map((group, index) => {
      if (group.graduation_ids.length === 0) return null;
      const groupGrades = grades.filter((grade) =>
        group.graduation_ids.map(String).includes(String(grade.graduation_id ?? grade.id)));
      const includesAllGraduations = allGraduationNames.every((name) => groupGrades.some((grade) => grade.name === name));
      return <Box key={index}>
        <Typography fontWeight={700}>{groupName(group, index)} · {group.amount_cents === null || group.amount_cents === ''
          ? 'A definir' : Number(group.amount_cents) === 0 ? 'Gratuito' : currency.format(group.amount_cents / 100)}</Typography>
        <Typography variant="body2">{includesAllGraduations ? '(Todas as graduações)' : groupGrades.map((grade) => grade.name).join(', ')}</Typography>
      </Box>;
    })}
    <CourseSchedule periods={course.periods} />
  </Stack>;
}

function CourseSchedule({ periods, showEmbeddedMaps = false }) {
  return <Stack spacing={2}>
    <Typography component="h2" variant="h6">Programação</Typography>
    {periods.map((period, index) => <Box key={period.id ?? index}>
      <Typography fontWeight={700}>{[date(period.event_date), period.label].filter(Boolean).join(' · ')}</Typography>
      {Boolean(period.required) && <Typography variant="body2">Período obrigatório</Typography>}
      {period.activities.map((activity, position) => <Box key={activity.id ?? position} sx={{ mt: 1, pl: 2, borderLeft: 2, borderColor: 'divider' }}>
        <Typography fontWeight={600}>{[activity.starts_at, activity.ends_at].filter(Boolean).join('–')} {activity.title}</Typography>
        <Typography variant="body2">{[activity.location, activity.instructor].filter(Boolean).join(' · ')}</Typography>
        {/^https:\/\/(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/|maps\.google\.com(?:\.br)?[/?]|(?:www\.)?google\.com(?:\.br)?\/maps(?:[/?]|$))/i.test(activity.maps_url) &&
          <Button component="a" href={activity.maps_url} target="_blank" rel="noopener noreferrer" size="small">Como chegar</Button>}
        {showEmbeddedMaps && activity.maps_embed_url && <Box component="iframe" title={`Mapa de ${activity.location || activity.title}`}
          src={activity.maps_embed_url} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"
          sx={{ display: 'block', width: '100%', height: { xs: 230, sm: 320 }, border: 1, borderColor: 'divider',
            borderRadius: 2, mt: 1.5, bgcolor: 'action.hover' }} />}
        <Typography variant="body2">{activity.graduations?.map((grade) => grade.name).join(', ') || 'Todas as graduações elegíveis'}</Typography>
      </Box>)}
    </Box>)}
  </Stack>;
}

export function PublicCourse() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [, , slug, section, receiptPage] = location.pathname.split('/');
  const enrollmentPage = section === 'inscricao';
  const [detailsOpen, setDetailsOpen] = useState(section === 'detalhes');
  const coursePath = '/cursos/' + slug;
  const apiPath = '/api/courses/' + slug + (receiptPage ? '/enrollment/receipt' : '');
  const paymentAccessToken = receiptPage ? location.hash.slice(1) : '';
  useEffect(() => {
    const options = paymentAccessToken ? { headers: { 'X-Payment-Access-Token': paymentAccessToken } } : undefined;
    request(apiPath, options).then((result) => {
      setData(result);
      document.title = (receiptPage ? 'Comprovante · ' + result.receipt.course_name
        : (enrollmentPage ? 'Inscrição · ' : '') + result.course.name) + ' · Cursos FPRJ';
    }).catch((failure) => setError(failure.message));
  }, [apiPath, enrollmentPage, receiptPage, paymentAccessToken]);

  const course = data?.course;
  const receipt = data?.receipt;
  return <Container component="main" maxWidth={enrollmentPage ? 'sm' : 'md'} sx={{ width: '100%', minWidth: 0, boxSizing: 'border-box',
    py: { xs: 2.5, sm: 5 }, px: { xs: 2, sm: 3 } }}>
    <Typography color="primary" fontWeight={700} sx={{ mb: 2 }}>Cursos FPRJ</Typography>
    {enrollmentPage && <Button href={coursePath} sx={{ mb: 2 }}>Voltar ao curso</Button>}
    {error && <Alert severity="error">{error}</Alert>}
    {!error && !data && <CircularProgress aria-label="Carregando página" />}
    {data && <Paper sx={{ width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', p: { xs: 2.5, sm: 3, md: 5 } }}>
      {receiptPage ? <EnrollmentReceipt receipt={receipt} slug={slug} csrf={data.csrf}
        accessToken={paymentAccessToken || data.access_token || ''} /> : enrollmentPage ? <Stack spacing={2}>
        <Typography component="h1" variant="h4">Inscrição</Typography>
        <Typography>{course.name}</Typography>
        <EnrollmentForm slug={slug} csrf={data.csrf} accepting={data.accepting} />
      </Stack> : <Stack spacing={2}>
        <Typography component="h1" variant="h4">{course.name}</Typography>
        <CourseDates course={course} />
        {!data.accepting && <Alert severity="info">
          {course.status === 'closed' ? 'Curso encerrado.' : 'Inscrições indisponíveis.'}
        </Alert>}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <Button variant="outlined" size="large" onClick={() => setDetailsOpen(true)}>Ver detalhes</Button>
          {data.accepting && <Button href={coursePath + '/inscricao'} variant="contained" size="large">Inscrever-se</Button>}
        </Stack>
        <Dialog open={detailsOpen} onClose={() => setDetailsOpen(false)} fullWidth maxWidth="sm" aria-labelledby="course-details-title">
          <DialogTitle id="course-details-title">Detalhes do curso</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              <Typography fontWeight={700}>{course.name}</Typography>
              {course.region && <Typography color="text.secondary">{course.region}</Typography>}
              <CourseSummary course={course} showHeader={false}
                programUrl={course.has_program ? apiPath + '/program' : ''} />
            </Stack>
          </DialogContent>
          <DialogActions><Button onClick={() => setDetailsOpen(false)}>Fechar</Button></DialogActions>
        </Dialog>
      </Stack>}
    </Paper>}
  </Container>;
}

function EnrollmentReceipt({ receipt, slug, csrf, accessToken }) {
  const [panel, setPanel] = useState('');
  const [participationStatus, setParticipationStatus] = useState(receipt.participation_status || 'active');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [copied, setCopied] = useState(false);
  const [pixCodeCopied, setPixCodeCopied] = useState(false);
  const [pixQr, setPixQr] = useState('');
  const [pixQrFailed, setPixQrFailed] = useState(false);
  const payment = receipt.payment;
  const bank = payment?.bank_snapshot;
  const paymentStatus = payment?.payment_status || 'awaiting_payment';
  const cancelled = participationStatus === 'cancelled' || paymentStatus === 'cancelled';
  const canCancel = Boolean(payment && !cancelled && paymentStatus !== 'confirmed' && accessToken);

  async function cancelParticipation() {
    setCancelBusy(true);
    setCancelError('');
    try {
      const response = await fetch('/api/courses/' + slug + '/enrollment/cancel', {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrf, 'X-Payment-Access-Token': accessToken },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível cancelar a participação.');
      setParticipationStatus(result.participation_status);
      setPanel('');
      setCancelOpen(false);
    } catch (failure) {
      setCancelError(failure.message);
    } finally {
      setCancelBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    if (panel !== 'payment' || !bank?.pix_copy_paste) {
      setPixQr('');
      setPixQrFailed(false);
      return () => { active = false; };
    }
    setPixQr('');
    setPixQrFailed(false);
    QRCode.toDataURL(bank.pix_copy_paste, { errorCorrectionLevel: 'M', margin: 2, width: 280 })
      .then((url) => { if (active) setPixQr(url); })
      .catch(() => { if (active) setPixQrFailed(true); });
    return () => { active = false; };
  }, [bank?.pix_copy_paste, panel]);

  const copyValue = async (value, setter) => {
    try {
      await navigator.clipboard.writeText(value);
      setter(true);
    } catch {
      setter(false);
    }
  };
  const accountType = { checking: 'Conta corrente', savings: 'Conta poupança', payment: 'Conta de pagamento' };

  return <Stack spacing={2}>
    <Typography component="h1" variant="h4">Comprovante da inscrição</Typography>
    <Alert severity="success">Inscrição registrada. Protocolo {receipt.id}.</Alert>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'minmax(0, 1fr) auto' },
      alignItems: 'center', gap: 1.5, py: 2, borderBottom: 1, borderColor: 'divider' }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography component="h2" variant="h6">{receipt.course_name}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {receipt.athlete_name} · {receipt.academy} · {receipt.graduation}
        </Typography>
      </Box>
      <Typography variant="h6" sx={{ whiteSpace: { sm: 'nowrap' } }}>
        Valor: {Number(receipt.amount_cents) === 0 ? 'Gratuito' : currency.format(receipt.amount_cents / 100)}
      </Typography>
    </Box>
    {cancelled && <Alert severity="warning">Sua participação foi cancelada.</Alert>}
    {Number(receipt.amount_cents) === 0 ? <Alert severity="info">Esta inscrição não exige pagamento.</Alert> : payment ? <>
      {paymentStatus !== 'confirmed' && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        <Button variant="contained" size="large" disabled={cancelled} onClick={() => setPanel(panel === 'proof' ? '' : 'proof')}>
          Enviar comprovante
        </Button>
        <Button variant="outlined" size="large" disabled={cancelled} onClick={() => setPanel(panel === 'payment' ? '' : 'payment')}>
          Seguir para pagamento
        </Button>
        <Button variant="text" color="error" size="large" disabled={!canCancel} onClick={() => { setCancelError(''); setCancelOpen(true); }}>
          Cancelar participação
        </Button>
      </Stack>}
      <StatusBadge status={paymentStatus} label={paymentStatus === 'under_review' ? 'Em análise' : ({
        awaiting_payment: 'Aguardando pagamento', confirmed: 'Confirmado', rejected: 'Recusado',
        exempt: 'Isento', cancelled: 'Cancelado',
      })[paymentStatus] || paymentStatus} />
      {paymentStatus === 'confirmed' && <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <Typography component="h2" variant="h6">Informações importantes do curso</Typography>
          {receipt.course ? <>
            <CourseDates course={receipt.course} />
            {receipt.course.periods?.length ? <CourseSchedule periods={receipt.course.periods} showEmbeddedMaps />
              : <Alert severity="info">A programação detalhada ainda não foi cadastrada.</Alert>}
          </> : <Alert severity="warning">Não foi possível carregar a programação atual do curso.</Alert>}
        </Stack>
      </Paper>}
      {paymentStatus === 'rejected' && <Alert severity="error">O comprovante foi recusado. Abra o envio para consultar o motivo e enviar outro.</Alert>}
      {panel === 'payment' && <Stack spacing={2}>
      <Alert severity="info">Cobrança {payment.charge_reference} · Forma escolhida: {payment.method === 'pix' ? 'PIX' : 'Transferência bancária'}</Alert>
      <Typography color="text.secondary">Confira os dados e pague exatamente o valor informado.</Typography>
      {bank?.pix_key && <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack spacing={1.5}>
          <Typography component="h2" variant="h6">PIX</Typography>
          <Typography>Beneficiário: {bank.beneficiary_name}</Typography>
          <Typography>CPF/CNPJ: {bank.beneficiary_document}</Typography>
          {bank.pix_city && <Typography>Cidade: {bank.pix_city}</Typography>}
          <Typography sx={{ overflowWrap: 'anywhere' }}>Chave PIX ({bank.pix_key_type}): {bank.pix_key}</Typography>
          <Button variant="outlined" onClick={() => copyValue(bank.pix_key, setCopied)} sx={{ alignSelf: 'start' }}>
            {copied ? 'Chave copiada' : 'Copiar chave PIX'}
          </Button>
          {bank.pix_copy_paste && <>
            <Typography variant="body2">Este PIX já contém o valor desta inscrição e não deve ser reutilizado em outra cobrança.</Typography>
            {pixQr ? <Box component="img" src={pixQr} alt="QR Code PIX com o valor desta cobrança"
              sx={{ width: '100%', maxWidth: 280, border: 1, borderColor: 'divider', borderRadius: 1 }} /> :
              pixQrFailed ? <Alert severity="warning">Não foi possível exibir a imagem. Use o código PIX Copia e Cola abaixo.</Alert> :
                <Typography role="status">Gerando QR Code…</Typography>}
            <TextField label="PIX Copia e Cola" value={bank.pix_copy_paste} multiline minRows={3} fullWidth
              slotProps={{ input: { readOnly: true } }} />
            <Button variant="outlined" onClick={() => copyValue(bank.pix_copy_paste, setPixCodeCopied)} sx={{ alignSelf: 'start' }}>
              {pixCodeCopied ? 'PIX Copia e Cola copiado' : 'Copiar PIX Copia e Cola'}
            </Button>
          </>}
        </Stack>
      </Paper>}
      {bank?.bank_name && <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack spacing={1}>
          <Typography component="h2" variant="h6">Transferência bancária</Typography>
          <Typography>Beneficiário: {bank.beneficiary_name}</Typography>
          <Typography>CPF/CNPJ: {bank.beneficiary_document}</Typography>
          <Typography>Banco: {bank.bank_code ? `${bank.bank_code} · ` : ''}{bank.bank_name}</Typography>
          <Typography>Agência: {bank.branch}</Typography>
          <Typography>Conta: {bank.account_number} · {accountType[bank.account_type] || bank.account_type}</Typography>
        </Stack>
      </Paper>}
      </Stack>}
      {panel === 'proof' && <PaymentProofSection payment={payment} slug={slug} csrf={csrf} accessToken={accessToken} />}
    </> : <Alert severity="warning">Esta inscrição não possui dados de cobrança. Entre em contato com a organização do curso.</Alert>}
    {payment && paymentStatus === 'confirmed' && <Alert severity="info">Para cancelar uma participação com pagamento confirmado, entre em contato com a organização do curso.</Alert>}
    <Dialog open={cancelOpen} onClose={() => !cancelBusy && setCancelOpen(false)} aria-labelledby="cancel-enrollment-title">
      <DialogTitle id="cancel-enrollment-title">Cancelar participação?</DialogTitle>
      <DialogContent>
        <Stack spacing={1}>
          <Typography>Esta ação cancelará sua participação e a cobrança vinculada ao curso.</Typography>
          <Typography variant="body2" color="text.secondary">A inscrição ficará registrada como cancelada para consulta administrativa.</Typography>
          {cancelError && <Alert severity="error">{cancelError}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={cancelBusy} onClick={() => setCancelOpen(false)}>Manter inscrição</Button>
        <Button color="error" variant="contained" disabled={cancelBusy} onClick={cancelParticipation}>
          {cancelBusy ? 'Cancelando…' : 'Confirmar cancelamento'}
        </Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}

function PaymentProofSection({ payment, slug, csrf, accessToken }) {
  const [status, setStatus] = useState(payment.payment_status || 'awaiting_payment');
  const [proofs, setProofs] = useState(payment.proofs || []);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const canUpload = ['awaiting_payment', 'rejected'].includes(status);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreview('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit(event) {
    event.preventDefault();
    if (!file || !accessToken) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const body = new FormData();
      body.set('proof', file);
      const response = await fetch('/api/courses/' + slug + '/payment/proof', {
        method: 'POST',
        headers: { 'X-CSRF-Token': csrf, 'X-Payment-Access-Token': accessToken },
        body,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Não foi possível enviar o comprovante.');
      setStatus(result.payment_status);
      setProofs(result.proofs);
      setFile(null);
      setMessage('Comprovante recebido. O pagamento está em análise.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function downloadProof(proof) {
    setError('');
    try {
      const response = await fetch('/api/courses/' + slug + '/payment/proofs/' + proof.id, {
        headers: { 'X-Payment-Access-Token': accessToken },
      });
      if (!response.ok) throw new Error('Não foi possível abrir este comprovante.');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = proof.original_name;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (failure) {
      setError(failure.message);
    }
  }

  const statusLabels = {
    awaiting_payment: 'Aguardando pagamento', under_review: 'Em análise', rejected: 'Recusado',
    confirmed: 'Confirmado', exempt: 'Isento', cancelled: 'Cancelado',
  };
  const proofLabels = { under_review: 'Em análise', rejected: 'Recusado', accepted: 'Aceito', superseded: 'Substituído' };

  return <Paper component="form" variant="outlined" onSubmit={submit} sx={{
    p: 2, borderColor: 'primary.main', borderWidth: 2,
    bgcolor: 'background.paper',
  }}>
    <Stack spacing={1.5}>
      <Typography component="h2" variant="h6">Comprovante de pagamento</Typography>
      <Box><StatusBadge status={status} label={statusLabels[status] || status} /></Box>
      {status === 'rejected' && proofs[0]?.review_note &&
        <Alert severity="error">Motivo da recusa: {proofs[0].review_note}</Alert>}
      {message && <Alert severity="success">{message}</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {proofs.length > 0 && <Stack spacing={0.5}>
        <Typography variant="subtitle2">Histórico de comprovantes</Typography>
        {proofs.map((proof) => <Stack key={proof.id} direction={{ xs: 'column', sm: 'row' }} alignItems={{ sm: 'center' }}
          justifyContent="space-between" spacing={0.5}>
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            {proof.original_name} · {proofLabels[proof.status] || proof.status} · {new Date(proof.submitted_at.replace(' ', 'T') + 'Z').toLocaleString('pt-BR')}
          </Typography>
          {accessToken && <Button size="small" onClick={() => downloadProof(proof)}>Baixar</Button>}
        </Stack>)}
      </Stack>}
      {canUpload && accessToken ? <>
        {file && <Stack spacing={1}>
          <Typography variant="body2">Selecionado: {file.name} · {(file.size / (1024 * 1024)).toFixed(2)} MB</Typography>
          {preview && <Box component="img" src={preview} alt="Prévia do comprovante selecionado"
            sx={{ maxWidth: '100%', maxHeight: 260, objectFit: 'contain', alignSelf: 'start', borderRadius: 1 }} />}
        </Stack>}
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <Button component="label" variant="contained" size="large" fullWidth disabled={busy}>
            {file ? 'Escolher outro arquivo' : 'Anexar arquivo'}
            <input hidden type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(''); event.target.value = ''; }} />
          </Button>
          <Button component="label" variant="outlined" size="large" fullWidth disabled={busy}
            sx={{ display: { xs: 'inline-flex', sm: 'none' } }}>
            Tirar foto
            <input hidden type="file" accept="image/*" capture="environment"
              onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(''); event.target.value = ''; }} />
          </Button>
          {file && <Button type="submit" variant="contained" size="large" disabled={busy}>
            {busy ? 'Enviando…' : 'Confirmar envio'}
          </Button>}
        </Stack>
        <Typography variant="caption" color="text.secondary">PDF, JPG ou PNG · até 10 MB. O envio não confirma o pagamento.</Typography>
      </> : !accessToken && canUpload ? <Alert severity="warning">
        Para enviar o arquivo, abra o link seguro do comprovante recebido ao concluir a inscrição.
      </Alert> : null}
    </Stack>
  </Paper>;
}

function EnrollmentForm({ slug, csrf, accepting }) {
  const [identifier, setIdentifier] = useState('');
  const [options, setOptions] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(action, data) {
    setBusy(true);
    setError('');
    try {
      const result = await request('/api/courses/' + slug + '/enrollment/' + action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(data),
      });
      if (action === 'lookup') {
        if (result.access_token) {
          location.assign('/cursos/' + slug + '/inscricao/comprovante#' + result.access_token);
          return;
        }
        setOptions(result);
        setPaymentMethod(result.payment_methods?.[0] ?? '');
        setIdentifier('');
      } else {
        const access = result.access_token ? '#' + result.access_token : '';
        location.assign('/cursos/' + slug + '/inscricao/comprovante' + access);
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Stack spacing={2}>
    {error && <Alert severity="error">{error}</Alert>}
    {options ? <>
      <Typography fontWeight={700}>{options.athlete.name}</Typography>
      <Typography>{options.athlete.academy} · {options.athlete.region} · {options.athlete.graduation}</Typography>
      {options.already_enrolled ? <>
        <Alert severity="info">Esta inscrição já está registrada. Protocolo {options.existing_payment?.charge_reference || '—'} · Status: {({
          awaiting_payment: 'Aguardando pagamento', under_review: 'Em análise', confirmed: 'Confirmado',
          rejected: 'Recusado', exempt: 'Isento', cancelled: 'Cancelado',
        })[options.existing_payment?.status] || 'Sem cobrança'}.</Alert>
        {options.price_group_name && <Typography fontWeight={600}>{options.price_group_name}</Typography>}
        <Typography>Valor da inscrição: {Number(options.amount_cents) === 0 ? 'Gratuito' : currency.format(options.amount_cents / 100)}</Typography>
        {!options.existing_payment?.charge_reference && <Alert severity="success">Esta inscrição não possui cobrança.</Alert>}
        <Button disabled={busy} onClick={() => { setOptions(null); setError(''); }} sx={{ alignSelf: 'start' }}>Nova consulta</Button>
      </> : <>
      <Typography variant="body2">E-mail {Number(options.athlete.has_email) ? 'cadastrado' : 'ausente'} · Telefone {Number(options.athlete.has_phone) ? 'cadastrado' : 'ausente'}</Typography>
      {options.price_group_name && <Typography fontWeight={600}>{options.price_group_name}</Typography>}
      <Typography fontWeight={700}>{Number(options.amount_cents) === 0 ? 'Gratuito' : currency.format(options.amount_cents / 100)}</Typography>
      {Number(options.amount_cents) > 0 && options.payment_methods?.length > 0 && <FormControl>
        <FormLabel id="payment-method-label">Forma de pagamento</FormLabel>
        <RadioGroup aria-labelledby="payment-method-label" value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)}>
          {options.payment_methods.includes('pix') && <FormControlLabel value="pix" control={<Radio />} label="PIX" />}
          {options.payment_methods.includes('transfer') && <FormControlLabel value="transfer" control={<Radio />} label="Transferência bancária" />}
        </RadioGroup>
      </FormControl>}
      {Number(options.amount_cents) > 0 && !options.payment_methods?.length &&
        <Alert severity="error">As formas de pagamento ainda não estão configuradas. Avise a organização do curso.</Alert>}
      <Typography color="text.secondary">Se algum dado estiver incorreto, solicite a atualização à Federação antes de confirmar.</Typography>
      {options.periods.length > 0 ? <CourseSchedule periods={options.periods} /> :
        <Alert severity="info">Ainda não há atividades programadas para sua graduação.</Alert>}
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <Button disabled={busy || (Number(options.amount_cents) > 0 && !paymentMethod)} variant="contained"
          onClick={() => submit('confirm', { token: options.token, payment_method: paymentMethod })}>Confirmar inscrição</Button>
        <Button disabled={busy} onClick={() => { setOptions(null); setError(''); }}>Nova consulta</Button>
      </Stack>
      </>}
    </> : <Stack component="form" spacing={2} onSubmit={(event) => {
      event.preventDefault();
      submit('lookup', { identifier });
    }}>
      <TextField required label="Registro FPRJ ou CPF" value={identifier}
        disabled={busy} onChange={(event) => setIdentifier(event.target.value)}
        helperText={accepting ? 'Registro com 5 dígitos ou CPF com 11 dígitos.' : 'Consulte uma inscrição existente pelo Registro FPRJ ou CPF.'}
        slotProps={{ htmlInput: { maxLength: 20, inputMode: 'numeric' } }} />
      {!accepting && <Alert severity="info">Novas inscrições estão indisponíveis. Você ainda pode consultar uma inscrição existente.</Alert>}
      <Button type="submit" disabled={busy || !identifier.trim()} sx={{ alignSelf: 'start' }} variant="contained">
        {accepting ? 'Buscar cadastro' : 'Consultar inscrição'}
      </Button>
    </Stack>}
  </Stack>;
}

export function Courses({ csrf }) {
  const [catalog, setCatalog] = useState(null);
  const [course, setCourse] = useState(null);
  const [tab, setTab] = useState(0);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [copiedCourse, setCopiedCourse] = useState(null);
  const endpoint = '/api/admin/courses';

  async function loadCatalog() {
    setCatalog(await request(endpoint));
  }

  async function copyCourseLink(item) {
    const url = new URL('/cursos/' + item.slug, location.origin).href;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const field = document.createElement('textarea');
        field.value = url;
        field.setAttribute('readonly', '');
        field.style.position = 'fixed';
        field.style.opacity = '0';
        document.body.appendChild(field);
        field.select();
        const copied = document.execCommand('copy');
        field.remove();
        if (!copied) throw new Error('copy failed');
      }
      setCopiedCourse(item.id);
      window.setTimeout(() => setCopiedCourse((current) => current === item.id ? null : current), 2000);
    } catch {
      setError('Não foi possível copiar o link.');
    }
  }
  useEffect(() => {
    loadCatalog().catch((failure) => setError(failure.message));
  }, []);

  function edit(value) {
    const available = new Set(catalog.graduations.map((grade) => String(grade.id)));
    setCourse(value.status === 'closed' ? value : {
      ...value,
      price_groups: value.price_groups.map((group) => ({
        ...group, graduation_ids: group.graduation_ids.filter((id) => available.has(String(id))),
      })),
    });
    setFile(null);
    setTab(value.status === 'closed' ? 3 : 0);
    setError('');
    setMessage('');
  }

  async function open(id) {
    setBusy(true);
    setError('');
    try {
      const data = await request(endpoint + '/' + id);
      edit(data.course);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function save(status) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const data = new FormData();
      data.set('course', JSON.stringify({
        ...course,
        status,
        allow_other_regions: Boolean(course.allow_other_regions),
        periods: course.periods.map((period) => ({ ...period, required: Boolean(period.required) })),
      }));
      if (file && status !== 'closed') data.set('program', file);
      const result = await request(endpoint + (course.id ? '/' + course.id : ''), {
        method: 'POST', headers: { 'X-CSRF-Token': csrf }, body: data,
      });
      setCourse(result.course);
      setFile(null);
      const updating = status === 'published' && course.status === 'published';
      setMessage(updating ? 'Alterações salvas.' : {
        published: 'Curso publicado.', closed: 'Curso encerrado.', draft: 'Rascunho salvo.',
      }[status]);
      if (status !== 'draft' && !updating) setTab(3);
      await loadCatalog();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const change = (key, value) => setCourse((old) => ({ ...old, [key]: value }));
  const field = (key, label, props = {}) => <TextField label={label} value={course[key] ?? ''}
    onChange={(event) => change(key, event.target.value)} {...props} />;
  const setPeriod = (index, value) => change('periods', replaceAt(course.periods, index, value));
  const disabled = busy || course?.status === 'closed';
  const eligibleGrades = new Set(course?.price_groups.flatMap((group) => group.graduation_ids.map(String)));
  const dateProps = { slotProps: { inputLabel: { shrink: true } } };

  return <Stack spacing={2}>
    {error && <Alert severity="error">{error}</Alert>}
    {message && <Alert severity="success">{message}</Alert>}
    {!catalog && !error && <CircularProgress aria-label="Carregando cursos" />}
    {catalog && !course && <>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, py: 1 }}>
        <Typography component="h1" variant="h4">Cursos</Typography>
        <Button variant="contained" sx={{ flexShrink: 0 }} onClick={() => edit(newCourse)}>Novo curso</Button>
      </Box>
      {catalog.courses.length === 0 && <Typography color="text.secondary">Nenhum curso cadastrado.</Typography>}
      {catalog.courses.map((item) => <Paper key={item.id} sx={{
        p: { xs: 2, sm: 2.5 },
        display: 'grid',
        gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) auto' },
        alignItems: 'center',
        gap: { xs: 1.5, sm: 3 },
      }}>
        <Box>
          <Typography fontWeight={700}>{item.name || 'Curso sem nome'}</Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, mt: 0.75 }}>
            <Typography variant="body2" color="text.secondary">
              {[item.region, date(item.starts_on)].filter(Boolean).join(' · ')}
            </Typography>
            <Chip label={statusNames[item.status]} size="small" />
          </Box>
        </Box>
        <Box sx={{
          display: 'flex', flexWrap: 'wrap', justifyContent: { xs: 'flex-start', sm: 'flex-end' }, gap: 1,
        }}>
          <Button disabled={busy} onClick={() => open(item.id)}>{item.status === 'closed' ? 'Ver' : 'Editar'}</Button>
          {item.slug && <>
            <Button onClick={() => copyCourseLink(item)}>{copiedCourse === item.id ? 'Link copiado' : 'Copiar link'}</Button>
            <Button component="a" href={'/cursos/' + item.slug}>Página pública</Button>
          </>}
        </Box>
      </Paper>)}
    </>}
    {course && <>
      <Button sx={{ alignSelf: 'start' }} disabled={busy} onClick={() => { setCourse(null); setMessage(''); setError(''); }}>Voltar à lista</Button>
      <Typography component="h1" variant="h4">{course.id ? course.name || 'Editar curso' : 'Novo curso'}</Typography>
      <Paper sx={{ p: { xs: 2, sm: 3 } }}>
        <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" allowScrollButtonsMobile aria-label="Editor do curso" sx={{ mb: 3 }}>
          {['Dados gerais', 'Preços', 'Programação', 'Revisão'].map((label, index) => <Tab
            key={label} label={label} id={'course-tab-' + index} aria-controls="course-editor-panel" disabled={disabled && index !== 3} />)}
        </Tabs>
        <Stack role="tabpanel" aria-labelledby={'course-tab-' + tab} id="course-editor-panel" spacing={2}>
          {tab === 0 && <>
            {field('name', 'Nome do curso', { disabled })}
            {field('region_id', 'Delegacia Regional responsável', { disabled, select: true, children: [
              <MenuItem key="" value="">Selecione</MenuItem>,
              ...catalog.regions.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>),
            ] })}
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              {field('starts_on', 'Data de início', { type: 'date', disabled, fullWidth: true, ...dateProps })}
              {field('ends_on', 'Data de término', { type: 'date', disabled, fullWidth: true, ...dateProps })}
            </Stack>
            {field('deadline', 'Prazo de inscrição (horário de Brasília)', { type: 'datetime-local', disabled, ...dateProps })}
            {field('seats', 'Vagas', { type: 'number', disabled, helperText: 'Deixe em branco se não houver limite.', slotProps: { htmlInput: { min: 1 } } })}
            <FormControlLabel label="Aceitar atletas de outras regiões" control={<Checkbox disabled={disabled} checked={Boolean(course.allow_other_regions)}
              onChange={(event) => change('allow_other_regions', event.target.checked)} />} />
            {field('requirements', 'Requisitos', { multiline: true, minRows: 2, disabled })}
            {!disabled && <Button component="label" variant="outlined" sx={{ alignSelf: 'start' }}>
              {file ? 'Substituir PDF selecionado' : 'Anexar programa em PDF'}
              <input hidden type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files[0] ?? null)} />
            </Button>}
            {file && <Typography variant="body2">{file.name}</Typography>}
          </>}
          {tab === 1 && <>
            <TextField select label="Conta para recebimento do curso" value={course.banking_id}
              disabled={disabled} onChange={(event) => change('banking_id', event.target.value)}>
              {catalog.banking_accounts.map((account) =>
                <MenuItem key={account.id} value={account.id}>{account.label}</MenuItem>)}
            </TextField>
            <PriceBoard groups={course.price_groups} grades={catalog.graduations}
              disabled={disabled} onChange={(groups) => change('price_groups', groups)} />
          </>}
          {tab === 2 && <>
            <Typography color="text.secondary">
              Para usar locais diferentes no mesmo horário, adicione uma atividade por local dentro do período e selecione as graduações de cada uma.
            </Typography>
            {eligibleGrades.size === 0 && <Alert severity="info">
              Inclua as graduações na aba Preços para poder selecioná-las nas atividades.
            </Alert>}
            {course.periods.map((period, index) => <PeriodEditor key={index} period={period} grades={[...catalog.graduations, ...course.prices?.filter((price) => !catalog.graduations.some((grade) =>
                String(grade.id) === String(price.graduation_id))).map((price) => ({ id: price.graduation_id, name: price.name })) ?? []]}
              eligibleGrades={eligibleGrades} disabled={disabled}
              onChange={(value) => setPeriod(index, value)} onRemove={() => change('periods', removeAt(course.periods, index))} />)}
            <Button disabled={disabled} sx={{ alignSelf: 'start' }} onClick={() => change('periods', [...course.periods, newPeriod()])}>Adicionar período</Button>
          </>}
          {tab === 3 && <>
            <CourseSummary course={{
              ...course,
              region: catalog.regions.find((item) => String(item.id) === String(course.region_id))?.name,
              periods: course.periods.map((period) => ({ ...period, activities: period.activities.map((activity) => ({
                ...activity, graduations: catalog.graduations.filter((grade) => activity.graduation_ids.map(String).includes(String(grade.id))),
              })) })),
            }} grades={catalog.graduations} programUrl={course.has_program ? endpoint + '/' + course.id + '/program' : ''} />
          </>}
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 3 }}>
          {course.status === 'draft' && <Button disabled={busy} variant="outlined" onClick={() => save('draft')}>Salvar rascunho</Button>}
          {course.status === 'draft' && tab === 3 && <Button disabled={busy} variant="contained"
            onClick={() => save('published')}>Publicar</Button>}
          {course.status === 'published' && <Button disabled={busy} variant="contained"
            onClick={() => save('published')}>Salvar alterações</Button>}
          {!disabled && course.status === 'published' && tab === 3 && <Button color="error" onClick={() => {
            if (window.confirm('Encerrar este curso? A página pública continuará disponível. Mudanças pendentes no editor serão descartadas.')) save('closed');
          }}>Encerrar curso</Button>}
        </Stack>
      </Paper>
    </>}
  </Stack>;
}

function GraduationSelect({ grades, value, onChange, unavailable = new Set(), ...props }) {
  const selectAll = 'all';
  const availableIds = grades.map((grade) => String(grade.id)).filter((id) => !unavailable.has(id));
  const allSelected = availableIds.length === value.length && availableIds.every((id) => value.includes(id));

  return <TextField select {...props} value={value} slotProps={{ select: { multiple: true } }}
    onChange={(event) => {
      const selected = event.target.value;
      onChange(selected.includes(selectAll) ? availableIds : selected);
    }}>
    <MenuItem value={selectAll} disabled={!availableIds.length || allSelected}>Selecionar todas</MenuItem>
    {grades.map((grade) => <MenuItem key={grade.id} value={String(grade.id)}
      disabled={unavailable.has(String(grade.id)) && !value.includes(String(grade.id))}>{grade.name}</MenuItem>)}
  </TextField>;
}

function PriceBoard({ groups, grades, disabled, onChange }) {
  const columns = groups.length ? groups : [newPriceGroup()];

  return <Stack spacing={2}>
    <Box sx={{ display: 'flex', gap: 2, overflowX: 'auto', pb: 1 }}>
      {columns.map((group, index) => {
        const assignedElsewhere = new Set(columns.flatMap((other, position) =>
          position === index ? [] : other.graduation_ids.map(String)));
        return <Paper key={index} variant="outlined"
          sx={{ flex: '1 0 240px', maxWidth: 320, p: 2, bgcolor: 'action.hover' }}>
          <Stack spacing={2}>
            <Typography component="h2" variant="subtitle1" fontWeight={700}>{groupName(group, index)}</Typography>
            <TextField label="Nome do grupo" placeholder="Ex.: Faixas coloridas" value={group.name}
              required={group.graduation_ids.length > 0}
              helperText={group.graduation_ids.length ? 'Será exibido aos participantes.' : 'Adicione graduações para ativar este grupo.'}
              disabled={disabled} inputProps={{ maxLength: 120 }}
              onChange={(event) => onChange(replaceAt(columns, index, { ...group, name: event.target.value }))} />
            <GraduationSelect label="Graduações" disabled={disabled} grades={grades}
              value={group.graduation_ids.map(String)} unavailable={assignedElsewhere}
              onChange={(ids) => onChange(replaceAt(columns, index, { ...group, graduation_ids: ids }))} />
            <PriceInput price={group} disabled={disabled}
              onChange={(value) => onChange(replaceAt(columns, index, { ...group, amount_cents: value }))} />
            {columns.length > 1 && <Button color="error" disabled={disabled}
              onClick={() => onChange(removeAt(columns, index))}>Remover grupo</Button>}
          </Stack>
        </Paper>;
      })}
    </Box>
    <Button variant="outlined" disabled={disabled || columns.length >= 100} sx={{ alignSelf: 'start' }}
      onClick={() => onChange([...columns, newPriceGroup()])}>Adicionar grupo</Button>
  </Stack>;
}

function PriceInput({ price, disabled, onChange }) {
  const amount = price.amount_cents;
  const formatted = amount === '' || amount === null ? '' : (Number(amount) / 100).toFixed(2).replace('.', ',');
  return <TextField label="Valor (R$)" disabled={disabled} value={formatted}
    slotProps={{ htmlInput: { inputMode: 'numeric' } }}
    onChange={(event) => {
      const digits = event.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
      if (digits.length <= 9) onChange(digits === '' ? '' : Number(digits));
    }} />;
}

function PeriodEditor({ period, grades, eligibleGrades, disabled, onChange, onRemove }) {
  const fields = (row, change, key, label, type = 'text') => <TextField
    label={label} type={type} value={row[key] ?? ''} disabled={disabled}
    onChange={(event) => change({ ...row, [key]: event.target.value })}
    slotProps={type === 'text' ? undefined : { inputLabel: { shrink: true } }} />;
  return <Paper variant="outlined" sx={{ p: 2 }}>
    <Stack spacing={2}>
      {fields(period, onChange, 'label', 'Nome do período')}
      {fields(period, onChange, 'event_date', 'Data do período', 'date')}
      <FormControlLabel label="Presença obrigatória no período" control={<Checkbox disabled={disabled} checked={Boolean(period.required)}
        onChange={(event) => onChange({ ...period, required: event.target.checked })} />} />
      {period.activities.map((activity, index) => {
        const change = (value) => onChange({ ...period, activities: replaceAt(period.activities, index, value) });
        const selectedIds = activity.graduation_ids.map(String);
        const hasIneligible = selectedIds.some((id) => !eligibleGrades.has(id));
        return <Stack key={index} spacing={2} sx={{ borderLeft: 2, borderColor: 'divider', pl: 2 }}>
          {fields(activity, change, 'title', 'Título da atividade')}
          {fields(activity, change, 'location', 'Local')}
          <TextField label="Link do Google Maps (opcional)" type="url" value={activity.maps_url ?? ''} disabled={disabled}
            helperText="Cole o link gerado pela opção Compartilhar no Google Maps."
            onChange={(event) => change({ ...activity, maps_url: event.target.value.trim() })}
            slotProps={{ htmlInput: { maxLength: 2048 } }} />
          <TextField label="Link para incorporar mapa (opcional)" type="url" value={activity.maps_embed_url ?? ''} disabled={disabled}
            helperText="No Google Maps, use Compartilhar → Incorporar mapa e cole aqui o endereço do iframe, não o código HTML."
            onChange={(event) => change({ ...activity, maps_embed_url: event.target.value.trim() })}
            slotProps={{ htmlInput: { maxLength: 2048 } }} />
          {fields(activity, change, 'instructor', 'Ministrante')}
          <Stack direction="row" spacing={2}>
            {fields(activity, change, 'starts_at', 'Início', 'time')}
            {fields(activity, change, 'ends_at', 'Término', 'time')}
          </Stack>
          <GraduationSelect label="Graduações da atividade" disabled={disabled || (!eligibleGrades.size && !selectedIds.length)}
            value={selectedIds} error={hasIneligible}
            grades={grades.filter((grade) => eligibleGrades.has(String(grade.id)) || selectedIds.includes(String(grade.id)))}
            unavailable={new Set(selectedIds.filter((id) => !eligibleGrades.has(id)))}
            helperText={hasIneligible
              ? 'Remova as graduações fora dos grupos de preço ou inclua-as na aba Preços.'
              : 'Sem seleção, a atividade vale para todas as graduações elegíveis.'}
            onChange={(ids) => change({ ...activity, graduation_ids: ids })} />
          <Button disabled={disabled} sx={{ alignSelf: 'start' }} onClick={() => onChange({
            ...period, activities: removeAt(period.activities, index),
          })}>Remover atividade</Button>
        </Stack>;
      })}
      <Stack direction="row" spacing={1}>
        <Button disabled={disabled} onClick={() => onChange({ ...period, activities: [...period.activities, newActivity()] })}>Adicionar atividade</Button>
        <Button disabled={disabled} color="error" onClick={onRemove}>Remover período</Button>
      </Stack>
    </Stack>
  </Paper>;
}
