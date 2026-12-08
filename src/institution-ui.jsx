import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Paper, Stack, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';

export function Institutions({ csrf }) {
  const [institutions, setInstitutions] = useState([]);
  const [regions, setRegions] = useState([]);
  const [query, setQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/institutions', { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Não foi possível carregar as entidades.');
        if (!controller.signal.aborted) {
          setInstitutions(data.institutions);
          setRegions(data.regions);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('pt-BR');
    return institutions.filter((institution) => institution.name.toLocaleLowerCase('pt-BR').includes(normalized)
      && (!regionFilter || String(institution.region_id) === regionFilter));
  }, [institutions, query, regionFilter]);

  function edit(institution) {
    setSelected(institution);
    setDraft({ name: institution.name, region_id: String(institution.region_id) });
    setError('');
  }

  async function save(event) {
    event.preventDefault();
    if (!selected || !draft) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/admin/institutions/' + selected.id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        body: JSON.stringify(draft),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível salvar a entidade.');
      setInstitutions((current) => current.map((item) => String(item.id) === String(data.institution.id)
        ? { ...item, ...data.institution } : item));
      setSelected(null);
      setDraft(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return <Stack spacing={2} aria-busy={loading}>
    <Typography component="h1" variant="h4">Entidades</Typography>
    <Typography color="text.secondary">Instituições cadastradas, delegacia regional vinculada e atletas associados. A delegacia definida aqui é a referência usada pelos atletas da entidade.</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
      <TextField label="Buscar entidade" value={query} onChange={(event) => setQuery(event.target.value)} />
      <TextField select label="Delegacia Regional" value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)} sx={{ minWidth: { sm: 240 } }}>
        <MenuItem value="">Todas as delegacias</MenuItem>
        {regions.map((region) => <MenuItem key={region.id} value={String(region.id)}>{region.name}</MenuItem>)}
      </TextField>
    </Stack>
    {loading && <Typography role="status">Carregando entidades…</Typography>}
    {!loading && !error && <>
      <Typography variant="body2">{filtered.length} {filtered.length === 1 ? 'entidade' : 'entidades'}</Typography>
      {filtered.length === 0 ? <Alert severity="info">Nenhuma entidade encontrada.</Alert> :
        <TableContainer component={Paper}>
          <Table size="small" aria-label="Entidades cadastradas">
            <TableHead><TableRow>
              <TableCell scope="col">Entidade</TableCell>
              <TableCell scope="col">Delegacia Regional</TableCell>
              <TableCell scope="col" align="right">Atletas</TableCell>
              <TableCell scope="col" align="right">Responsáveis</TableCell>
              <TableCell scope="col">Situação</TableCell>
              <TableCell scope="col">Ações</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {filtered.map((institution) => <TableRow key={institution.id}>
                <TableCell component="th" scope="row">{institution.name}</TableCell>
                <TableCell>{institution.region}</TableCell>
                <TableCell align="right">{institution.athlete_count}</TableCell>
                <TableCell align="right">{institution.responsible_count}</TableCell>
                <TableCell>{Number(institution.active) === 1 ? 'Ativa' : 'Inativa'}</TableCell>
                <TableCell><Button size="small" onClick={() => edit(institution)}>Editar</Button></TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>}
    </>}
    <Dialog open={Boolean(selected)} onClose={saving ? undefined : () => { setSelected(null); setDraft(null); setError(''); }}
      fullWidth maxWidth="sm" aria-labelledby="institution-edit-title">
      <DialogTitle id="institution-edit-title">Editar entidade</DialogTitle>
      <DialogContent dividers>
        {draft && <Stack component="form" id="institution-edit-form" spacing={2} onSubmit={save} sx={{ pt: 1 }}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Nome da entidade" value={draft.name} required disabled={saving}
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />
          <TextField select label="Delegacia Regional" value={draft.region_id} required disabled={saving}
            onChange={(event) => setDraft((current) => ({ ...current, region_id: event.target.value }))}>
            {regions.map((region) => <MenuItem key={region.id} value={String(region.id)}>{region.name}</MenuItem>)}
          </TextField>
        </Stack>}
      </DialogContent>
      <DialogActions>
        <Button disabled={saving} onClick={() => { setSelected(null); setDraft(null); setError(''); }}>Cancelar</Button>
        <Button type="submit" form="institution-edit-form" variant="contained" disabled={saving}>Salvar alterações</Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}
