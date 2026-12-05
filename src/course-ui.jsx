import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, CircularProgress, Container, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  MenuItem, Paper, Stack, Tab, Tabs, TextField, Typography,
} from '@mui/material';

const statusNames = { draft: 'Rascunho', published: 'Publicado', closed: 'Encerrado' };
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const date = (value) => value ? value.slice(0, 10).split('-').reverse().join('/') : '';
const newPriceGroup = () => ({ name: '', amount_cents: '', graduation_ids: [] });
const newCourse = {
  name: '', region_id: '', starts_on: '', ends_on: '', deadline: '', seats: '',
  allow_other_regions: false, requirements: '', status: 'draft', price_groups: [newPriceGroup()], periods: [],
};
const groupName = (group, index) => group.name.trim() || 'Grupo ' + (index + 1);
const newPeriod = () => ({ label: '', event_date: '', required: false, activities: [] });
const newActivity = () => ({ title: '', instructor: '', location: '', maps_url: '', starts_at: '', ends_at: '', graduation_ids: [] });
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
    <Typography>{course.allow_other_regions ? 'Aceita atletas de outras regiões.' : 'Inscrição restrita à região responsável.'}</Typography>
    {course.requirements && <Typography sx={{ whiteSpace: 'pre-wrap' }}>{course.requirements}</Typography>}
    {programUrl && <Button component="a" href={programUrl} variant="outlined" sx={{ alignSelf: 'start' }}>Baixar programa em PDF</Button>}
    <Typography component="h2" variant="h6">Preços por grupo</Typography>
    {course.price_groups.map((group, index) => group.graduation_ids.length > 0 && <Box key={index}>
      <Typography fontWeight={700}>{groupName(group, index)} · {group.amount_cents === null || group.amount_cents === ''
        ? 'A definir' : Number(group.amount_cents) === 0 ? 'Gratuito' : currency.format(group.amount_cents / 100)}</Typography>
      <Typography variant="body2">{grades.filter((grade) =>
        group.graduation_ids.map(String).includes(String(grade.graduation_id ?? grade.id))
      ).map((grade) => grade.name).join(', ')}</Typography>
    </Box>)}
    <CourseSchedule periods={course.periods} />
  </Stack>;
}

function CourseSchedule({ periods }) {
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
  useEffect(() => {
    request(apiPath).then((result) => {
      setData(result);
      document.title = (receiptPage ? 'Comprovante · ' + result.receipt.course_name
        : (enrollmentPage ? 'Inscrição · ' : '') + result.course.name) + ' · Cursos FPRJ';
    }).catch((failure) => setError(failure.message));
  }, [apiPath, enrollmentPage, receiptPage]);

  const course = data?.course;
  const receipt = data?.receipt;
  return <Container component="main" maxWidth={enrollmentPage ? 'sm' : 'md'} sx={{ py: 5 }}>
    <Typography color="primary" fontWeight={700} sx={{ mb: 2 }}>Cursos FPRJ</Typography>
    {enrollmentPage && <Button href={coursePath} sx={{ mb: 2 }}>Voltar ao curso</Button>}
    {error && <Alert severity="error">{error}</Alert>}
    {!error && !data && <CircularProgress aria-label="Carregando página" />}
    {data && <Paper sx={{ p: { xs: 3, md: 5 } }}>
      {receiptPage ? <Stack spacing={2}>
        <Typography component="h1" variant="h4">Comprovante de inscrição</Typography>
        <Alert severity="success">Inscrição registrada. Protocolo {receipt.id}.</Alert>
        <Typography fontWeight={700}>{receipt.course_name}</Typography>
        <Typography>{receipt.athlete_name} · {receipt.academy} · {receipt.graduation}</Typography>
        <Typography>{Number(receipt.amount_cents) === 0 ? 'Gratuito' : currency.format(receipt.amount_cents / 100)}</Typography>
      </Stack> : enrollmentPage ? <Stack spacing={2}>
        <Typography component="h1" variant="h4">Inscrição</Typography>
        <Typography>{course.name}</Typography>
        {data.accepting ? <EnrollmentForm slug={slug} csrf={data.csrf} /> :
          <Alert severity="info">Inscrições indisponíveis.</Alert>}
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

function EnrollmentForm({ slug, csrf }) {
  const [identifier, setIdentifier] = useState('');
  const [options, setOptions] = useState(null);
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
        setOptions(result);
        setIdentifier('');
      } else {
        location.assign('/cursos/' + slug + '/inscricao/comprovante');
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
      <Typography variant="body2">E-mail {Number(options.athlete.has_email) ? 'cadastrado' : 'ausente'} · Telefone {Number(options.athlete.has_phone) ? 'cadastrado' : 'ausente'}</Typography>
      <Typography fontWeight={700}>{Number(options.amount_cents) === 0 ? 'Gratuito' : currency.format(options.amount_cents / 100)}</Typography>
      <Typography color="text.secondary">Se algum dado estiver incorreto, solicite a atualização à Federação antes de confirmar.</Typography>
      {options.periods.length > 0 ? <CourseSchedule periods={options.periods} /> :
        <Alert severity="info">Ainda não há atividades programadas para sua graduação.</Alert>}
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <Button disabled={busy} variant="contained" onClick={() => submit('confirm', { token: options.token })}>Confirmar inscrição</Button>
        <Button disabled={busy} onClick={() => { setOptions(null); setError(''); }}>Nova consulta</Button>
      </Stack>
    </> : <Stack component="form" spacing={2} onSubmit={(event) => {
      event.preventDefault();
      submit('lookup', { identifier });
    }}>
      <TextField required label="Registro FPRJ ou CPF" value={identifier}
        disabled={busy} onChange={(event) => setIdentifier(event.target.value)}
        helperText="Registro com 5 dígitos ou CPF com 11 dígitos."
        slotProps={{ htmlInput: { maxLength: 20, inputMode: 'numeric' } }} />
      <Button type="submit" disabled={busy || !identifier.trim()} sx={{ alignSelf: 'start' }} variant="contained">Buscar cadastro</Button>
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
  const endpoint = '/api/admin/courses';

  async function loadCatalog() {
    setCatalog(await request(endpoint));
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
  const eligibleGrades = new Set(course?.price_groups.flatMap((group) => group.graduation_ids.map(String)));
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
            {!disabled && <Button component="label" variant="outlined" sx={{ alignSelf: 'start' }}>
              {file ? 'Substituir PDF selecionado' : 'Anexar programa em PDF'}
              <input hidden type="file" accept="application/pdf,.pdf" onChange={(event) => setFile(event.target.files[0] ?? null)} />
            </Button>}
            {file && <Typography variant="body2">{file.name}</Typography>}
          </>}
          {tab === 1 && <PriceBoard groups={course.price_groups} grades={catalog.graduations} disabled={disabled}
            onChange={(groups) => change('price_groups', groups)} />}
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
