import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Courses, PublicCourse } from './course-ui';
import { Athletes } from './athlete-ui';
import { BankConfiguration } from './banking-ui';
import { EnrollmentAdmin } from './enrollment-admin-ui';
import { KyuAccess } from './kyu-ui';
import { Institutions } from './institution-ui';
import { KyuFeesConfiguration } from './kyu-fees-ui';
import { KyuRequestsAdmin } from './kyu-admin-ui';
import {
  Alert, AppBar, Box, Button, CircularProgress, Collapse, Container, CssBaseline, Dialog,
  DialogContent, DialogTitle, Drawer, List, ListItemButton, ListItemIcon, MenuItem, Paper, Stack, SvgIcon,
  TextField, ThemeProvider, Toolbar, Typography, createTheme,
} from '@mui/material';

const theme = createTheme({
  palette: {
    primary: { main: '#23483d', light: '#dce8e1', dark: '#17372e', contrastText: '#ffffff' },
    secondary: { main: '#52634f' },
    background: { default: '#f3f5f2', paper: '#ffffff' },
    text: { primary: '#1a211d', secondary: '#59635d' },
    divider: '#dce2dd',
  },
  shape: { borderRadius: 12 },
  typography: {
    fontFamily: 'system-ui, sans-serif',
    h4: { fontWeight: 700, letterSpacing: '-0.025em', lineHeight: 1.2 },
    h5: { fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.25 },
    h6: { fontWeight: 650, lineHeight: 1.3 },
    button: { fontWeight: 600, textTransform: 'none', letterSpacing: '0.01em' },
  },
  components: {
    MuiAppBar: { defaultProps: { elevation: 0 }, styleOverrides: { root: { backgroundImage: 'none' } } },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: 'none', borderRadius: 12 },
        elevation1: { boxShadow: '0 1px 3px rgba(26, 33, 29, 0.09), 0 1px 2px rgba(26, 33, 29, 0.05)' },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { minHeight: 40, borderRadius: 10, paddingInline: 16 },
        sizeLarge: { minHeight: 48, borderRadius: 12, paddingInline: 20 },
      },
    },
    MuiTextField: { defaultProps: { variant: 'outlined' } },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          '& .MuiOutlinedInput-notchedOutline': { borderColor: '#c8d0ca' },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#7d8b81' },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: '#e2e7e3' },
        head: { backgroundColor: '#f3f5f2', color: '#35413a', fontWeight: 700, whiteSpace: 'nowrap' },
      },
    },
    MuiTableContainer: { styleOverrides: { root: { border: '1px solid #dce2dd', borderRadius: 12 } } },
    MuiTableRow: { styleOverrides: { root: { '&.MuiTableRow-hover:hover': { backgroundColor: 'rgba(35, 72, 61, 0.045)' } } } },
    MuiTab: { styleOverrides: { root: { minHeight: 48, fontWeight: 600, textTransform: 'none', letterSpacing: '0.01em' } } },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          minHeight: 44,
          borderRadius: 10,
          margin: '2px 8px',
          '&.Mui-selected': { backgroundColor: 'rgba(35, 72, 61, 0.10)', color: '#23483d', fontWeight: 650 },
          '&.Mui-selected:hover': { backgroundColor: 'rgba(35, 72, 61, 0.14)' },
        },
      },
    },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 16 } } },
    MuiAlert: { styleOverrides: { root: { borderRadius: 12, alignItems: 'center' } } },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
  },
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
  institutions: 'Entidades',
  finance: 'Inscrições',
  attendance: 'Presença',
  kyu_requests: 'Pedidos de Kyu',
};

const areaIconPaths = {
  configuration: 'M4 6h5m4 0h7M4 12h9m4 0h3M4 18h3m4 0h9M9 4v4m4 2v4M7 16v4',
  courses: 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14',
  athletes: 'M15 20H3v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2Zm6 0v-2a4 4 0 0 0-3-4M12 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm4-3a3 3 0 0 1 0 6',
  institutions: 'M3 21h18M5 21V7l8-4v18m6 0V11l-6-4M9 9h.01M9 13h.01M9 17h.01M15 13h.01M15 17h.01',
  finance: 'M8 5H5v16h14V5h-3M8 3h8v4H8V3Zm0 9h8m-8 4h8',
  attendance: 'M9 12l2 2 4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  banking: 'M3 10h18M4 10v10m5-10v10m6-10v10m5-10v10M2 21h20M12 3 2 8h20l-10-5Z',
  fees: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
  kyu_requests: 'M7 3h10l4 4v14H7zM17 3v5h5M10 12h8M10 16h8M3 7v14h14',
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
      <Typography component="h1" variant="h5" sx={{ mt: 1, mb: 3 }}>Acesso administrativo</Typography>
      <Stack component="form" onSubmit={submit} spacing={2}>
        {error && <Alert severity="error">{error}</Alert>}
        <TextField label="E-mail" name="email" type="email" autoComplete="username" required fullWidth />
        <TextField label="Senha" name="password" type="password" autoComplete="current-password" required fullWidth />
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
  const [configurationPage, setConfigurationPage] = useState('banking');
  const [configurationOpen, setConfigurationOpen] = useState(false);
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

  async function navigate(item) {
    setMenu(false);
    setError('');
    try {
      await api('areas/' + item + (region ? '?region=' + encodeURIComponent(region) : ''));
      setArea(item);
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function navigateConfiguration(page) {
    setMenu(false);
    setError('');
    try {
      await api('areas/configuration');
      setArea('configuration');
      setConfigurationPage(page);
      setConfigurationOpen(true);
    } catch (failure) {
      setError(failure.message);
    }
  }

  const navigation = <List aria-label="Áreas administrativas">
    {areas.map((item) => item === 'configuration' ? <React.Fragment key={item}>
      <ListItemButton selected={area === 'configuration'} onClick={() => setConfigurationOpen((value) => !value)}>
        <ListItemIcon sx={{ minWidth: 32, color: area === 'configuration' ? 'primary.main' : 'text.secondary' }}>
          <SvgIcon fontSize="small" sx={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
            strokeLinecap: 'round', strokeLinejoin: 'round' }}><path d={areaIconPaths.configuration} /></SvgIcon>
        </ListItemIcon>
        Configuração
        <Box component="span" aria-hidden="true" sx={{ ml: 'auto', color: 'text.secondary' }}>{configurationOpen ? '⌄' : '›'}</Box>
      </ListItemButton>
      <Collapse in={configurationOpen} timeout="auto" unmountOnExit>
        <List component="div" disablePadding>
          {[
            ['banking', 'Chaves de cobrança'],
            ['fees', 'Anuidades e Kyus'],
          ].map(([page, label]) => <ListItemButton key={page} selected={area === 'configuration' && configurationPage === page}
            sx={{ pl: 4 }} onClick={() => navigateConfiguration(page)}>
            <ListItemIcon sx={{ minWidth: 32, color: 'text.secondary' }}>
              <SvgIcon fontSize="small" sx={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
                strokeLinecap: 'round', strokeLinejoin: 'round' }}><path d={areaIconPaths[page]} /></SvgIcon>
            </ListItemIcon>
            {label}
          </ListItemButton>)}
        </List>
      </Collapse>
    </React.Fragment> : <ListItemButton key={item} selected={item === area} onClick={() => navigate(item)}>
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
        <Typography component="div" variant="h6" sx={{ flexGrow: 1 }}>Ferramentas FPRJ</Typography>
        <Button color="inherit" onClick={logout} disabled={leaving}>Sair</Button>
      </Toolbar>
    </AppBar>
    <Drawer open={menu} onClose={() => setMenu(false)} PaperProps={{ sx: { width: 256 } }}>{navigation}</Drawer>
    <Box sx={{ display: 'flex', minHeight: 'calc(100dvh - 64px)' }}>
      <Paper component="nav" square sx={{ display: { xs: 'none', md: 'block' }, width: 256, flexShrink: 0,
        px: 1, pt: 2, borderRadius: 0, borderRight: 1, borderColor: 'divider' }}>
        {navigation}
      </Paper>
      <Container component="main" maxWidth={false} sx={{ flex: 1, minWidth: 0, width: '100%', mx: 0,
        px: { xs: 2, sm: 4, md: '6vw', xl: '10%' }, py: { xs: 2.5, md: 4 } }}>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          {area === 'courses' ? <Courses csrf={csrf} /> : area === 'athletes' ? <Athletes csrf={csrf} /> :
            area === 'finance' ? <EnrollmentAdmin csrf={csrf} /> :
            area === 'configuration' ? configurationPage === 'fees' ? <KyuFeesConfiguration csrf={csrf} /> : <BankConfiguration csrf={csrf} /> :
            area === 'institutions' ? <Institutions csrf={csrf} /> : area === 'kyu_requests' ? <KyuRequestsAdmin /> : <>
          <Typography component="h1" variant="h4">Administração</Typography>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h6">{roles[admin.role]}</Typography>
            <Typography color="text.secondary">{admin.email}</Typography>
            {regions.length > 0 && <TextField select label="Delegacia Regional" value={region} onChange={(event) => {
              setArea('');
              setRegion(event.target.value);
            }} sx={{ mt: 3, minWidth: 220 }}>
              {regions.map((item) => <MenuItem key={item.id} value={item.id}>{item.name}</MenuItem>)}
            </TextField>}
            {areas.length === 0 && <Alert severity="info" sx={{ mt: 2 }}>Sua conta ainda não tem uma delegacia regional atribuída.</Alert>}
          </Paper>
          </>}
        </Stack>
      </Container>
    </Box>
    <Dialog open={Boolean(area) && !['courses', 'athletes', 'institutions', 'configuration', 'finance', 'kyu_requests'].includes(area)} onClose={() => setArea('')} aria-labelledby="area-title">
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

createRoot(document.getElementById('app')).render(<ThemeProvider theme={theme}><CssBaseline />{location.pathname.startsWith('/cursos/') ? <PublicCourse /> : location.pathname.startsWith('/pedido-de-kyu') ? <KyuAccess /> : <App />}</ThemeProvider>);
