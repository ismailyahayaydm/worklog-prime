export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';

export interface User {
  id: string;
  email: string;
  name: string;
  isDemo?: boolean;
}

export interface Client {
  id: string;
  userId: string;
  name: string;
  email: string;
  hourlyRate: number;
  currency: CurrencyCode;
  color: string;
  createdAt: string;
}

export interface TimeEntry {
  id: string;
  userId: string;
  clientId: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  durationSeconds: number;
  billable: boolean;
  status: 'logged' | 'approved' | 'invoiced';
  invoiceId?: string | null;
  createdAt: string;
}

export interface InvoiceLineItem {
  entryId: string;
  date: string;
  description: string;
  hours: number;
  rate: number;
  amount: number;
}

export interface Invoice {
  id: string;
  userId: string;
  clientId: string;
  invoiceNumber: string;
  clientName: string;
  clientEmail: string;
  currency: CurrencyCode | string;
  hourlyRate: number;
  items: InvoiceLineItem[];
  subtotal: number;
  taxRate: number;
  total: number;
  notes: string;
  status: 'sent' | 'approved' | 'changes_requested' | 'paid';
  approvalToken: string;
  clientNote?: string;
  issuedAt: string;
  dueAt: string;
  approvedAt?: string | null;
}

export const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  CAD: 'C$',
  AUD: 'A$',
};

export const CLIENT_COLOR_PRESETS = [
  { label: 'Emerald', value: '#10B981' },
  { label: 'Deep Navy', value: '#1E3A8A' },
  { label: 'Sky Blue', value: '#0EA5E9' },
  { label: 'Teal', value: '#14B8A6' },
  { label: 'Amber', value: '#F59E0B' },
  { label: 'Slate', value: '#475569' },
];

export function getCurrencySymbol(currency?: string): string {
  return CURRENCY_SYMBOLS[currency || 'USD'] || '$';
}

export function formatMoney(amount: number, currency = 'USD'): string {
  const sym = getCurrencySymbol(currency);
  const absVal = Math.abs(amount);
  const formatted = absVal.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${sym}${formatted}` : `${sym}${formatted}`;
}

export function formatDurationHM(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours === 0 && mins === 0) return '0h';
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatStopwatch(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = String(Math.floor(safe / 3600)).padStart(2, '0');
  const m = String(Math.floor((safe % 3600) / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function getLocalDateStr(d = new Date()): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
