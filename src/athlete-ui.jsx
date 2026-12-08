import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Pagination, Paper, Stack, Switch, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
  Tooltip,
} from '@mui/material';

const endpoint = '/api/admin/athletes';

export function Athletes({ csrf }) {
  const [tab, setTab] = useState('list');
  return <Stack spacing={2}>
    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
      <Typography component="h1" variant="h4">Atletas</Typography>
      <Button variant="outlined" onClick={() => setTab(tab === 'list' ? 'import' : 'list')}>
        {tab === 'list' ? 'Importar cadastro' : 'Voltar à lista'}
      </Button>
    </Stack>
    {tab === 'list' ? <AthleteList csrf={csrf} /> : <AthleteImport csrf={csrf} />}
  </Stack>;
}

function AthleteList({ csrf }) {
  const [region, setRegion] = useState('');
  const [graduation, setGraduation] = useState('');
  const [institution, setInstitution] = useState('');
  const [name, setName] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ region, graduation, institution, page, name });
    setLoading(true);
    setError('');
    fetch(endpoint + '?' + query, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [region, graduation, institution, page, name, refresh]);

  return <Stack spacing={2} aria-busy={loading}>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
      <TextField fullWidth label="Buscar atleta por nome" value={name} disabled={!result} onChange={(event) => {
        setName(event.target.value);
        setPage(1);
      }} helperText="Digite ao menos 2 letras do nome." />
      <TextField select fullWidth label="Delegacia Regional" value={region} disabled={!result} onChange={(event) => {
        setRegion(event.target.value);
        setPage(1);
      }}>
        <MenuItem value="">Todas as regionais</MenuItem>
        {result?.regions.map((item) => <MenuItem key={item.id} value={String(item.id)}>{item.name}</MenuItem>)}
      </TextField>
      <TextField select fullWidth label="Graduação" value={graduation} disabled={!result} onChange={(event) => {
        setGraduation(event.target.value);
        setPage(1);
      }}>
        <MenuItem value="">Todas as graduações</MenuItem>
        {result?.graduations.map((item) => <MenuItem key={item.id} value={String(item.id)}>{item.name}</MenuItem>)}
      </TextField>
      <TextField select fullWidth label="Academia" value={institution} disabled={!result} onChange={(event) => {
        setInstitution(event.target.value);
        setPage(1);
      }}>
        <MenuItem value="">Todas as academias</MenuItem>
        {result?.institutions.map((item) => <MenuItem key={item.id} value={String(item.id)}>{item.name}</MenuItem>)}
      </TextField>
    </Stack>
    {error && <Alert severity="error">{error}</Alert>}
    {loading && <Typography role="status">Carregando atletas…</Typography>}
    {!loading && !error && result && <>
      <Typography variant="body2">{result.total === 1 ? '1 atleta' : result.total + ' atletas'}</Typography>
      {result.athletes.length === 0 ? <Alert severity="info">Nenhum atleta encontrado.</Alert> :
        <TableContainer component={Paper}>
          <Table size="small" aria-label="Atletas cadastrados">
            <TableHead><TableRow>
              {['Registro FPRJ', 'Nome', 'Academia', 'Delegacia Regional', 'Graduação', 'Ações'].map((label) =>
                <TableCell key={label} scope="col">{label}</TableCell>)}
            </TableRow></TableHead>
            <TableBody>
              {result.athletes.map((athlete) => <TableRow key={athlete.registration}>
                <TableCell>{athlete.registration}</TableCell>
                <TableCell component="th" scope="row">
                  <Stack direction="row" spacing={0.75} alignItems="center">
                    <span>{athlete.name}</span>
                    {Number(athlete.is_institution_responsible) === 1 && <Tooltip title="Responsável pela instituição">
                      <span role="img" aria-label="Responsável pela instituição" style={{ lineHeight: 1 }}>🏆</span>
                    </Tooltip>}
                  </Stack>
                </TableCell>
                <TableCell>{athlete.academy}</TableCell>
                <TableCell>{athlete.region}</TableCell>
                <TableCell>{athlete.graduation}</TableCell>
                <TableCell><Button size="small" sx={{ whiteSpace: 'nowrap' }} onClick={() => setSelected(athlete.registration)}
                  aria-label={'Ver dados de ' + athlete.name}>Ver dados</Button></TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>}
      {result.pages > 1 && <Pagination count={result.pages} page={result.page}
        getItemAriaLabel={(type, number) => type === 'page' ? 'Página ' + number : type === 'next' ? 'Próxima página' : 'Página anterior'}
        onChange={(_, number) => setPage(number)} />}
    </>}
    {selected && <AthleteDetails registration={selected} csrf={csrf} institutions={result.institutions} graduations={result.graduations}
      onSaved={() => { setSelected(null); setRefresh((value) => value + 1); }}
      onClose={() => setSelected(null)} />}
  </Stack>;
}

function AthleteDetails({ registration, csrf, institutions, graduations, onSaved, onClose }) {
  const [athlete, setAthlete] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ registration });
    fetch(endpoint + '?' + query, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) setAthlete(data.athlete);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    return () => controller.abort();
  }, [registration]);

  async function saveValues(values, closeAfterSave = true) {
    setSaving(true);
    setError('');
    try {
      const query = new URLSearchParams({ registration });
      const response = await fetch(endpoint + '?' + query, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(values),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (closeAfterSave) onSaved();
      else setAthlete(data.athlete);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    await saveValues(draft);
  }

  function toggleResponsible(event) {
    const updated = { ...(draft ?? athlete), is_institution_responsible: event.target.checked };
    if (draft) {
      setDraft(updated);
      return;
    }
    void saveValues(updated, false);
  }

  function change(key, value) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  const fields = athlete && [
    ['Registro FPRJ', athlete.registration], ['CPF', athlete.cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')],
    ['Academia', athlete.academy], ['Delegacia Regional', athlete.region],
    ['Graduação', athlete.graduation], ['Telefone', athlete.phone], ['E-mail', athlete.email],
    ['Data de nascimento', athlete.birth_date],
    ['Responsável pela instituição', athlete.is_institution_responsible ? 'Sim' : 'Não'],
  ];

  return <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="sm" aria-labelledby="athlete-detail-title">
    <DialogTitle id="athlete-detail-title" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
      <span>{draft ? 'Editar atleta' : athlete?.name ?? 'Dados do atleta'}</span>
      {athlete && <FormControlLabel sx={{ mr: 0, whiteSpace: 'nowrap' }}
        control={<Switch checked={((draft ?? athlete).is_institution_responsible === true || Number((draft ?? athlete).is_institution_responsible) === 1)}
          disabled={saving} onChange={toggleResponsible} size="small" />}
        label="Responsável" />}
    </DialogTitle>
    <DialogContent dividers>
      {error && <Alert severity="error">{error}</Alert>}
      {!athlete && !error && <Typography role="status">Carregando dados…</Typography>}
      {draft && <Stack component="form" id="athlete-edit-form" spacing={2} onSubmit={save} sx={{ pt: 1 }}>
        {[
          ['name', 'Nome', 160], ['registration', 'Registro FPRJ', 5], ['cpf', 'CPF', 20],
          ['phone', 'Telefone', 40, 'tel'], ['email', 'E-mail', 254, 'email'],
          ['birth_date', 'Data de nascimento', 10, 'date'],
        ].map(([key, label, maxLength, type]) => <TextField key={key} label={label} type={type} value={draft[key] ?? ''}
          required={!['phone', 'email', 'birth_date'].includes(key)} disabled={saving}
          helperText={key === 'registration' ? 'Informe 5 dígitos numéricos.' : undefined}
          slotProps={{ htmlInput: { maxLength, inputMode: ['cpf', 'registration'].includes(key) ? 'numeric' : undefined,
            pattern: key === 'registration' ? '[0-9]{5}' : undefined } }}
          onChange={(event) => change(key, event.target.value)} />)}
        <TextField select required label="Entidade" value={String(draft.institution_id)} disabled={saving}
          onChange={(event) => {
            const institution = institutions.find((item) => String(item.id) === event.target.value);
            setDraft((current) => ({ ...current, institution_id: event.target.value,
              academy: institution?.name ?? '', region: institution?.region ?? '' }));
          }}>
          {institutions.map((item) => <MenuItem key={item.id} value={String(item.id)}>{item.name}</MenuItem>)}
        </TextField>
        <TextField label="Delegacia Regional da entidade" value={draft.region} disabled />
        <TextField select required label="Graduação" value={String(draft.graduation_id)} disabled={saving}
          onChange={(event) => change('graduation_id', event.target.value)}>
          {graduations.map((item) => <MenuItem key={item.id} value={String(item.id)}>{item.name}</MenuItem>)}
        </TextField>
      </Stack>}
      {!draft && fields && <Box component="dl" sx={{ m: 0, display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
        {fields.map(([label, value]) => <Box key={label} sx={{ overflowWrap: 'anywhere' }}>
          <Typography component="dt" variant="body2" color="text.secondary">{label}</Typography>
          <Typography component="dd" sx={{ m: 0 }}>{value || 'Não informado'}</Typography>
        </Box>)}
      </Box>}
    </DialogContent>
    <DialogActions>
      {draft ? <>
        <Button disabled={saving} onClick={() => { setDraft(null); setError(''); }}>Cancelar</Button>
        <Button key="save-athlete" type="submit" form="athlete-edit-form" variant="contained" disabled={saving}>Salvar alterações</Button>
      </> : <>
        <Button onClick={onClose}>Fechar</Button>
        {athlete && <Button key="edit-athlete" type="button" variant="contained" onClick={(event) => {
          event.preventDefault();
          setDraft(athlete);
        }}>Editar</Button>}
      </>}
    </DialogActions>
  </Dialog>;
}

function AthleteImport({ csrf }) {
  const [file, setFile] = useState(null);
  const [plan, setPlan] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send(action) {
    setBusy(true);
    setError('');
    setPlan(null);
    setSaved(false);
    try {
      const data = new FormData();
      data.set('athletes', file);
      const response = await fetch(endpoint + '/' + action, {
        method: 'POST', headers: { 'X-CSRF-Token': csrf }, body: data,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setPlan(result);
      setSaved(action === 'import' && result.error_count === 0);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <Stack spacing={2}>
    <Typography component="h2" variant="h6">Importação do cadastro federativo</Typography>
    <Paper sx={{ p: 3 }}>
      <Stack spacing={2}>
        <Typography>Importe um CSV em UTF-8. Use os nomes da delegacia regional e da graduação conforme cadastrados no sistema e informe o Registro FPRJ com 5 dígitos. Preserve os zeros iniciais de CPF e registro. A data de nascimento é opcional e deve usar o formato AAAA-MM-DD.</Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button component="a" variant="outlined" href={endpoint + '/template'}>Baixar modelo CSV</Button>
          <Button component="label" variant="outlined" disabled={busy} sx={{ position: 'relative' }}>
            Escolher CSV
            <input type="file" accept=".csv,text/csv" disabled={busy} aria-label="Arquivo CSV de atletas"
              style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
              onChange={(event) => {
                setFile(event.target.files[0] ?? null);
                setPlan(null);
                setSaved(false);
                setError('');
              }} />
          </Button>
          <Button variant="contained" disabled={!file || busy} onClick={() => send('preview')}>Conferir arquivo</Button>
        </Stack>
        {file && <Typography variant="body2">{file.name}</Typography>}
        {busy && <Typography role="status">Processando arquivo…</Typography>}
        {error && <Alert severity="error">{error}</Alert>}
        {plan && <Alert severity={plan.error_count ? 'error' : saved ? 'success' : 'info'}>
          {saved ? 'Importação concluída. ' : ''}{plan.new} novos, {plan.updates} atualizações e {plan.error_count} inconsistências.
          {plan.errors.map((item) => <Typography key={item.line} variant="body2">Linha {item.line} — {item.error}</Typography>)}
          {plan.error_count > plan.errors.length && <Typography variant="body2">Corrija as linhas exibidas e gere outra prévia para ver as restantes.</Typography>}
        </Alert>}
        {plan?.error_count === 0 && !saved && <Button variant="contained" sx={{ alignSelf: 'start' }} disabled={busy}
          onClick={() => send('import')}>Confirmar importação</Button>}
      </Stack>
    </Paper>
  </Stack>;
}
