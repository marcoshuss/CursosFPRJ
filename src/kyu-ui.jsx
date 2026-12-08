import React, { useEffect, useState } from 'react';
import {
  Alert, AppBar, Autocomplete, Box, Button, Checkbox, CircularProgress, Container, FormControlLabel, MenuItem, Paper, Stack,
  Table, TableBody, TableCell, TableHead, TableRow, TextField, Toolbar, Typography,
} from '@mui/material';

export function KyuAccess() {
  const portal = location.pathname === '/pedido-de-kyu';
  const [csrf, setCsrf] = useState('');
  const [athlete, setAthlete] = useState(null);
  const [cpf, setCpf] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [officeNumber, setOfficeNumber] = useState('');
  const [requestSeals, setRequestSeals] = useState(true);
  const [requestAnnuality, setRequestAnnuality] = useState(true);
  const [homologated, setHomologated] = useState(false);
  const [homologationDate, setHomologationDate] = useState('');
  const [feeYears, setFeeYears] = useState([]);
  const [exerciseYear, setExerciseYear] = useState('');
  const [roster, setRoster] = useState({ athletes: [], total_cents: 0 });
  const [athleteOptions, setAthleteOptions] = useState([]);
  const [athleteName, setAthleteName] = useState('');
  const [athleteRegistration, setAthleteRegistration] = useState('');
  const [selectedAthlete, setSelectedAthlete] = useState(null);
  const [requestsPromotion, setRequestsPromotion] = useState(false);
  const [nextGraduation, setNextGraduation] = useState('');
  const [requestId, setRequestId] = useState(null);
  const [requestStatus, setRequestStatus] = useState('draft');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');

  useEffect(() => {
    const newRequestMode = new URLSearchParams(location.search).get('novo') === '1';
    fetch('/api/kyu/session' + (newRequestMode ? '?new_request=1' : '')).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível carregar a página.');
      setCsrf(data.csrf);
      setFeeYears(data.fee_years || []);
      if (data.athlete && portal) {
        setAthlete(data.athlete);
        if (data.draft) {
          setRequestId(Number(data.draft.id));
          setRequestStatus(data.draft.status || 'draft');
          setIssueDate(data.draft.issue_date);
          setOfficeNumber(data.draft.office_number);
          setRequestSeals(Number(data.draft.request_seals) === 1);
          setRequestAnnuality(Number(data.draft.request_annuality) === 1);
          setHomologated(Number(data.draft.homologated) === 1);
          setHomologationDate(data.draft.homologation_date || '');
          setExerciseYear(String(data.draft.exercise_year));
          setRoster(data.draft.roster || { athletes: [], total_cents: 0 });
        } else {
          setIssueDate(data.today);
          setOfficeNumber(data.suggested_office);
          setExerciseYear(String((data.fee_years || []).includes(Number(data.today.slice(0, 4))) ? data.today.slice(0, 4) : Math.max(...data.fee_years)));
        }
      }
      else if (data.athlete) location.replace('/pedido-de-kyu');
      else if (portal) location.replace('/pedido-de-kyu/login');
    }).catch((failure) => setError(failure.message));
  }, [portal]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/kyu/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ cpf: cpf.replace(/\D/g, ''), birth_date: birthDate }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível entrar.');
      location.assign('/pedido-de-kyu');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveRequest() {
    setBusy(true);
    setError('');
    setSavedMessage('');
    try {
      const response = await fetch('/api/kyu/requests' + (requestId ? '/' + requestId : ''), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ issue_date: issueDate, exercise_year: Number(exerciseYear), office_number: officeNumber,
          request_seals: requestSeals, request_annuality: requestAnnuality, homologated, homologation_date: homologationDate }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível salvar o pedido.');
      setRequestId(data.request.id);
      setRequestStatus('draft');
      if (location.search) history.replaceState(null, '', '/pedido-de-kyu');
      setOfficeNumber(data.request.office_number);
      setSavedMessage('Cabeçalho salvo. Ofício ' + data.request.office_number + '.');
      return data.request;
    } catch (failure) {
      setError(failure.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function sendRequest() {
    if (!window.confirm('Enviar este pedido à Federação? Depois do envio, os dados e a lista de atletas ficarão bloqueados.')) return;
    const savedRequest = await saveRequest();
    if (!savedRequest) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/kyu/requests/${savedRequest.id}/submit`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: '{}',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível enviar o pedido.');
      setRequestStatus('submitted');
      setSavedMessage('Pedido enviado e salvo para consulta da Federação.');
      window.open(`/api/kyu/requests/${savedRequest.id}/document`, '_blank', 'noopener,noreferrer');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const submitted = requestStatus === 'submitted';

  async function searchAthletes(query) {
    if (!exerciseYear || query.trim().length < 2) { setAthleteOptions([]); return []; }
    try {
      const response = await fetch('/api/kyu/athletes?year=' + encodeURIComponent(exerciseYear) + '&q=' + encodeURIComponent(query.trim()));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível buscar o atleta.');
      setAthleteOptions(data.athletes || []);
      return data.athletes || [];
    } catch (failure) {
      setError(failure.message);
      return [];
    }
  }

  async function resolveRegistration(value) {
    const registration = value.trim();
    if (!registration) return;
    setError('');
    const found = await searchAthletes(registration);
    const match = found.find((item) => item.registration === registration);
    if (!match) {
      setSelectedAthlete(null);
      setAthleteName('');
      setError('Atleta não encontrado nesta entidade. Confira o Registro F.PR.J.');
      return;
    }
    setSelectedAthlete(match);
    setAthleteName(match.name);
    setAthleteRegistration(match.registration);
    setNextGraduation(match.next_graduations?.[0] || '');
  }

  async function addAthlete() {
    if (!selectedAthlete || !athleteRegistration || selectedAthlete.registration !== athleteRegistration) {
      await resolveRegistration(athleteRegistration);
      return;
    }
    const savedRequest = await saveRequest();
    if (!savedRequest) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/kyu/requests/${savedRequest.id}/athletes`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify({ registration: athleteRegistration, requests_promotion: requestsPromotion,
          next_graduation: requestsPromotion ? nextGraduation : '' }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível adicionar o atleta.');
      setRoster(data);
      setAthleteName(''); setAthleteRegistration(''); setSelectedAthlete(null); setRequestsPromotion(false); setNextGraduation(''); setAthleteOptions([]);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  async function removeAthlete(row) {
    setBusy(true); setError('');
    try {
      const response = await fetch(`/api/kyu/requests/${requestId}/athletes/${row.id}/remove`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: '{}',
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível remover o atleta.');
      setRoster(data);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  const money = (cents) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(cents || 0) / 100);

  async function changeIssueDate(event) {
    const value = event.target.value;
    setIssueDate(value);
    setSavedMessage('');
    const year = value.slice(0, 4);
    if ((!requestId || year !== officeNumber.split('/')[1]) && /^\d{4}$/.test(year)) {
      try {
        const response = await fetch('/api/kyu/session?year=' + year);
        const data = await response.json();
        if (response.ok && data.suggested_office) setOfficeNumber(data.suggested_office);
      } catch {
        // Keep the existing suggestion if the optional refresh is unavailable.
      }
    }
  }

  if (portal && athlete) {
    return <Box sx={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' }}>
      <AppBar position="static" color="inherit" elevation={0} sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Toolbar>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1, color: 'primary.main', fontWeight: 700 }}>
            Pedido de Kyu
          </Typography>
          <Stack spacing={0.25} alignItems="flex-end">
            <Typography variant="body2">{athlete.name}</Typography>
            <Typography variant="caption" color="text.secondary">{athlete.academy}</Typography>
          </Stack>
        </Toolbar>
      </AppBar>
      <Container component="main" maxWidth="lg" sx={{ flexGrow: 1, py: { xs: 4, sm: 6 } }}>
        <Stack spacing={3}>
          <Stack spacing={0.5}>
            <Typography component="h1" variant="h4">Pedido de promoção de Kyu</Typography>
            <Typography color="text.secondary">Preencha o cabeçalho do pedido. Os dados do responsável vêm do cadastro do atleta.</Typography>
          </Stack>
          {error && <Alert severity="error">{error}</Alert>}
          {savedMessage && <Alert severity="success">{savedMessage}</Alert>}
          <Paper sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack spacing={2.5}>
              <Typography variant="h6">Dados do ofício</Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
                <TextField label="Professor" value={athlete.name} disabled />
                <TextField label="Graduação" value={athlete.graduation} disabled />
                <TextField label="Registro F.PR.J" value={athlete.registration} disabled />
                <TextField label="Entidade" value={athlete.academy} disabled />
                <TextField label="Data" type="date" value={issueDate} onChange={changeIssueDate} required disabled={submitted}
                  slotProps={{ inputLabel: { shrink: true } }} />
                <TextField label="Ofício Número" value={officeNumber} disabled={submitted} onChange={(event) => {
                  setOfficeNumber(event.target.value);
                  setSavedMessage('');
                }} placeholder="01/2026" required inputProps={{ maxLength: 16 }}
                  helperText="Sugestão sequencial por instituição e ano; você pode alterá-la." />
              </Box>
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>PEDIDO à F.PR.J.:</Typography>
                <Stack spacing={1} sx={{ mt: 1 }}>
                  <FormControlLabel control={<Checkbox checked={requestAnnuality} disabled={submitted} onChange={(event) => setRequestAnnuality(event.target.checked)} />}
                    label="Peço a anuidade dos seguintes atletas." />
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 1.5 }} alignItems={{ sm: 'center' }}>
                    <FormControlLabel control={<Checkbox checked={homologated} disabled={submitted} onChange={(event) => setHomologated(event.target.checked)} />}
                      label="No dia" />
                    <TextField label="Data da homologação" type="date" value={homologationDate}
                      onChange={(event) => setHomologationDate(event.target.value)} required={homologated} disabled={!homologated || submitted} size="small"
                      slotProps={{ inputLabel: { shrink: true } }} sx={{ minWidth: { sm: 210 } }} />
                    <Typography>, foram homologados os atletas que estão pagando a promoção de Kyu.</Typography>
                  </Stack>
                </Stack>
              </Box>
            </Stack>
          </Paper>
          <Paper sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack spacing={2}>
              <Box>
                <Typography variant="h6">Atletas e valores</Typography>
                <Typography variant="body2" color="text.secondary">Adicione uma pessoa por vez. A busca considera somente atletas da sua entidade.</Typography>
              </Box>
              {submitted && <Alert severity="success">Pedido enviado e salvo para consulta da Federação.</Alert>}
              {!requestId && <Alert severity="info">O cabeçalho será salvo automaticamente ao adicionar o primeiro atleta.</Alert>}
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '2fr 1fr' }, gap: 2 }}>
                <Autocomplete options={athleteOptions} getOptionLabel={(option) => `${option.name} · ${option.registration}`}
                  filterOptions={(options) => options} value={selectedAthlete} inputValue={athleteName}
                  disabled={busy || submitted} onInputChange={(_, value, reason) => {
                    setAthleteName(value);
                    if (reason === 'input') { setSelectedAthlete(null); searchAthletes(value); }
                  }} onChange={(_, value) => {
                    setSelectedAthlete(value);
                    setAthleteName(value?.name || ''); setAthleteRegistration(value?.registration || '');
                    setNextGraduation(value?.next_graduations?.[0] || ''); setRequestsPromotion(false);
                  }}
                  renderInput={(params) => <TextField {...params} label="Nome do atleta" placeholder="Digite para buscar na entidade" />}
                  renderOption={(props, option) => <li {...props} key={option.registration}>{option.name} · {option.registration} · {option.graduation}</li>} />
                <TextField label="Registro F.PR.J." value={athleteRegistration} disabled={busy || submitted}
                  inputProps={{ maxLength: 5, inputMode: 'numeric' }} onChange={(event) => {
                    const value = event.target.value.replace(/\D/g, '').slice(0, 5);
                    setAthleteRegistration(value); setSelectedAthlete(null); setNextGraduation(''); setRequestsPromotion(false);
                  }} onBlur={(event) => { if (event.target.value.length === 5) resolveRegistration(event.target.value); }}
                  onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); resolveRegistration(athleteRegistration); } }} />
              </Box>
              {selectedAthlete && <Paper variant="outlined" sx={{ p: 2 }}>
                <Box sx={{ display: 'grid', gridTemplateColumns: {
                  xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) auto', lg: 'minmax(240px, 1fr) auto auto minmax(220px, 240px)',
                }, alignItems: 'center', gap: 1.5 }}>
                  <Typography>{selectedAthlete.name} · {selectedAthlete.registration} · {selectedAthlete.graduation} · Nasc.: {selectedAthlete.birth_year || '—'}</Typography>
                  <Typography fontWeight={700} sx={{ whiteSpace: 'nowrap' }}>Anuidade: {money(selectedAthlete.annual_fee_cents)}</Typography>
                  <FormControlLabel sx={{ m: 0, whiteSpace: 'nowrap' }} control={<Checkbox checked={requestsPromotion} disabled={!selectedAthlete || busy || submitted || !selectedAthlete.next_graduations?.length}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setRequestsPromotion(checked);
                      if (checked && !nextGraduation) setNextGraduation(selectedAthlete.next_graduations?.[0] || '');
                      if (!checked) setNextGraduation('');
                    }} />}
                    label={`Mudança de Kyu (+${money(selectedAthlete.kyu_change_fee_cents)})`} />
                  <TextField select size="small" label="Próxima faixa" value={requestsPromotion ? nextGraduation : ''}
                    disabled={!requestsPromotion || busy || submitted || !selectedAthlete?.next_graduations?.length}
                    onChange={(event) => setNextGraduation(event.target.value)} fullWidth>
                    <MenuItem value="" disabled>Selecione a próxima faixa</MenuItem>
                    {(selectedAthlete.next_graduations || []).filter(Boolean).map((grade) => <MenuItem key={grade} value={grade}>{grade}</MenuItem>)}
                  </TextField>
                </Box>
              </Paper>}
              {!submitted && <Button variant="contained" onClick={addAthlete} disabled={busy || !selectedAthlete || !csrf} sx={{ alignSelf: 'flex-start' }}>Adicionar atleta</Button>}
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small" sx={{ minWidth: 760 }}>
                  <TableHead><TableRow><TableCell>#</TableCell><TableCell>Nome do atleta</TableCell><TableCell>Registro F.PR.J.</TableCell>
                    <TableCell>Faixa atual</TableCell><TableCell>Próxima faixa</TableCell><TableCell>Ano nasc.</TableCell><TableCell>Anuidade</TableCell><TableCell>Mudança de Kyu</TableCell><TableCell>Total</TableCell><TableCell /></TableRow></TableHead>
                  <TableBody>{roster.athletes.map((row, index) => <TableRow key={row.id}>
                    <TableCell>{String(index + 1).padStart(2, '0')}</TableCell><TableCell>{row.name}</TableCell><TableCell>{row.registration}</TableCell>
                    <TableCell>{row.graduation}</TableCell><TableCell>{row.next_graduation || '—'}</TableCell><TableCell>{row.birth_year || '—'}</TableCell><TableCell>{money(row.annual_fee_cents)}</TableCell>
                    <TableCell>{Number(row.requests_promotion) ? money(row.kyu_change_fee_cents) : '—'}</TableCell><TableCell>{money(row.total_cents)}</TableCell>
                    <TableCell>{!submitted && <Button aria-label={`Remover ${row.name}`} color="error" size="small" disabled={busy} onClick={() => removeAthlete(row)}>Remover</Button>}</TableCell>
                  </TableRow>)}
                  {!roster.athletes.length && <TableRow><TableCell colSpan={10} align="center">Nenhum atleta adicionado.</TableCell></TableRow>}
                  </TableBody>
                </Table>
              </Box>
              <Typography variant="h6" sx={{ textAlign: 'right' }}>Total do pedido: {money(roster.total_cents)}</Typography>
              {submitted ? <Button component="a" target="_blank" rel="noreferrer" variant="outlined"
                href={`/api/kyu/requests/${requestId}/document`} sx={{ alignSelf: 'flex-start' }}>Abrir documento para imprimir / salvar PDF</Button>
                : <Button variant="contained" onClick={sendRequest} disabled={busy || !requestId || !roster.athletes.length || !csrf}
                  sx={{ alignSelf: 'flex-start' }}>{busy ? 'Enviando…' : 'Gerar e enviar à Federação'}</Button>}
              {submitted && <Button component="a" href="/pedido-de-kyu?novo=1" sx={{ alignSelf: 'flex-start' }}>Iniciar novo pedido</Button>}
            </Stack>
          </Paper>
        </Stack>
      </Container>
      <Box component="footer" sx={{ py: 2, px: 2, borderTop: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
        <Stack spacing={0.5} alignItems="center" textAlign="center" sx={{ color: 'text.secondary' }}>
          <Typography variant="caption" fontWeight={600}>FEDERAÇÃO PARANAENSE DE JUDÔ - FUNDADA EM 07/10/1961</Typography>
          <Typography variant="caption" fontStyle="italic">“Lutando por um ser melhor”</Typography>
          <Typography variant="caption">FILIADA A CONFEDERAÇÃO BRASILEIRA DE JUDÔ</Typography>
          <Typography variant="caption">ENTIDADE DE UTILIDADE PÚBLICA ESTADUAL LEI Nª 11894</Typography>
        </Stack>
      </Box>
    </Box>;
  }

  return <Container maxWidth="sm" sx={{ width: '100%', minWidth: 0, boxSizing: 'border-box', px: { xs: 2, sm: 3 }, py: { xs: 4, sm: 8 } }}>
    <Paper sx={{ width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box', p: { xs: 3, sm: 4 } }}>
      <Stack spacing={2.5}>
        <Stack spacing={0.5}>
          <Typography component="h1" variant="h4">Pedido de Kyu</Typography>
          <Typography color="text.secondary">{portal ? 'Acesso do responsável pela instituição' : 'Entre com os dados do atleta responsável pela instituição.'}</Typography>
        </Stack>
        {error && <Alert severity="error">{error}</Alert>}
        {!csrf && !error && <CircularProgress size={28} aria-label="Carregando formulário" />}
        {!portal && csrf && <Stack component="form" spacing={2} onSubmit={submit}>
          <TextField label="CPF" value={cpf} onChange={(event) => setCpf(event.target.value)} required fullWidth
            inputProps={{ inputMode: 'numeric', maxLength: 14 }} autoComplete="username" />
          <TextField label="Data de nascimento" type="date" value={birthDate} fullWidth
            onChange={(event) => setBirthDate(event.target.value)} required
            slotProps={{ inputLabel: { shrink: true } }} autoComplete="bday" />
          <Button type="submit" variant="contained" size="large" disabled={busy || !csrf}>
            {busy ? 'Verificando…' : 'Entrar'}
          </Button>
        </Stack>}
      </Stack>
    </Paper>
  </Container>;
}
