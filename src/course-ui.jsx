import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, Container, FormControlLabel,
  MenuItem, Paper, Stack, Tab, Tabs, TextField, Typography,
} from '@mui/material';

const statusNames = { draft: 'Rascunho', published: 'Publicado', closed: 'Encerrado' };
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (value) => value ? value.slice(0, 10).split('-').reverse().join('/') : '';
const newCourse = {
  name: '', region_id: '', starts_on: '', ends_on: '', deadline: '', seats: '',
  allow_other_regions: false, requirements: '', contact_name: '', contact_email: '',
  contact_phone: '', status: 'draft', prices: [], periods: [],
};
const newPeriod = () => ({ label: '', event_date: '', required: false, activities: [] });
const newActivity = () => ({ title: '', instructor: '', location: '', starts_at: '', ends_at: '', graduation_ids: [] });
const replaceAt = (rows, index, row) => rows.map((old, position) => position === index ? row : old);
const removeAt = (rows, index) => rows.filter((_, position) => position !== index);

async function request(path, options) {
  const response = await fetch(path, options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Não foi possível concluir a operação.');
  return body;
}

function CourseSummary({ course, programUrl }) {
  return <Stack spacing={2}>
    <Box>
      <Chip label={statusNames[course.status]} size="small" />
      <Typography component="h1" variant="h4" sx={{ mt: 1 }}>{course.name || 'Curso sem nome'}</Typography>
      {course.region && <Typography color="text.secondary">{course.region}</Typography>}
    </Box>
    {course.starts_on && <Typography>Data do curso {date(course.starts_on)}{course.ends_on && course.starts_on !== course.ends_on
      ? ' a ' + date(course.ends_on) : ''}</Typography>}
    {course.deadline && <Typography>Prazo de inscrição {date(course.deadline)} às {course.deadline.slice(11)} (horário de Brasília)</Typography>}
    <Typography>{course.seats ? `${course.seats} vagas` : 'Sem limite de vagas definido'}</Typography>
    <Typography>{course.allow_other_regions ? 'Aceita atletas de outras regiões.' : 'Inscrição restrita à região responsável.'}</Typography>
    {course.requirements && <Typography sx={{ whiteSpace: 'pre-wrap' }}>{course.requirements}</Typography>}
    {course.contact_name && <Typography>Contato · {[course.contact_name, course.contact_email, course.contact_phone].filter(Boolean).join(' · ')}</Typography>}
    {programUrl && <Button component="a" href={programUrl} variant="outlined" sx={{ alignSelf: 'start' }}>Baixar programa em PDF</Button>}
    <Typography component="h2" variant="h6">Preços por graduação</Typography>
    {course.prices.map((price, index) => <Typography key={index}>
      {price.name || 'Graduação a definir'} · {price.amount_cents === null || price.amount_cents === '' ? 'A definir' : Number(price.amount_cents) === 0 ? 'Gratuito' : currency.format(price.amount_cents / 100)}
    </Typography>)}
    <Typography component="h2" variant="h6">Programação</Typography>
    {course.periods.map((period, index) => <Box key={period.id ?? index}>
      <Typography fontWeight={700}>{[date(period.event_date), period.label].filter(Boolean).join(' · ')}</Typography>
      {Boolean(period.required) && <Typography variant="body2">Período obrigatório</Typography>}
      {period.activities.map((activity, position) => <Box key={activity.id ?? position} sx={{ mt: 1, pl: 2, borderLeft: 2, borderColor: 'divider' }}>
        <Typography fontWeight={600}>{[activity.starts_at, activity.ends_at].filter(Boolean).join('–')} {activity.title}</Typography>
        <Typography variant="body2">{[activity.location, activity.instructor].filter(Boolean).join(' · ')}</Typography>
        <Typography variant="body2">{activity.graduations?.map((grade) => grade.name).join(', ') || 'Todas as graduações elegíveis'}</Typography>
      </Box>)}
    </Box>)}
  </Stack>;
}

export function PublicCourse() {
  const [course, setCourse] = useState(null);
  const [error, setError] = useState('');
  const slug = location.pathname.split('/').pop();
  useEffect(() => {
    request('/api/courses/' + slug).then((data) => {
      setCourse(data.course);
      document.title = data.course.name + ' · Cursos FPRJ';
    }).catch((failure) => setError(failure.message));
  }, [slug]);

  return <Container component="main" maxWidth="md" sx={{ py: 5 }}>
    <Typography color="primary" fontWeight={700} sx={{ mb: 2 }}>Cursos FPRJ</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    {!error && !course && <CircularProgress aria-label="Carregando curso" />}
    {course && <Paper sx={{ p: { xs: 3, md: 5 } }}>
      <Alert severity="info" sx={{ mb: 3 }}>{course.status === 'closed' ? 'Curso encerrado.' : 'Inscrições ainda indisponíveis.'}</Alert>
      <CourseSummary course={course} programUrl={course.has_program ? '/api/courses/' + slug + '/program' : ''} />
    </Paper>}
  </Container>;
}

export function Courses({ csrf }) {
  const [catalog, setCatalog] = useState(null);
  const [course, setCourse] = useState(null);
  const [tab, setTab] = useState(0);
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const endpoint = '/api/admin/courses';

  async function loadCatalog() {
    setCatalog(await request(endpoint));
  }
  useEffect(() => {
    loadCatalog().catch((failure) => setError(failure.message));
  }, []);

  function edit(value) {
    setCourse(value);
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
      if (file) data.set('program', file);
      const result = await request(endpoint + (course.id ? '/' + course.id : ''), {
        method: 'POST', headers: { 'X-CSRF-Token': csrf }, body: data,
      });
      setCourse(result.course);
      setFile(null);
      setMessage(status === 'published' ? 'Curso publicado.' : status === 'closed' ? 'Curso encerrado.' : 'Rascunho salvo.');
      if (status !== 'draft') setTab(3);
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
  const dateProps = { slotProps: { inputLabel: { shrink: true } } };

  return <Stack spacing={2}>
    {error && <Alert severity="error">{error}</Alert>}
    {message && <Alert severity="success">{message}</Alert>}
    {!catalog && !error && <CircularProgress aria-label="Carregando cursos" />}
    {catalog && !course && <>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography component="h1" variant="h4">Cursos</Typography>
        <Button variant="contained" onClick={() => edit(newCourse)}>Novo curso</Button>
      </Stack>
      {catalog.courses.length === 0 && <Typography color="text.secondary">Nenhum curso cadastrado.</Typography>}
      {catalog.courses.map((item) => <Paper key={item.id} sx={{ p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
          <Box>
            <Typography fontWeight={700}>{item.name || 'Curso sem nome'}</Typography>
            <Typography color="text.secondary">{[item.region, date(item.starts_on)].filter(Boolean).join(' · ')}</Typography>
            <Chip label={statusNames[item.status]} size="small" sx={{ mt: 1 }} />
          </Box>
          <Stack direction="row" alignItems="center">
            <Button disabled={busy} onClick={() => open(item.id)}>{item.status === 'closed' ? 'Ver' : 'Editar'}</Button>
            {item.slug && <Button component="a" href={'/cursos/' + item.slug}>Página pública</Button>}
          </Stack>
        </Stack>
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
            {field('region_id', 'Região responsável', { disabled, select: true, children: [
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
            {field('contact_name', 'Responsável', { disabled })}
            {field('contact_email', 'E-mail de contato', { type: 'email', disabled })}
            {field('contact_phone', 'Telefone de contato', { type: 'tel', disabled })}
          </>}
          {tab === 1 && <>
            <Typography color="text.secondary">Adicione cada graduação elegível. Use 0,00 para gratuidade.</Typography>
            {course.prices.map((price, index) => <Stack key={index} direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField select fullWidth label="Graduação" value={price.graduation_id} disabled={disabled}
                onChange={(event) => change('prices', replaceAt(course.prices, index, { ...price, graduation_id: event.target.value }))}>
                <MenuItem value="">Selecione</MenuItem>
                {catalog.graduations.map((grade) => <MenuItem key={grade.id} value={grade.id}>{grade.name}</MenuItem>)}
              </TextField>
              <PriceInput price={price} disabled={disabled} onChange={(value) => change('prices', replaceAt(course.prices, index, { ...price, amount_cents: value }))} />
              <Button disabled={disabled} onClick={() => change('prices', removeAt(course.prices, index))}>Remover</Button>
            </Stack>)}
            <Button disabled={disabled} sx={{ alignSelf: 'start' }} onClick={() => change('prices', [...course.prices, { graduation_id: '', amount_cents: '' }])}>Adicionar graduação</Button>
          </>}
          {tab === 2 && <>
            {course.periods.map((period, index) => <PeriodEditor key={index} period={period} grades={catalog.graduations} disabled={disabled}
              onChange={(value) => setPeriod(index, value)} onRemove={() => change('periods', removeAt(course.periods, index))} />)}
            <Button disabled={disabled} sx={{ alignSelf: 'start' }} onClick={() => change('periods', [...course.periods, newPeriod()])}>Adicionar período</Button>
          </>}
          {tab === 3 && <>
            <CourseSummary course={{
              ...course,
              region: catalog.regions.find((item) => String(item.id) === String(course.region_id))?.name,
              prices: course.prices.map((price) => ({ ...price, name: catalog.graduations.find((grade) => String(grade.id) === String(price.graduation_id))?.name })),
              periods: course.periods.map((period) => ({ ...period, activities: period.activities.map((activity) => ({
                ...activity, graduations: catalog.graduations.filter((grade) => activity.graduation_ids.map(String).includes(String(grade.id))),
              })) })),
            }} programUrl={course.has_program ? endpoint + '/' + course.id + '/program' : ''} />
            {!disabled && <Button component="label" variant="outlined" sx={{ alignSelf: 'start' }}>
              {file ? 'Substituir PDF selecionado' : 'Anexar programa em PDF'}
              <input hidden type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files[0] ?? null)} />
            </Button>}
            {file && <Typography variant="body2">{file.name}</Typography>}
          </>}
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 3 }}>
          {course.status === 'draft' && <Button disabled={busy} variant="outlined" onClick={() => save('draft')}>Salvar rascunho</Button>}
          {!disabled && tab === 3 && <Button variant="contained" onClick={() => save('published')}>{course.status === 'draft' ? 'Publicar' : 'Salvar alterações'}</Button>}
          {!disabled && course.status === 'published' && tab === 3 && <Button color="error" onClick={() => {
            if (window.confirm('Encerrar este curso? A página pública continuará disponível. Mudanças pendentes no editor serão descartadas.')) save('closed');
          }}>Encerrar curso</Button>}
          {course.slug && <Button component="a" href={'/cursos/' + course.slug}>Página pública</Button>}
        </Stack>
      </Paper>
    </>}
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

function PeriodEditor({ period, grades, disabled, onChange, onRemove }) {
  const fields = (row, change, key, label, type = 'text') => <TextField
    label={label} type={type} value={row[key] ?? ''} disabled={disabled}
    onChange={(event) => change({ ...row, [key]: event.target.value })}
    slotProps={type === 'text' ? undefined : { inputLabel: { shrink: true } }} />;
  return <Paper variant="outlined" sx={{ p: 2 }}>
    <Stack spacing={2}>
      {fields(period, onChange, 'label', 'Nome do período')}
      {fields(period, onChange, 'event_date', 'Data do período', 'date')}
      <FormControlLabel label="Presença obrigatória" control={<Checkbox disabled={disabled} checked={Boolean(period.required)}
        onChange={(event) => onChange({ ...period, required: event.target.checked })} />} />
      {period.activities.map((activity, index) => {
        const change = (value) => onChange({ ...period, activities: replaceAt(period.activities, index, value) });
        return <Stack key={index} spacing={2} sx={{ borderLeft: 2, borderColor: 'divider', pl: 2 }}>
          {fields(activity, change, 'title', 'Título da atividade')}
          {fields(activity, change, 'location', 'Local')}
          {fields(activity, change, 'instructor', 'Ministrante')}
          <Stack direction="row" spacing={2}>
            {fields(activity, change, 'starts_at', 'Início', 'time')}
            {fields(activity, change, 'ends_at', 'Término', 'time')}
          </Stack>
          <TextField select label="Graduações específicas" disabled={disabled} value={activity.graduation_ids.map(String)}
            helperText="Sem seleção, a atividade é comum a todas as graduações elegíveis."
            onChange={(event) => change({ ...activity, graduation_ids: event.target.value })}
            slotProps={{ select: { multiple: true } }}>
            {grades.map((grade) => <MenuItem key={grade.id} value={String(grade.id)}>{grade.name}</MenuItem>)}
          </TextField>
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
