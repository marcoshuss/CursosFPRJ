import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Courses, PublicCourse } from './course-ui';
import { Athletes } from './athlete-ui';
import { BankConfiguration } from './banking-ui';
import { EnrollmentAdmin } from './enrollment-admin-ui';
import {
  Alert, AppBar, Box, Button, CircularProgress, Container, CssBaseline, Dialog,
  DialogContent, DialogTitle, Drawer, List, ListItemButton, ListItemIcon, MenuItem, Paper, Stack, SvgIcon,
  TextField, ThemeProvider, Toolbar, Typography, createTheme,
} from '@mui/material';

const theme = createTheme({
  palette: { primary: { main: '#23483d' }, background: { default: '#f3f5f2' } },
  shape: { borderRadius: 12 },
  typography: { fontFamily: 'system-ui, sans-serif' },
});

const roles = {
  administrator: 'Administrador geral',
  state_manager: 'Gestor estadual',
  finance: 'Financeiro',
  attendance: 'Operador de presença',
};

const labels = {
  configuration: 'Configuração',
  courses: 'Cursos',
  athletes: 'Atletas',
  finance: 'Inscrições',
  attendance: 'Presença',
};

const areaIconPaths = {
  configuration: 'M4 6h5m4 0h7M4 12h9m4 0h3M4 18h3m4 0h9M9 4v4m4 2v4M7 16v4',
  courses: 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14',
  athletes: 'M15 20H3v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2Zm6 0v-2a4 4 0 0 0-3-4M12 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm4-3a3 3 0 0 1 0 6',
  finance: 'M8 5H5v16h14V5h-3M8 3h8v4H8V3Zm0 9h8m-8 4h8',
  attendance: 'M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
};

async function api(path, data, csrf) {
  const options = data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify(data),
  };
  const response = await fetch('/api/admin/' + path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Não foi possível concluir a solicitação.');
  return result;
}

function Login({ csrf }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('login', Object.fromEntries(new FormData(event.currentTarget)), csrf);
      location.assign('/admin');
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  }

  return <Container maxWidth="xs" sx={{ minHeight: '100dvh', display: 'grid', alignItems: 'center', py: 4 }}>
    <Paper elevation={1} sx={{ p: { xs: 3, sm: 4 } }}>
      <Typography color="primary" fontWeight={700}>Cursos FPRJ</Typography>
      <Typography component="h1" variant="h4" sx={{ mt: 1, mb: 3 }}>Acesso administrativo</Typography>
      <Stack component="form" onSubmit={submit} spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField label="E-mail" name="email" type="email" autoComplete="username" required />
        <TextField label="Senha" name="password" type="password" autoComplete="current-password" required />
        <Button variant="contained" size="large" type="submit" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </Button>
      </Stack>
    </Paper>
  </Container>;
}

function Dashboard({ session }) {
  const { admin, areas, regions, csrf } = session;
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState('');
  const [area, setArea] = useState('');
  const [region, setRegion] = useState(regions[0]?.id ?? '');
  const [leaving, setLeaving] = useState(false);

  async function logout() {
    setLeaving(true);
    setError('');
    try {
      await api('logout', {}, csrf);
      location.assign('/admin/login');
    } catch (failure) {
      setError(failure.message);
      setLeaving(false);
    }
  }

  const navigation = <List aria-label="Áreas administrativas">
    {areas.map((item) => <ListItemButton key={item} selected={item === area} onClick={async () => {
      setMenu(false);
      setError('');
      try {
        await api('areas/' + item + (region ? '?region=' + encodeURIComponent(region) : ''));
        setArea(item);
      } catch (failure) {
        setError(failure.message);
      }
    }}>
      <ListItemIcon sx={{ minWidth: 32, color: item === area ? 'primary.main' : 'text.secondary' }}>
        <SvgIcon fontSize="small" sx={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
          strokeLinecap: 'round', strokeLinejoin: 'round' }}>
          <path d={areaIconPaths[item]} />
        </SvgIcon>
      </ListItemIcon>
      {labels[item]}
    </ListItemButton>)}
  </List>;

  return <>
    <AppBar position="static">
      <Toolbar sx={{ gap: 1 }}>
        <Button color="inherit" sx={{ display: { md: 'none' } }} onClick={() => setMenu(true)}>Menu</Button>
        <Typography component="div" variant="h6" sx={{ flexGrow: 1 }}>Cursos FPRJ</Typography>
        <Button color="inherit" onClick={logout} disabled={leaving}>Sair</Button>
      </Toolbar>
    </AppBar>
    <Drawer open={menu} onClose={() => setMenu(false)} PaperProps={{ sx: { width: 224 } }}>{navigation}</Drawer>
    <Box sx={{ display: 'flex', minHeight: 'calc(100dvh - 64px)' }}>
      <Paper component="nav" square sx={{ display: { xs: 'none', md: 'block' }, width: 224, px: 1, pt: 2 }}>
        {navigation}
      </Paper>
      <Container component="main" maxWidth={false} sx={{ width: { xs: '100%', sm: '90%', lg: '80%' }, mx: 'auto', py: 4 }}>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          {area === 'courses' ? <Courses csrf={csrf} /> : area === 'athletes' ? <Athletes csrf={csrf} /> :
            area === 'finance' ? <EnrollmentAdmin csrf={csrf} /> :
            area === 'configuration' ? <BankConfiguration csrf={csrf} /> : <>
          <Typography component="h1" variant="h4">Administração</Typography>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6">{roles[admin.role]}</Typography>
            <Typography color="text.secondary">{admin.email}</Typography>
            {regions.length > 0 && <TextField select label="Região" value={region} onChange={(event) => {
              setArea('');
              setRegion(event.target.value);
            }} sx={{ mt: 3, minWidth: 220 }}>
              {regions.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
            </TextField>}
            {areas.length === 0 && <Alert severity="info" sx={{ mt: 2 }}>Sua conta ainda não tem uma região atribuída.</Alert>}
          </Paper>
          </>}
        </Stack>
      </Container>
    </Box>
    <Dialog open={Boolean(area) && !['courses', 'athletes', 'configuration', 'finance'].includes(area)} onClose={() => setArea('')} aria-labelledby="area-title">
      <DialogTitle id="area-title">{labels[area]}</DialogTitle>
      <DialogContent>Seu perfil tem acesso a esta área. O módulo ainda está em desenvolvimento.</DialogContent>
      <Button onClick={() => setArea('')} sx={{ alignSelf: 'end', m: 2 }}>Fechar</Button>
    </Dialog>
  </>;
}

function App() {
  const [session, setSession] = useState(null);
  const [error, setError] = useState('');
  const login = location.pathname === '/admin/login';
  useEffect(() => {
    api('session').then((data) => {
      if (login && data.admin) location.replace('/admin');
      else if (!login && !data.admin) location.replace('/admin/login');
      else setSession(data);
    }).catch((failure) => setError(failure.message));
  }, [login]);

  if (error) return <Container sx={{ py: 4 }}><Alert severity="error">{error}</Alert></Container>;
  if (!session) return <Container sx={{ py: 4 }}><CircularProgress aria-label="Carregando sessão" /></Container>;
  return login ? <Login csrf={session.csrf} /> : <Dashboard session={session} />;
}

createRoot(document.getElementById('app')).render(<ThemeProvider theme={theme}><CssBaseline />{location.pathname.startsWith('/cursos/') ? <PublicCourse /> : <App />}</ThemeProvider>);
