import React, { useEffect, useState } from 'react';
import { Alert, Box, Button, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';

export function KyuRequestsAdmin() {
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ institution_id: '', region_id: '', year: '', month: '' });
  const [filterOptions, setFilterOptions] = useState({ institutions: [], regions: [], years: [] });
  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    fetch('/api/admin/kyu-requests' + (params.size ? '?' + params.toString() : '')).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Não foi possível consultar os pedidos.');
      setRequests(data.requests || []);
      setFilterOptions(data.filters || { institutions: [], regions: [], years: [] });
    }).catch((failure) => setError(failure.message)).finally(() => setLoading(false));
  }, [filters]);
  function changeFilter(key, value) { setFilters((current) => ({ ...current, [key]: value })); }
  const money = (cents) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(cents || 0) / 100);
  return <Stack spacing={2}>
    <Box>
      <Typography component="h1" variant="h4">Pedidos de Kyu</Typography>
      <Typography color="text.secondary">Solicitações enviadas pelas entidades à Federação.</Typography>
    </Box>
    {error && <Alert severity="error">{error}</Alert>}
    <Paper sx={{ p: { xs: 2, sm: 2.5 } }}>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 2 }}>
        <TextField select label="Entidade" value={filters.institution_id} onChange={(event) => changeFilter('institution_id', event.target.value)}>
          <MenuItem value="">Todas as entidades</MenuItem>
          {filterOptions.institutions.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
        </TextField>
        <TextField select label="Delegacia regional" value={filters.region_id} onChange={(event) => changeFilter('region_id', event.target.value)}>
          <MenuItem value="">Todas as delegacias</MenuItem>
          {filterOptions.regions.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
        </TextField>
        <TextField select label="Ano do ofício" value={filters.year} onChange={(event) => changeFilter('year', event.target.value)}>
          <MenuItem value="">Todos os anos</MenuItem>
          {filterOptions.years.map((year) => <MenuItem key={year} value={year}>{year}</MenuItem>)}
        </TextField>
        <TextField select label="Mês do ofício" value={filters.month} onChange={(event) => changeFilter('month', event.target.value)}>
          <MenuItem value="">Todos os meses</MenuItem>
          {['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
            .map((name, index) => <MenuItem key={name} value={index + 1}>{name}</MenuItem>)}
        </TextField>
      </Box>
    </Paper>
    <Paper sx={{ p: { xs: 1, sm: 2 }, overflow: 'hidden' }}>
      {loading ? <Typography sx={{ p: 2 }}>Carregando pedidos…</Typography> : requests.length === 0
        ? <Typography sx={{ p: 2 }} color="text.secondary">Ainda não há pedidos enviados.</Typography>
        : <Box sx={{ overflowX: 'auto' }}><Table size="small" sx={{ minWidth: 850 }}>
          <TableHead><TableRow><TableCell>Ofício</TableCell><TableCell>Entidade</TableCell><TableCell>Professor</TableCell>
            <TableCell>Atletas</TableCell><TableCell>Exercício</TableCell><TableCell>Total</TableCell><TableCell>Enviado em</TableCell><TableCell /></TableRow></TableHead>
          <TableBody>{requests.map((request) => <TableRow key={request.id}>
            <TableCell>{String(request.office_sequence).padStart(2, '0')}/{request.office_year}</TableCell>
            <TableCell>{request.institution}</TableCell><TableCell>{request.responsible_name}</TableCell>
            <TableCell>{request.athlete_count}</TableCell><TableCell>{request.exercise_year}</TableCell>
            <TableCell>{money(request.total_cents)}</TableCell>
            <TableCell>{request.submitted_at ? new Date(request.submitted_at.replace(' ', 'T') + 'Z').toLocaleString('pt-BR') : '—'}</TableCell>
            <TableCell><Stack direction={{ xs: 'column', sm: 'row' }} spacing={0.5}>
              <Button size="small" component="a" target="_blank" rel="noreferrer" href={`/api/kyu/requests/${request.id}/document`}>Abrir documento</Button>
              <Button size="small" component="a" href={`/api/admin/kyu-requests/${request.id}/csv`}>Exportar CSV</Button>
            </Stack></TableCell>
          </TableRow>)}</TableBody>
        </Table></Box>}
    </Paper>
  </Stack>;
}
