import type { Client, CurrencyCode, Invoice, TimeEntry, User } from '../types';
import { getLocalDateStr } from '../types';

const FALLBACK_STORE_KEY = 'worklog_prime_local_store_v1';
const FALLBACK_SESSION_KEY = 'worklog_prime_local_session_v1';

interface LocalUser extends User {
  password: string;
}

interface LocalStore {
  users: LocalUser[];
  clients: Client[];
  entries: TimeEntry[];
  invoices: Invoice[];
}

function offsetDateStr(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return getLocalDateStr(d);
}

function createSeedLocalStore(): LocalStore {
  const demoUserId = 'usr_demo_worklog';
  const client1Id = 'cli_apex_fintech';
  const client2Id = 'cli_northstar_ops';
  const client3Id = 'cli_emerald_labs';

  return {
    users: [
      {
        id: demoUserId,
        email: 'demo@worklogprime.com',
        name: 'Alex Morgan',
        password: 'demo1234',
        isDemo: true,
      },
    ],
    clients: [
      {
        id: client1Id,
        userId: demoUserId,
        name: 'Apex FinTech',
        email: 'billing@apexfintech.io',
        hourlyRate: 95,
        currency: 'USD',
        color: '#10B981',
        createdAt: new Date().toISOString(),
      },
      {
        id: client2Id,
        userId: demoUserId,
        name: 'Northstar Logistics',
        email: 'accounts@northstar.co.uk',
        hourlyRate: 80,
        currency: 'GBP',
        color: '#0EA5E9',
        createdAt: new Date().toISOString(),
      },
      {
        id: client3Id,
        userId: demoUserId,
        name: 'Vanguard Commerce',
        email: 'finance@vanguardcommerce.eu',
        hourlyRate: 110,
        currency: 'EUR',
        color: '#F59E0B',
        createdAt: new Date().toISOString(),
      },
    ],
    entries: [
      {
        id: 'ent_demo_1',
        userId: demoUserId,
        clientId: client1Id,
        title: 'Payment gateway integration',
        description: 'Implemented payment API unit tests and code review.',
        date: offsetDateStr(0),
        startTime: '09:00',
        endTime: '12:30',
        durationSeconds: 3.5 * 3600,
        billable: true,
        status: 'logged',
        invoiceId: null,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'ent_demo_2',
        userId: demoUserId,
        clientId: client2Id,
        title: 'Fleet webhook reliability',
        description: 'Diagnosed webhook retry queue latency and deployed dead-letter handler.',
        date: offsetDateStr(0),
        startTime: '13:30',
        endTime: '15:45',
        durationSeconds: 2.25 * 3600,
        billable: true,
        status: 'logged',
        invoiceId: null,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'ent_demo_3',
        userId: demoUserId,
        clientId: client1Id,
        title: 'Ledger reconciliation API',
        description: 'Built automated daily settlement export endpoint and verified SQL indexes.',
        date: offsetDateStr(-1),
        startTime: '10:00',
        endTime: '14:00',
        durationSeconds: 4 * 3600,
        billable: true,
        status: 'invoiced',
        invoiceId: 'inv_demo_1',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'ent_demo_4',
        userId: demoUserId,
        clientId: client3Id,
        title: 'Checkout performance sprint',
        description: 'Reduced checkout bundle payload by 38% and optimized cart hydration.',
        date: offsetDateStr(-2),
        startTime: '09:30',
        endTime: '13:00',
        durationSeconds: 3.5 * 3600,
        billable: true,
        status: 'logged',
        invoiceId: null,
        createdAt: new Date().toISOString(),
      },
    ],
    invoices: [
      {
        id: 'inv_demo_1',
        userId: demoUserId,
        clientId: client1Id,
        invoiceNumber: 'WLP-1042',
        clientName: 'Apex FinTech',
        clientEmail: 'billing@apexfintech.io',
        currency: 'USD',
        hourlyRate: 95,
        items: [
          {
            entryId: 'ent_demo_3',
            date: offsetDateStr(-1),
            description: 'Built automated daily settlement export endpoint and verified SQL indexes.',
            hours: 4,
            rate: 95,
            amount: 380,
          },
        ],
        subtotal: 380,
        taxRate: 0,
        total: 380,
        notes: 'Net 14 payment terms. Thank you for your business!',
        status: 'sent',
        approvalToken: 'demo-approve-wlp1042',
        issuedAt: offsetDateStr(-1),
        dueAt: offsetDateStr(13),
        approvedAt: null,
      },
    ],
  };
}

function readLocalStore(): LocalStore {
  try {
    const raw = localStorage.getItem(FALLBACK_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalStore;
      if (parsed?.users?.length) return parsed;
    }
  } catch {}
  const seeded = createSeedLocalStore();
  writeLocalStore(seeded);
  return seeded;
}

function writeLocalStore(data: LocalStore): void {
  try {
    localStorage.setItem(FALLBACK_STORE_KEY, JSON.stringify(data));
  } catch {}
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

async function parseJsonSafely(res: Response): Promise<{ isJson: boolean; data: Record<string, unknown> }> {
  const ct = res.headers.get('content-type') || '';
  const text = await res.text();
  if (!ct.includes('application/json') && !text.trim().startsWith('{') && !text.trim().startsWith('[')) {
    return { isJson: false, data: {} };
  }
  try {
    return { isJson: true, data: JSON.parse(text) as Record<string, unknown> };
  } catch {
    return { isJson: false, data: {} };
  }
}

function handleLocalFallback(
  url: string,
  method: string,
  body: Record<string, unknown>,
  token: string | null
): unknown {
  const store = readLocalStore();
  const pathOnly = url.split('?')[0];

  // Auth routes
  if (pathOnly === '/api/auth/config') {
    return {
      googleClientId: (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || null,
      smtpConfigured: false,
    };
  }

  if (pathOnly === '/api/auth/demo' && method === 'POST') {
    const demo = store.users.find((u) => u.email === 'demo@worklogprime.com') || store.users[0];
    const localToken = `local:${demo.id}`;
    if (body.rememberMe !== false) {
      try {
        localStorage.setItem(FALLBACK_SESSION_KEY, localToken);
      } catch {}
    }
    return {
      token: localToken,
      user: { id: demo.id, email: demo.email, name: demo.name, isDemo: true },
    };
  }

  if (pathOnly === '/api/auth/signup' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Please enter a valid email address.');
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    if (store.users.some((u) => u.email === email)) {
      throw new Error('An account with this email already exists.');
    }
    const namePart = email.split('@')[0].replace(/[._-]+/g, ' ');
    const newUser: LocalUser = {
      id: uid('usr'),
      email,
      name: namePart.charAt(0).toUpperCase() + namePart.slice(1) || 'Freelancer',
      password,
    };
    store.users.push(newUser);
    store.clients.push({
      id: uid('cli'),
      userId: newUser.id,
      name: 'General Freelance',
      email: '',
      hourlyRate: 75,
      currency: 'USD',
      color: '#10B981',
      createdAt: new Date().toISOString(),
    });
    writeLocalStore(store);

    const localToken = `local:${newUser.id}`;
    if (body.rememberMe) {
      try {
        localStorage.setItem(FALLBACK_SESSION_KEY, localToken);
      } catch {}
    }
    return {
      token: localToken,
      user: { id: newUser.id, email: newUser.email, name: newUser.name },
    };
  }

  if (pathOnly === '/api/auth/login' && method === 'POST') {
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const user = store.users.find((u) => u.email === email && u.password === password);
    if (!user) throw new Error('Invalid email or password.');
    const localToken = `local:${user.id}`;
    if (body.rememberMe) {
      try {
        localStorage.setItem(FALLBACK_SESSION_KEY, localToken);
      } catch {}
    }
    return {
      token: localToken,
      user: { id: user.id, email: user.email, name: user.name, isDemo: user.isDemo },
    };
  }

  if (pathOnly === '/api/auth/me') {
    let activeToken = token;
    if (!activeToken) {
      try {
        activeToken = localStorage.getItem(FALLBACK_SESSION_KEY);
      } catch {}
    }
    if (!activeToken?.startsWith('local:')) throw new Error('Not signed in.');
    const userId = activeToken.slice(6);
    const user = store.users.find((u) => u.id === userId);
    if (!user) throw new Error('Session expired.');
    return {
      user: { id: user.id, email: user.email, name: user.name, isDemo: user.isDemo },
    };
  }

  if (pathOnly === '/api/auth/logout') {
    try {
      localStorage.removeItem(FALLBACK_SESSION_KEY);
    } catch {}
    return { ok: true };
  }

  if (pathOnly === '/api/auth/forgot-password') {
    return {
      ok: true,
      message: 'Password reset requires a running mail server. Set SMTP settings in .env or use Demo Login.',
    };
  }

  if (pathOnly === '/api/auth/reset-password') {
    throw new Error(
      'Password reset requires an active backend server. Use "Try Demo - No Signup" or create a new Email & Password account.'
    );
  }

  if (pathOnly === '/api/auth/google') {
    throw new Error(
      'Google Sign-In requires an active backend with GOOGLE_CLIENT_ID configured. Use "Try Demo - No Signup" or Email & Password.'
    );
  }

  // Public approval endpoints
  if (pathOnly.startsWith('/api/public/approval/')) {
    const rest = pathOnly.slice('/api/public/approval/'.length);
    const parts = rest.split('/');
    const approvalToken = decodeURIComponent(parts[0] || '');
    const action = parts[1];
    const inv = store.invoices.find((i) => i.approvalToken === approvalToken);
    if (!inv) throw new Error('Approval link not found.');
    const owner = store.users.find((u) => u.id === inv.userId);

    if (!action) {
      return {
        invoice: {
          ...inv,
          freelancerName: owner?.name || 'Freelancer',
          clientNote: inv.clientNote || '',
        },
      };
    }
    if (action === 'approve') {
      inv.status = 'approved';
      inv.approvedAt = new Date().toISOString();
      if (body.note) inv.clientNote = String(body.note);
      for (const item of inv.items) {
        const ent = store.entries.find((e) => e.id === item.entryId);
        if (ent) ent.status = 'approved';
      }
      writeLocalStore(store);
      return { ok: true, status: inv.status, approvedAt: inv.approvedAt };
    }
    if (action === 'request-changes') {
      inv.status = 'changes_requested';
      inv.clientNote = String(body.note || '');
      writeLocalStore(store);
      return { ok: true, status: inv.status };
    }
  }

  // Authenticated workspace routes
  let resolvedUserId = token?.startsWith('local:') ? token.slice(6) : '';
  if (!resolvedUserId) {
    try {
      const saved = localStorage.getItem(FALLBACK_SESSION_KEY);
      if (saved?.startsWith('local:')) resolvedUserId = saved.slice(6);
    } catch {}
  }
  if (!resolvedUserId) throw new Error('Authentication required.');

  if (pathOnly === '/api/workspace') {
    return {
      clients: store.clients.filter((c) => c.userId === resolvedUserId),
      entries: store.entries.filter((e) => e.userId === resolvedUserId),
      invoices: store.invoices.filter((i) => i.userId === resolvedUserId),
    };
  }

  if (pathOnly === '/api/clients' && method === 'POST') {
    const client: Client = {
      id: uid('cli'),
      userId: resolvedUserId,
      name: String(body.name || '').trim(),
      email: String(body.email || '').trim(),
      hourlyRate: Number(body.hourlyRate || 0),
      currency: (body.currency as CurrencyCode) || 'USD',
      color: String(body.color || '#10B981'),
      createdAt: new Date().toISOString(),
    };
    store.clients.push(client);
    writeLocalStore(store);
    return { client };
  }

  if (pathOnly.startsWith('/api/clients/')) {
    const cid = pathOnly.split('/')[3];
    const idx = store.clients.findIndex((c) => c.id === cid && c.userId === resolvedUserId);
    if (idx === -1) throw new Error('Client not found.');
    if (method === 'PUT') {
      store.clients[idx] = {
        ...store.clients[idx],
        name: String(body.name ?? store.clients[idx].name),
        email: String(body.email ?? store.clients[idx].email),
        hourlyRate: Number(body.hourlyRate ?? store.clients[idx].hourlyRate),
        currency: (body.currency as CurrencyCode) ?? store.clients[idx].currency,
        color: String(body.color ?? store.clients[idx].color),
      };
      writeLocalStore(store);
      return { client: store.clients[idx] };
    }
    if (method === 'DELETE') {
      store.clients.splice(idx, 1);
      writeLocalStore(store);
      return { ok: true };
    }
  }

  if (pathOnly === '/api/entries' && method === 'POST') {
    const entry: TimeEntry = {
      id: uid('ent'),
      userId: resolvedUserId,
      clientId: String(body.clientId),
      title: String(body.title || ''),
      description: String(body.description || ''),
      date: String(body.date || offsetDateStr(0)),
      startTime: String(body.startTime || '09:00'),
      endTime: String(body.endTime || '10:00'),
      durationSeconds: Number(body.durationSeconds || 3600),
      billable: body.billable !== undefined ? Boolean(body.billable) : true,
      status: 'logged',
      invoiceId: null,
      createdAt: new Date().toISOString(),
    };
    store.entries.unshift(entry);
    writeLocalStore(store);
    return { entry };
  }

  if (pathOnly.startsWith('/api/entries/') && method === 'DELETE') {
    const eid = pathOnly.split('/')[3];
    const idx = store.entries.findIndex((e) => e.id === eid && e.userId === resolvedUserId);
    if (idx === -1) throw new Error('Entry not found.');
    store.entries.splice(idx, 1);
    writeLocalStore(store);
    return { ok: true };
  }

  if (pathOnly === '/api/invoices' && method === 'POST') {
    const client = store.clients.find((c) => c.id === body.clientId && c.userId === resolvedUserId);
    if (!client) throw new Error('Client not found.');
    const entryIds = Array.isArray(body.entryIds) ? (body.entryIds as string[]) : [];
    const selected = store.entries.filter(
      (e) =>
        e.userId === resolvedUserId &&
        e.clientId === client.id &&
        e.billable &&
        (entryIds.length > 0 ? entryIds.includes(e.id) : e.status === 'logged')
    );
    if (selected.length === 0) throw new Error('No unbilled hours selected.');
    const items = selected.map((e) => {
      const hours = Number((e.durationSeconds / 3600).toFixed(2));
      return {
        entryId: e.id,
        date: e.date,
        description: e.description || e.title,
        hours,
        rate: client.hourlyRate,
        amount: Number((hours * client.hourlyRate).toFixed(2)),
      };
    });
    const subtotal = Number(items.reduce((s, i) => s + i.amount, 0).toFixed(2));
    const taxRate = Number(body.taxRate || 0);
    const total = Number((subtotal * (1 + taxRate / 100)).toFixed(2));
    const inv: Invoice = {
      id: uid('inv'),
      userId: resolvedUserId,
      clientId: client.id,
      invoiceNumber: `WLP-${1043 + store.invoices.length}`,
      clientName: client.name,
      clientEmail: client.email,
      currency: client.currency,
      hourlyRate: client.hourlyRate,
      items,
      subtotal,
      taxRate,
      total,
      notes: String(body.notes || ''),
      status: 'sent',
      approvalToken: uid('approve'),
      issuedAt: offsetDateStr(0),
      dueAt: offsetDateStr(14),
      approvedAt: null,
    };
    for (const e of selected) {
      e.status = 'invoiced';
      e.invoiceId = inv.id;
    }
    store.invoices.unshift(inv);
    writeLocalStore(store);
    return { invoice: inv };
  }

  if (pathOnly.startsWith('/api/invoices/')) {
    const iid = pathOnly.split('/')[3];
    const idx = store.invoices.findIndex((i) => i.id === iid && i.userId === resolvedUserId);
    if (idx === -1) throw new Error('Invoice not found.');
    if (method === 'PATCH') {
      store.invoices[idx].status = body.status as Invoice['status'];
      writeLocalStore(store);
      return { invoice: store.invoices[idx] };
    }
    if (method === 'DELETE') {
      const [removed] = store.invoices.splice(idx, 1);
      for (const e of store.entries) {
        if (e.invoiceId === removed.id) {
          e.status = 'logged';
          e.invoiceId = null;
        }
      }
      writeLocalStore(store);
      return { ok: true };
    }
  }

  if (pathOnly === '/api/ai/rewrite-description') {
    throw new Error('AI description rewrite requires the Express server with GEMINI_API_KEY configured.');
  }

  throw new Error('Endpoint unavailable in static browser mode.');
}

/**
 * Calls the Express /api/* backend and safely parses JSON.
 * If deployed on a static-only host where /api/* returns 404/non-JSON,
 * seamlessly falls back to browser localStorage persistence so Demo, Signup,
 * Calendar, Invoicing, and Offline PDFs never break.
 */
export async function smartApiRequest<T = Record<string, unknown>>(
  url: string,
  options: {
    method?: string;
    body?: Record<string, unknown>;
    token?: string | null;
  } = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'WorkLogPrime',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  // If already operating in local fallback session, route directly to local fallback
  if (options.token?.startsWith('local:')) {
    return handleLocalFallback(url, method, options.body || {}, options.token) as T;
  }

  try {
    const res = await fetch(url, {
      method,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    const { isJson, data } = await parseJsonSafely(res);

    // Non-JSON 404/500 (e.g., static host without /api backend) -> activate local browser fallback
    if (!isJson && (res.status === 404 || res.status === 405 || res.status >= 500)) {
      return handleLocalFallback(url, method, options.body || {}, options.token || null) as T;
    }

    if (!res.ok) {
      throw new Error(
        typeof data.error === 'string' ? data.error : `Request failed (${res.status})`
      );
    }

    if (!isJson) {
      return handleLocalFallback(url, method, options.body || {}, options.token || null) as T;
    }

    return data as T;
  } catch (err) {
    if (err instanceof TypeError) {
      // Network error / offline -> fall back to local browser storage
      return handleLocalFallback(url, method, options.body || {}, options.token || null) as T;
    }
    throw err;
  }
}
