import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  LogOut,
  Moon,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { AuthScreen } from './components/AuthScreen';
import { ClientApprovalPortal } from './components/ClientApprovalPortal';
import { CalendarView } from './components/CalendarView';
import { InvoicesView } from './components/InvoicesView';
import { ClientsView } from './components/ClientsView';
import type { Client, CurrencyCode, Invoice, TimeEntry, User } from './types';
import {
  formatDurationHM,
  formatMoney,
  formatStopwatch,
  getLocalDateStr,
} from './types';
import {
  exportTimesheetCSV,
  exportTimesheetExcel,
  exportTimesheetPDF,
} from './utils/exports';

type ActiveTab = 'dashboard' | 'calendar' | 'invoices' | 'clients';

const THEME_STORAGE_KEY = 'worklog_prime_theme';

export default function App() {
  // Theme state (Dark / Light mode)
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light') return false;
    } catch {}
    return true;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {}
  }, [isDark]);

  // URL routing for public Client Approval Link (?approve=... or /approve/...) and Password Reset (?reset_token=...)
  const [approvalToken, setApprovalToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const qToken = params.get('approve');
    if (qToken) return qToken;
    const match = window.location.pathname.match(/^\/approve\/([^/]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  });

  const [resetToken, setResetToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('reset_token');
  });

  // Auth Session state (Bearer token kept in React memory; cookie handles Remember Me)
  const [user, setUser] = useState<User | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Workspace Data
  const [clients, setClients] = useState<Client[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);

  // Active Navigation Tab
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');

  // Live Work Timer State
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerPaused, setTimerPaused] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timerStartedAt, setTimerStartedAt] = useState<string>('09:00');
  const [timerClientId, setTimerClientId] = useState<string>('');
  const [timerNote, setTimerNote] = useState<string>('');
  const [timerAiBusy, setTimerAiBusy] = useState(false);

  // Manual Entry Form State (placed after big Start Work timer)
  const [manualClientId, setManualClientId] = useState<string>('');
  const [manualDate, setManualDate] = useState<string>(() => getLocalDateStr());
  const [manualStart, setManualStart] = useState<string>('09:00');
  const [manualEnd, setManualEnd] = useState<string>('11:30');
  const [manualDesc, setManualDesc] = useState<string>('');
  const [manualBillable, setManualBillable] = useState<boolean>(true);
  const [manualAiBusy, setManualAiBusy] = useState<boolean>(false);
  const [manualSaving, setManualSaving] = useState<boolean>(false);

  // Timesheet Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClient, setFilterClient] = useState('all');

  // Toast Notification
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null);

  const showToast = (msg: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3200);
  };

  // Authenticated Fetch Helper
  const apiFetch = async (url: string, options: RequestInit = {}) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'WorkLogPrime',
      ...((options.headers as Record<string, string>) || {}),
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  };

  // Restore cookie session if Remember Me was active
  useEffect(() => {
    if (approvalToken) {
      setCheckingAuth(false);
      return;
    }
    fetch('/api/auth/me', { headers: { 'X-Requested-With': 'WorkLogPrime' } })
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (data?.user) {
          setUser(data.user);
        }
      })
      .catch(() => {})
      .finally(() => setCheckingAuth(false));
  }, [approvalToken]);

  const loadWorkspace = async (tokenOverride?: string) => {
    try {
      const headers: Record<string, string> = { 'X-Requested-With': 'WorkLogPrime' };
      const t = tokenOverride || authToken;
      if (t) headers.Authorization = `Bearer ${t}`;
      const res = await fetch('/api/workspace', { headers });
      if (!res.ok) return;
      const data = await res.json();
      setClients(data.clients || []);
      setEntries(data.entries || []);
      setInvoices(data.invoices || []);
      if (data.clients?.length > 0) {
        setTimerClientId((prev) => prev || data.clients[0].id);
        setManualClientId((prev) => prev || data.clients[0].id);
      }
    } catch (err) {
      console.error('Failed to load workspace:', err);
    }
  };

  useEffect(() => {
    if (user) {
      loadWorkspace();
    }
  }, [user]);

  // Live Stopwatch Ticker
  useEffect(() => {
    if (!timerRunning || timerPaused) return;
    const id = window.setInterval(() => {
      setTimerSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, timerPaused]);

  const handleAuthSuccess = (authedUser: User, token: string) => {
    setUser(authedUser);
    setAuthToken(token);
    loadWorkspace(token);
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    setUser(null);
    setAuthToken(null);
    setClients([]);
    setEntries([]);
    setInvoices([]);
    setTimerRunning(false);
    setTimerSeconds(0);
  };

  // Timer Handlers
  const handleStartTimer = () => {
    if (!timerClientId && clients[0]) {
      setTimerClientId(clients[0].id);
    }
    const now = new Date();
    setTimerStartedAt(
      `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    );
    setTimerRunning(true);
    setTimerPaused(false);
  };

  const handleStopAndSaveTimer = async () => {
    const cid = timerClientId || clients[0]?.id;
    if (!cid) {
      showToast('Please create a client first.', 'err');
      return;
    }
    const finalSeconds = Math.max(60, timerSeconds); // minimum 1 min when logging
    const now = new Date();
    const endTime = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const desc = timerNote.trim() || 'Focused client project work session';

    try {
      const data = await apiFetch('/api/entries', {
        method: 'POST',
        body: JSON.stringify({
          clientId: cid,
          title: desc.slice(0, 48),
          description: desc,
          date: getLocalDateStr(),
          startTime: timerStartedAt,
          endTime,
          durationSeconds: finalSeconds,
          billable: true,
        }),
      });
      setEntries((prev) => [data.entry, ...prev]);
      setTimerRunning(false);
      setTimerPaused(false);
      setTimerSeconds(0);
      setTimerNote('');
      const client = clients.find((c) => c.id === cid);
      const earned = (finalSeconds / 3600) * (client?.hourlyRate || 0);
      showToast(
        `Logged ${formatDurationHM(finalSeconds)} (${formatMoney(earned, client?.currency)})!`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save timer entry.', 'err');
    }
  };

  // AI Description Rewrite Handler
  const handleRewriteAI = async (rawInput: string, clientName?: string): Promise<string> => {
    const data = await apiFetch('/api/ai/rewrite-description', {
      method: 'POST',
      body: JSON.stringify({ rawInput, clientName }),
    });
    return data.rewritten;
  };

  // Manual Entry Duration Calculation
  const manualDurationSeconds = useMemo(() => {
    const [sh, sm] = manualStart.split(':').map(Number);
    const [eh, em] = manualEnd.split(':').map(Number);
    if (![sh, sm, eh, em].every(Number.isFinite)) return 0;
    const diffMin = eh * 60 + em - (sh * 60 + sm);
    return Math.max(0, diffMin * 60);
  }, [manualStart, manualEnd]);

  const manualClient = clients.find((c) => c.id === (manualClientId || clients[0]?.id));
  const manualMoneyPreview =
    manualBillable && manualClient
      ? (manualDurationSeconds / 3600) * manualClient.hourlyRate
      : 0;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cid = manualClientId || clients[0]?.id;
    if (!cid) {
      showToast('Add a client in the Clients tab first.', 'err');
      return;
    }
    if (manualDurationSeconds <= 0) {
      showToast('End time must be after start time.', 'err');
      return;
    }
    if (!manualDesc.trim()) {
      showToast('Please describe the work completed.', 'err');
      return;
    }
    setManualSaving(true);
    try {
      const data = await apiFetch('/api/entries', {
        method: 'POST',
        body: JSON.stringify({
          clientId: cid,
          title: manualDesc.trim().slice(0, 48),
          description: manualDesc.trim(),
          date: manualDate,
          startTime: manualStart,
          endTime: manualEnd,
          durationSeconds: manualDurationSeconds,
          billable: manualBillable,
        }),
      });
      setEntries((prev) => [data.entry, ...prev]);
      setManualDesc('');
      showToast(
        `Added ${formatDurationHM(manualDurationSeconds)} = ${formatMoney(
          manualMoneyPreview,
          manualClient?.currency
        )}`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save entry.', 'err');
    } finally {
      setManualSaving(false);
    }
  };

  // CRUD Actions passed to child views
  const handleCreateClient = async (payload: {
    name: string;
    email: string;
    hourlyRate: number;
    currency: CurrencyCode;
    color: string;
  }) => {
    const data = await apiFetch('/api/clients', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setClients((prev) => [...prev, data.client]);
    if (!timerClientId) setTimerClientId(data.client.id);
    if (!manualClientId) setManualClientId(data.client.id);
    showToast(`Added client "${data.client.name}"`);
  };

  const handleUpdateClient = async (
    id: string,
    payload: {
      name: string;
      email: string;
      hourlyRate: number;
      currency: CurrencyCode;
      color: string;
    }
  ) => {
    const data = await apiFetch(`/api/clients/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    setClients((prev) => prev.map((c) => (c.id === id ? data.client : c)));
    showToast(`Updated "${data.client.name}"`);
  };

  const handleDeleteClient = async (id: string) => {
    await apiFetch(`/api/clients/${id}`, { method: 'DELETE' });
    setClients((prev) => prev.filter((c) => c.id !== id));
    showToast('Client removed');
  };

  const handleCreateEntry = async (payload: {
    clientId: string;
    title: string;
    description: string;
    date: string;
    startTime: string;
    endTime: string;
    durationSeconds: number;
    billable: boolean;
  }) => {
    const data = await apiFetch('/api/entries', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setEntries((prev) => [data.entry, ...prev]);
    showToast('Hours logged to timesheet');
  };

  const handleDeleteEntry = async (id: string) => {
    await apiFetch(`/api/entries/${id}`, { method: 'DELETE' });
    setEntries((prev) => prev.filter((e) => e.id !== id));
    showToast('Entry deleted');
  };

  const handleCreateInvoice = async (payload: {
    clientId: string;
    entryIds: string[];
    taxRate: number;
    notes: string;
  }): Promise<Invoice> => {
    const data = await apiFetch('/api/invoices', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setInvoices((prev) => [data.invoice, ...prev]);
    // Mark invoiced entries locally
    const idSet = new Set(payload.entryIds);
    setEntries((prev) =>
      prev.map((e) =>
        idSet.has(e.id) ? { ...e, status: 'invoiced', invoiceId: data.invoice.id } : e
      )
    );
    return data.invoice;
  };

  const handleUpdateInvoiceStatus = async (id: string, status: Invoice['status']) => {
    const data = await apiFetch(`/api/invoices/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setInvoices((prev) => prev.map((inv) => (inv.id === id ? data.invoice : inv)));
    showToast(`Invoice marked ${status}`);
  };

  const handleDeleteInvoice = async (id: string) => {
    await apiFetch(`/api/invoices/${id}`, { method: 'DELETE' });
    setInvoices((prev) => prev.filter((inv) => inv.id !== id));
    setEntries((prev) =>
      prev.map((e) =>
        e.invoiceId === id ? { ...e, status: 'logged', invoiceId: null } : e
      )
    );
    showToast('Invoice deleted & hours restored to unbilled');
  };

  // Money-First Dashboard Calculations
  const todayStr = getLocalDateStr();
  const timerClient = clients.find((c) => c.id === (timerClientId || clients[0]?.id));
  const timerLiveMoney = timerClient ? (timerSeconds / 3600) * timerClient.hourlyRate : 0;

  const stats = useMemo(() => {
    let todaySec = 0;
    let todayMoney = 0;
    let weekSec = 0;
    let weekMoney = 0;
    let unbilledMoney = 0;
    let unbilledSec = 0;

    const now = new Date();
    const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const weekAgoStr = getLocalDateStr(weekAgo);

    for (const e of entries) {
      const c = clients.find((cl) => cl.id === e.clientId);
      const earned = e.billable && c ? (e.durationSeconds / 3600) * c.hourlyRate : 0;

      if (e.date === todayStr) {
        todaySec += e.durationSeconds;
        todayMoney += earned;
      }
      if (e.date >= weekAgoStr) {
        weekSec += e.durationSeconds;
        weekMoney += earned;
      }
      if (e.billable && e.status === 'logged') {
        unbilledSec += e.durationSeconds;
        unbilledMoney += earned;
      }
    }

    const invoicedTotal = invoices.reduce((s, inv) => s + inv.total, 0);

    return {
      todaySec,
      todayMoney,
      weekSec,
      weekMoney,
      unbilledSec,
      unbilledMoney,
      invoicedTotal,
    };
  }, [entries, clients, invoices, todayStr]);

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => {
      if (filterClient !== 'all' && e.clientId !== filterClient) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const c = clients.find((cl) => cl.id === e.clientId);
        const match =
          e.description.toLowerCase().includes(q) ||
          e.title.toLowerCase().includes(q) ||
          (c?.name.toLowerCase().includes(q) ?? false);
        if (!match) return false;
      }
      return true;
    });
  }, [entries, clients, filterClient, searchQuery]);

  // 1. Public Client Approval Portal (NO LOGIN REQUIRED)
  if (approvalToken) {
    return (
      <ClientApprovalPortal
        token={approvalToken}
        isDark={isDark}
        onToggleTheme={() => setIsDark((p) => !p)}
        onExitPortal={() => {
          setApprovalToken(null);
          window.history.replaceState({}, '', '/');
        }}
      />
    );
  }

  // 2. Loading Session Check
  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#070D1F] text-slate-500 text-sm">
        Loading WorkLog Prime...
      </div>
    );
  }

  // 3. Auth Screen (Demo Login, Email+Password Signup, Google, Remember Me, Forgot Password)
  if (!user) {
    return (
      <AuthScreen
        onAuthSuccess={handleAuthSuccess}
        isDark={isDark}
        onToggleTheme={() => setIsDark((p) => !p)}
        initialResetToken={resetToken}
        onClearResetToken={() => {
          setResetToken(null);
          window.history.replaceState({}, '', '/');
        }}
      />
    );
  }

  const primaryCurrency = timerClient?.currency || clients[0]?.currency || 'USD';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#070D1F] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl border shadow-xl text-xs sm:text-sm font-semibold flex items-center gap-2 max-w-[92vw] ${
            toast.kind === 'err'
              ? 'bg-rose-950 border-rose-700 text-rose-100'
              : 'bg-[#0B132B] border-emerald-500/60 text-white'
          }`}
        >
          {toast.kind === 'err' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-[#0B132B]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <BrandLogo size="sm" showTagline />

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-1">
            {(
              [
                { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
                { id: 'calendar', label: 'Calendar', icon: CalendarDays },
                { id: 'invoices', label: 'Invoices', icon: FileText },
                { id: 'clients', label: 'Clients', icon: Users },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Actions: Dark/Light Toggle + Logout */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((prev) => !prev)}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[42px] min-w-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#070D1F] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors"
            >
              {isDark ? (
                <>
                  <Sun className="w-4 h-4 text-emerald-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-[#0B132B]" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-500 flex items-center gap-1.5 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 pb-24 md:pb-10">
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            {/* Post-Login Welcome Banner (Never an empty page) */}
            <section className="rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-base sm:text-lg font-extrabold text-[#0B132B] dark:text-white">
                  Welcome back{user.name ? `, ${user.name}` : ''}.{' '}
                  <span className="text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
                    Today: {formatDurationHM(stats.todaySec)} logged
                    {stats.todaySec > 0
                      ? ` (${formatMoney(stats.todayMoney, primaryCurrency)})`
                      : ''}
                    .
                  </span>
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Every Hour Logged. Every Hour Billed.
                </p>
              </div>

              {!timerRunning && (
                <button
                  type="button"
                  onClick={handleStartTimer}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shrink-0"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start Work</span>
                </button>
              )}
            </section>

            {/* 1. HERO WORK TIMER CARD FIRST */}
            <section className="rounded-2xl bg-[#0B132B] text-white border border-emerald-500/30 p-5 sm:p-6 shadow-xl shadow-slate-900/10">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                {/* Left: Live Clock & Earned Money */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    {timerRunning && !timerPaused && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    )}
                    <span>
                      {timerRunning
                        ? timerPaused
                          ? 'Work Timer Paused'
                          : 'Work Session Running Live'
                        : 'Ready to Track Billable Hours'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-baseline gap-4">
                    <div className="text-4xl sm:text-5xl font-extrabold font-mono tabular-nums tracking-tight text-white">
                      {formatStopwatch(timerSeconds)}
                    </div>
                    <div className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-400">
                      {formatMoney(timerLiveMoney, timerClient?.currency)}
                    </div>
                  </div>
                </div>

                {/* Right: Client + AI Note + Big Start Work Controls */}
                <div className="flex-1 max-w-2xl space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr] gap-2.5">
                    <select
                      value={timerClientId}
                      onChange={(e) => setTimerClientId(e.target.value)}
                      className="min-h-[46px] px-3 rounded-xl bg-[#070D1F] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-400"
                    >
                      {clients.length === 0 ? (
                        <option value="">No clients yet</option>
                      ) : (
                        clients.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({formatMoney(c.hourlyRate, c.currency)}/h)
                          </option>
                        ))
                      )}
                    </select>

                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={timerNote}
                        onChange={(e) => setTimerNote(e.target.value)}
                        placeholder='What are you working on? (e.g. "payment API")'
                        className="w-full min-h-[46px] pl-3.5 pr-24 rounded-xl bg-[#070D1F] border border-slate-700 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-400"
                      />
                      <button
                        type="button"
                        disabled={timerAiBusy}
                        onClick={async () => {
                          if (!timerNote.trim()) {
                            showToast('Type a short note first to rewrite with AI.', 'err');
                            return;
                          }
                          setTimerAiBusy(true);
                          try {
                            const rewritten = await handleRewriteAI(timerNote, timerClient?.name);
                            setTimerNote(rewritten);
                          } catch (err) {
                            showToast(
                              err instanceof Error ? err.message : 'AI rewrite failed.',
                              'err'
                            );
                          } finally {
                            setTimerAiBusy(false);
                          }
                        }}
                        className="absolute right-1.5 min-h-[34px] px-2.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{timerAiBusy ? '...' : 'AI'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {!timerRunning ? (
                      <button
                        type="button"
                        onClick={handleStartTimer}
                        className="w-full sm:w-auto min-h-[50px] px-7 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0B132B] font-extrabold text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/25 active:scale-[0.98] transition-all"
                      >
                        <Play className="w-5 h-5 fill-current" />
                        <span>Start Work</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => setTimerPaused((p) => !p)}
                          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-sm font-bold flex items-center gap-2"
                        >
                          {timerPaused ? (
                            <>
                              <Play className="w-4 h-4 fill-current text-emerald-400" />
                              <span>Resume</span>
                            </>
                          ) : (
                            <>
                              <Pause className="w-4 h-4" />
                              <span>Pause</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={handleStopAndSaveTimer}
                          className="flex-1 sm:flex-initial min-h-[48px] px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#0B132B] text-sm font-extrabold flex items-center justify-center gap-2"
                        >
                          <Square className="w-4 h-4 fill-current" />
                          <span>Stop &amp; Save Entry</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* 2. MONEY-FIRST STATS STRIP */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Today Logged
                </div>
                <div className="mt-1.5 text-lg sm:text-xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoney(stats.todayMoney + timerLiveMoney, primaryCurrency)}
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  Today: {formatDurationHM(stats.todaySec + timerSeconds)} ={' '}
                  {formatMoney(stats.todayMoney + timerLiveMoney, primaryCurrency)}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Last 7 Days
                </div>
                <div className="mt-1.5 text-lg sm:text-xl font-extrabold font-mono tabular-nums text-[#0B132B] dark:text-white">
                  {formatMoney(stats.weekMoney, primaryCurrency)}
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {formatDurationHM(stats.weekSec)} logged
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Unbilled Ready
                </div>
                <div className="mt-1.5 text-lg sm:text-xl font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoney(stats.unbilledMoney, primaryCurrency)}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('invoices')}
                  className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline mt-0.5 flex items-center gap-1"
                >
                  <Zap className="w-3 h-3" />
                  <span>1-Click Invoice</span>
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Invoiced Total
                </div>
                <div className="mt-1.5 text-lg sm:text-xl font-extrabold font-mono tabular-nums text-[#0B132B] dark:text-white">
                  {formatMoney(stats.invoicedTotal, primaryCurrency)}
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                  {invoices.length} invoice{invoices.length === 1 ? '' : 's'}
                </div>
              </div>
            </section>

            {/* 3. QUICK MANUAL ENTRY FORM AFTER TIMER */}
            <section className="rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-base font-extrabold text-[#0B132B] dark:text-white">
                    Log Completed Hours Manually
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Add past work blocks and let AI polish your client-facing description.
                  </p>
                </div>
                <div className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {formatDurationHM(manualDurationSeconds)} ={' '}
                  {formatMoney(manualMoneyPreview, manualClient?.currency)}
                </div>
              </div>

              <form onSubmit={handleManualSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Client
                    </label>
                    <select
                      value={manualClientId}
                      onChange={(e) => setManualClientId(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm"
                    >
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({formatMoney(c.hourlyRate, c.currency)}/h)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Date
                    </label>
                    <input
                      type="date"
                      required
                      value={manualDate}
                      onChange={(e) => setManualDate(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      Start Time
                    </label>
                    <input
                      type="time"
                      required
                      value={manualStart}
                      onChange={(e) => setManualStart(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      End Time
                    </label>
                    <input
                      type="time"
                      required
                      value={manualEnd}
                      onChange={(e) => setManualEnd(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm font-mono"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Work Description
                    </label>
                    <button
                      type="button"
                      disabled={manualAiBusy}
                      onClick={async () => {
                        if (!manualDesc.trim()) {
                          showToast('Type a short note first (e.g., "payment API").', 'err');
                          return;
                        }
                        setManualAiBusy(true);
                        try {
                          const rewritten = await handleRewriteAI(
                            manualDesc,
                            manualClient?.name
                          );
                          setManualDesc(rewritten);
                          showToast('Description rewritten with AI!');
                        } catch (err) {
                          showToast(
                            err instanceof Error ? err.message : 'AI rewrite unavailable.',
                            'err'
                          );
                        } finally {
                          setManualAiBusy(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{manualAiBusy ? 'Rewriting...' : 'AI Rewrite to Professional'}</span>
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      required
                      value={manualDesc}
                      onChange={(e) => setManualDesc(e.target.value)}
                      placeholder='Type "payment API" and tap AI Rewrite...'
                      className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="submit"
                      disabled={manualSaving}
                      className="min-h-[46px] px-5 rounded-xl bg-[#0B132B] hover:bg-[#14224A] dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-1.5 shrink-0 transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{manualSaving ? 'Saving...' : 'Add Hours'}</span>
                    </button>
                  </div>

                  <label className="inline-flex items-center gap-2 mt-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manualBillable}
                      onChange={(e) => setManualBillable(e.target.checked)}
                      className="w-4 h-4 rounded accent-emerald-600"
                    />
                    <span>Billable time entry</span>
                  </label>
                </div>
              </form>
            </section>

            {/* 4. TIMESHEET LOG + OFFLINE EXPORTS (PDF, CSV, EXCEL) */}
            <section className="rounded-2xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-extrabold text-[#0B132B] dark:text-white">
                    Logged Hours &amp; Earnings ({filteredEntries.length})
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Offline exports work without an internet connection.
                  </p>
                </div>

                {/* Export Buttons: PDF, CSV, Excel */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => exportTimesheetPDF(filteredEntries, clients, user.name)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500/60 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-500" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportTimesheetCSV(filteredEntries, clients)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500/60 text-xs font-bold flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-emerald-500" />
                    <span>CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => exportTimesheetExcel(filteredEntries, clients)}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500/60 text-xs font-bold flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Excel</span>
                  </button>
                </div>
              </div>

              {/* Search & Client Filter */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by task or client..."
                    className="w-full min-h-[42px] pl-10 pr-3 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <select
                  value={filterClient}
                  onChange={(e) => setFilterClient(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm"
                >
                  <option value="all">All Clients</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Entry Rows */}
              {filteredEntries.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                  No time entries match this filter yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredEntries.map((entry) => {
                    const client = clients.find((c) => c.id === entry.clientId);
                    const earned = entry.billable
                      ? (entry.durationSeconds / 3600) * (client?.hourlyRate || 0)
                      : 0;

                    return (
                      <div
                        key={entry.id}
                        className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap text-xs">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: client?.color || '#10B981' }}
                            />
                            <span className="font-bold text-[#0B132B] dark:text-white">
                              {client?.name || 'Client'}
                            </span>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono text-slate-500 dark:text-slate-400">
                              {entry.date} ({entry.startTime}–{entry.endTime})
                            </span>
                            <span className="text-slate-400">·</span>
                            <span
                              className={`font-semibold ${
                                entry.status === 'approved'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : entry.status === 'invoiced'
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {entry.status === 'approved'
                                ? 'Client Approved'
                                : entry.status === 'invoiced'
                                ? 'Invoiced'
                                : 'Unbilled'}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700 dark:text-slate-200 break-words">
                            {entry.description || entry.title}
                          </p>
                        </div>

                        <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                          <div className="text-left sm:text-right">
                            <div className="text-sm font-extrabold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                              {entry.billable
                                ? formatMoney(earned, client?.currency)
                                : 'Non-billable'}
                            </div>
                            <div className="text-xs font-mono text-slate-500 dark:text-slate-400 flex items-center sm:justify-end gap-1">
                              <Clock className="w-3 h-3" />
                              <span>{formatDurationHM(entry.durationSeconds)}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(entry.id)}
                            aria-label="Delete time entry"
                            className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-500 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'calendar' && (
          <CalendarView
            clients={clients}
            entries={entries}
            onCreateEntry={handleCreateEntry}
            onDeleteEntry={handleDeleteEntry}
            onRewriteAI={handleRewriteAI}
          />
        )}

        {activeTab === 'invoices' && (
          <InvoicesView
            clients={clients}
            entries={entries}
            invoices={invoices}
            freelancerName={user.name}
            onCreateInvoice={handleCreateInvoice}
            onUpdateInvoiceStatus={handleUpdateInvoiceStatus}
            onDeleteInvoice={handleDeleteInvoice}
            onOpenApprovalPreview={(token) => setApprovalToken(token)}
            onToast={(m) => showToast(m)}
          />
        )}

        {activeTab === 'clients' && (
          <ClientsView
            clients={clients}
            entries={entries}
            onCreateClient={handleCreateClient}
            onUpdateClient={handleUpdateClient}
            onDeleteClient={handleDeleteClient}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (<= 15% height, thumb-friendly >= 44px targets) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0B132B]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-2 py-1"
      >
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: 'dashboard', label: 'Timer', icon: LayoutDashboard },
              { id: 'calendar', label: 'Calendar', icon: CalendarDays },
              { id: 'invoices', label: 'Invoices', icon: FileText },
              { id: 'clients', label: 'Clients', icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[48px] rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
                  active
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
