import React from 'react';
import { Chip } from '@mui/material';

const styles = {
  awaiting_payment: { backgroundColor: '#3b1d0b', color: '#ff7a2f' },
  under_review: { backgroundColor: '#0b263b', color: '#2eb4ff' },
  confirmed: { backgroundColor: '#082b1b', color: '#00d26a' },
  rejected: { backgroundColor: '#381319', color: '#ff6474' },
  exempt: { backgroundColor: '#303034', color: '#c8c8cc' },
  cancelled: { backgroundColor: '#303034', color: '#f1f1f1' },
  active: { backgroundColor: '#082b1b', color: '#00d26a' },
};

export function StatusBadge({ status, label, onClick, ...props }) {
  return <Chip {...props} size="small" label={label} onClick={onClick} clickable={Boolean(onClick)} sx={{
    ...styles[status], height: 22, borderRadius: '999px', fontWeight: 600, letterSpacing: '0.01em',
    '& .MuiChip-label': { px: 1.1 },
    '&.MuiChip-clickable:hover': { filter: 'brightness(1.15)' },
  }} />;
}
