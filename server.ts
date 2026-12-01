import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';
import { GoogleGenAI } from '@google/genai';

// ============================================================================
// Types (strip-able TypeScript compatible with Node 22 & tsx)
// ============================================================================
export interface UserRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  googleSub?: string;
  createdAt: string;
}

export interface ClientRecord {
  id: string;
  userId: string;
  name: string;
  email: string;
  hourlyRate: number;
  currency: 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD';
  color: string;
  createdAt: string;
}

export interface TimeEntryRecord {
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

export interface InvoiceRecord {
  id: string;
  userId: string;
  clientId: string;
  invoiceNumber: string;
  clientName: string;
  clientEmail: string;
  currency: string;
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

interface ResetTokenRecord {
  userId: string;
  tokenHash: string;
  expiresAt: number;
}

interface StoreData {
  users: UserRecord[];
  clients: ClientRecord[];
  entries: TimeEntryRecord[];
  invoices: InvoiceRecord[];
  resetTokens: ResetTokenRecord[];
}

interface AuthedRequest extends Request {
  user?: UserRecord;
}

// ============================================================================
// Security & Store Helpers
// ============================================================================
const DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'worklog-prime-data')
  : path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const COOKIE_NAME = 'wlp_session';

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

function signSessionToken(userId: string, rememberMe: boolean): string {
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + ttlMs })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { uid: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    if (!payload || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!decoded?.uid || typeof decoded.exp !== 'number') return null;
    if (Date.now() > decoded.exp) return null;
    return { uid: String(decoded.uid) };
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const k = pair.slice(0, idx).trim();
    const v = pair.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function todayDateString(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createInitialStore(): StoreData {
  const demoUserId = 'usr_demo_worklog';
  const demoUser: UserRecord = {
    id: demoUserId,
    email: 'demo@worklogprime.com',
    name: 'Alex Morgan',
    passwordHash: hashPassword('demo1234'),
    createdAt: new Date().toISOString(),
  };

  const client1Id = 'cli_apex_fintech';
  const client2Id = 'cli_northstar_ops';
  const client3Id = 'cli_emerald_labs';

  const clients: ClientRecord[] = [
    {
      id: client1Id,
      userId: demoUserId,
      name: 'Apex FinTech',
      email: 'billing@apexfintech.io',
      hourlyRate: 95,
      currency: 'USD',
      color: '#10B981', // Emerald
      createdAt: new Date().toISOString(),
    },
    {
      id: client2Id,
      userId: demoUserId,
      name: 'Northstar Logistics',
      email: 'accounts@northstar.co.uk',
      hourlyRate: 80,
      currency: 'GBP',
      color: '#0EA5E9', // Sky Blue
      createdAt: new Date().toISOString(),
    },
    {
      id: client3Id,
      userId: demoUserId,
      name: 'Vanguard Commerce',
      email: 'finance@vanguardcommerce.eu',
      hourlyRate: 110,
      currency: 'EUR',
      color: '#F59E0B', // Amber
      createdAt: new Date().toISOString(),
    },
  ];

  const entries: TimeEntryRecord[] = [
    {
      id: 'ent_demo_1',
      userId: demoUserId,
      clientId: client1Id,
      title: 'Payment gateway integration',
      description: 'Implemented payment API unit tests and code review.',
      date: todayDateString(0),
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
      date: todayDateString(0),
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
      date: todayDateString(-1),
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
      date: todayDateString(-2),
      startTime: '09:30',
      endTime: '13:00',
      durationSeconds: 3.5 * 3600,
      billable: true,
      status: 'logged',
      invoiceId: null,
      createdAt: new Date().toISOString(),
    },
  ];

  const invoices: InvoiceRecord[] = [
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
          date: todayDateString(-1),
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
      issuedAt: todayDateString(-1),
      dueAt: todayDateString(13),
      approvedAt: null,
    },
  ];

  return {
    users: [demoUser],
    clients,
    entries,
    invoices,
    resetTokens: [],
  };
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(STORE_PATH)) {
      const initial = createInitialStore();
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as StoreData;
    // Ensure demo account exists
    if (!parsed.users?.some((u) => u.email === 'demo@worklogprime.com')) {
      const initial = createInitialStore();
      parsed.users = [...(parsed.users || []), initial.users[0]];
      parsed.clients = [...(parsed.clients || []), ...initial.clients];
      parsed.entries = [...(parsed.entries || []), ...initial.entries];
      parsed.invoices = [...(parsed.invoices || []), ...initial.invoices];
      saveStore(parsed);
    }
    return {
      users: parsed.users || [],
      clients: parsed.clients || [],
      entries: parsed.entries || [],
      invoices: parsed.invoices || [],
      resetTokens: parsed.resetTokens || [],
    };
  } catch (err) {
    console.error('Error loading store, initializing fresh data:', err);
    const initial = createInitialStore();
    saveStore(initial);
    return initial;
  }
}

function saveStore(data: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

let store: StoreData = loadStore();

// ============================================================================
// Express App Setup
// ============================================================================
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

function emitSessionCookie(req: Request, res: Response, token: string, rememberMe: boolean) {
  if (!rememberMe) return;
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const maxAge = 30 * 24 * 60 * 60;
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAge}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const parts = [`${COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  let token: string | undefined;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[COOKIE_NAME];
    // CSRF safeguard for cookie-authenticated state-changing requests
    if (token && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      const requestedWith = req.headers['x-requested-with'];
      if (origin && host) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== host && requestedWith !== 'WorkLogPrime') {
            return res.status(403).json({ error: 'Cross-origin request blocked.' });
          }
        } catch {
          return res.status(403).json({ error: 'Invalid origin.' });
        }
      }
    }
  }

  if (!token) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const verified = verifySessionToken(token);
  if (!verified) {
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }

  const user = store.users.find((u) => u.id === verified.uid);
  if (!user) {
    return res.status(401).json({ error: 'Account not found.' });
  }

  req.user = user;
  next();
}

function sanitizeUser(user: UserRecord) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    isDemo: user.email === 'demo@worklogprime.com',
  };
}

// ============================================================================
// Auth Endpoints
// ============================================================================
app.get('/api/auth/config', (_req, res) => {
  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || null,
    smtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS),
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: sanitizeUser(req.user!) });
});

app.post('/api/auth/signup', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  if (store.users.some((u) => u.email === email)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const namePart = email.split('@')[0].replace(/[._-]+/g, ' ');
  const displayName =
    namePart.charAt(0).toUpperCase() + namePart.slice(1);

  const newUser: UserRecord = {
    id: `usr_${crypto.randomBytes(8).toString('hex')}`,
    email,
    name: displayName || 'Freelancer',
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };

  // Seed one default client so the user can start logging immediately
  const starterClient: ClientRecord = {
    id: `cli_${crypto.randomBytes(6).toString('hex')}`,
    userId: newUser.id,
    name: 'General Freelance',
    email: '',
    hourlyRate: 75,
    currency: 'USD',
    color: '#10B981',
    createdAt: new Date().toISOString(),
  };

  store.users.push(newUser);
  store.clients.push(starterClient);
  saveStore(store);

  const token = signSessionToken(newUser.id, rememberMe);
  emitSessionCookie(req, res, token, rememberMe);

  res.status(201).json({
    token,
    user: sanitizeUser(newUser),
  });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const rememberMe = Boolean(req.body?.rememberMe);

  const user = store.users.find((u) => u.email === email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = signSessionToken(user.id, rememberMe);
  emitSessionCookie(req, res, token, rememberMe);

  res.json({
    token,
    user: sanitizeUser(user),
  });
});

app.post('/api/auth/demo', (req, res) => {
  const rememberMe = Boolean(req.body?.rememberMe ?? true);
  const demoUser = store.users.find((u) => u.email === 'demo@worklogprime.com');
  if (!demoUser) {
    return res.status(500).json({ error: 'Demo account unavailable.' });
  }

  const token = signSessionToken(demoUser.id, rememberMe);
  emitSessionCookie(req, res, token, rememberMe);

  res.json({
    token,
    user: sanitizeUser(demoUser),
  });
});

app.post('/api/auth/google', async (req, res) => {
  const credential = String(req.body?.credential || '');
  const accessToken = String(req.body?.accessToken || '');
  const rememberMe = Boolean(req.body?.rememberMe ?? true);
  const configuredClientId =
    process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID;

  if (!configuredClientId) {
    return res.status(501).json({
      error:
        'Google Sign-In is not configured on the server yet. Add GOOGLE_CLIENT_ID in Vercel / .env, or use Try Demo or Email login.',
    });
  }
  if (!credential && !accessToken) {
    return res.status(400).json({ error: 'Missing Google sign-in token.' });
  }

  try {
    let email = '';
    let name = '';
    let sub = '';

    if (accessToken) {
      const tokenInfoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
      );
      if (!tokenInfoRes.ok) {
        return res.status(401).json({ error: 'Failed to verify Google access token.' });
      }
      const tokenInfo = (await tokenInfoRes.json()) as { aud?: string; azp?: string };
      if (tokenInfo.aud !== configuredClientId && tokenInfo.azp !== configuredClientId) {
        return res.status(401).json({ error: 'Google token client mismatch.' });
      }

      const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!userInfoRes.ok) {
        return res.status(401).json({ error: 'Failed to load Google profile.' });
      }
      const profile = (await userInfoRes.json()) as {
        email?: string;
        email_verified?: boolean;
        name?: string;
        sub?: string;
      };
      if (!profile.email || profile.email_verified === false) {
        return res.status(401).json({ error: 'Verified Google email is required.' });
      }
      email = profile.email.toLowerCase();
      name = profile.name || email.split('@')[0];
      sub = profile.sub || '';
    } else {
      const verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
      if (!verifyRes.ok) {
        return res.status(401).json({ error: 'Failed to verify Google ID token.' });
      }
      const payload = (await verifyRes.json()) as {
        aud?: string;
        email?: string;
        email_verified?: string;
        name?: string;
        sub?: string;
      };
      if (payload.aud !== configuredClientId || payload.email_verified !== 'true' || !payload.email) {
        return res.status(401).json({ error: 'Google token audience or email verification failed.' });
      }
      email = payload.email.toLowerCase();
      name = payload.name || email.split('@')[0];
      sub = payload.sub || '';
    }

    let user = store.users.find((u) => u.email === email);
    if (!user) {
      user = {
        id: `usr_${crypto.randomBytes(8).toString('hex')}`,
        email,
        name,
        passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
        googleSub: sub,
        createdAt: new Date().toISOString(),
      };
      store.users.push(user);
      store.clients.push({
        id: `cli_${crypto.randomBytes(6).toString('hex')}`,
        userId: user.id,
        name: 'General Freelance',
        email: '',
        hourlyRate: 75,
        currency: 'USD',
        color: '#10B981',
        createdAt: new Date().toISOString(),
      });
      saveStore(store);
    }

    const token = signSessionToken(user.id, rememberMe);
    emitSessionCookie(req, res, token, rememberMe);
    res.json({ token, user: sanitizeUser(user) });
  } catch (err) {
    console.error('Google auth error:', err);
    res.status(500).json({ error: 'Unable to verify Google login right now.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const user = store.users.find((u) => u.email === email);
  if (!user) {
    // Return uniform response without leaking account existence
    return res.json({
      ok: true,
      message: 'If an account exists for that email, a password reset email has been dispatched.',
    });
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

  // Remove old tokens for this user
  store.resetTokens = store.resetTokens.filter((t) => t.userId !== user.id);
  store.resetTokens.push({
    userId: user.id,
    tokenHash,
    expiresAt: Date.now() + 60 * 60 * 1000, // 1 hour
  });
  saveStore(store);

  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
  const baseUrl = process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
    ? process.env.APP_URL.replace(/\/+$/, '')
    : `${proto}://${host}`;
  const resetLink = `${baseUrl}/?reset_token=${rawToken}`;

  const emailSubject = 'Reset your WorkLog Prime password';
  const emailHtml = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; background: #f8fafc; color: #0f172a; border-radius: 12px;">
      <h2 style="color: #0b132b; margin-top: 0;">WorkLog Prime Password Reset</h2>
      <p>We received a request to reset the password for <strong>${email}</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${resetLink}" style="display: inline-block; background: #10b981; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600;">
          Reset Password
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">Or copy this link into your browser:<br />${resetLink}</p>
      <p style="font-size: 12px; color: #64748b; margin-top: 24px;">This link expires in 1 hour. If you did not request a reset, ignore this email.</p>
    </div>
  `;

  try {
    let transporter;
    let usingEthereal = false;

    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT || 587) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
    } else {
      // Real SMTP test relay via Ethereal so Forgot Password genuinely delivers an email out of the box
      const testAccount = await nodemailer.createTestAccount();
      usingEthereal = true;
      transporter = nodemailer.createTransport({
        host: testAccount.smtp.host,
        port: testAccount.smtp.port,
        secure: testAccount.smtp.secure,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass,
        },
      });
    }

    const info = await transporter.sendMail({
      from: process.env.SMTP_FROM || '"WorkLog Prime" <no-reply@worklogprime.com>',
      to: email,
      subject: emailSubject,
      text: `Reset your WorkLog Prime password using this link (expires in 1 hour): ${resetLink}`,
      html: emailHtml,
    });

    const previewUrl = usingEthereal ? nodemailer.getTestMessageUrl(info) : null;
    res.json({
      ok: true,
      message: usingEthereal
        ? `Reset email sent to ${email} via test mail relay.`
        : `Password reset email sent to ${email}. Check your inbox.`,
      previewUrl: previewUrl || undefined,
    });
  } catch (err) {
    console.error('Failed to dispatch reset email:', err);
    res.status(502).json({
      error: 'Unable to send reset email right now. Please configure SMTP settings in .env or check your connection.',
    });
  }
});

app.post('/api/auth/reset-password', (req, res) => {
  const token = String(req.body?.token || '').trim();
  const newPassword = String(req.body?.newPassword || '');

  if (!token) {
    return res.status(400).json({ error: 'Reset token is required.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  }

  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const record = store.resetTokens.find((t) => t.tokenHash === tokenHash);

  if (!record || Date.now() > record.expiresAt) {
    return res.status(400).json({ error: 'Reset link is invalid or has expired.' });
  }

  const user = store.users.find((u) => u.id === record.userId);
  if (!user) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  user.passwordHash = hashPassword(newPassword);
  store.resetTokens = store.resetTokens.filter((t) => t.tokenHash !== tokenHash);
  saveStore(store);

  res.json({ ok: true, message: 'Password updated. You can now sign in.' });
});

// ============================================================================
// Workspace Data Endpoints (Authenticated)
// ============================================================================
app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const clients = store.clients.filter((c) => c.userId === userId);
  const entries = store.entries.filter((e) => e.userId === userId);
  const invoices = store.invoices.filter((i) => i.userId === userId);
  res.json({ clients, entries, invoices });
});

// Clients CRUD
app.post('/api/clients', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim();
  const hourlyRate = Number(req.body?.hourlyRate);
  const currency = String(req.body?.currency || 'USD') as ClientRecord['currency'];
  const color = String(req.body?.color || '#10B981');

  if (!name) return res.status(400).json({ error: 'Client name is required.' });
  if (!Number.isFinite(hourlyRate) || hourlyRate < 0) {
    return res.status(400).json({ error: 'Hourly rate must be a valid positive number.' });
  }
  const allowedCurrencies = ['USD', 'EUR', 'GBP', 'CAD', 'AUD'];
  if (!allowedCurrencies.includes(currency)) {
    return res.status(400).json({ error: 'Unsupported currency.' });
  }

  const client: ClientRecord = {
    id: `cli_${crypto.randomBytes(6).toString('hex')}`,
    userId,
    name,
    email,
    hourlyRate,
    currency,
    color,
    createdAt: new Date().toISOString(),
  };

  store.clients.push(client);
  saveStore(store);
  res.status(201).json({ client });
});

app.put('/api/clients/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const client = store.clients.find((c) => c.id === req.params.id && c.userId === userId);
  if (!client) return res.status(404).json({ error: 'Client not found.' });

  const name = req.body?.name !== undefined ? String(req.body.name).trim() : client.name;
  const email = req.body?.email !== undefined ? String(req.body.email).trim() : client.email;
  const hourlyRate =
    req.body?.hourlyRate !== undefined ? Number(req.body.hourlyRate) : client.hourlyRate;
  const currency =
    req.body?.currency !== undefined ? String(req.body.currency) : client.currency;
  const color = req.body?.color !== undefined ? String(req.body.color) : client.color;

  if (!name) return res.status(400).json({ error: 'Client name cannot be empty.' });
  if (!Number.isFinite(hourlyRate) || hourlyRate < 0) {
    return res.status(400).json({ error: 'Invalid hourly rate.' });
  }

  client.name = name;
  client.email = email;
  client.hourlyRate = hourlyRate;
  client.currency = currency as ClientRecord['currency'];
  client.color = color;
  saveStore(store);
  res.json({ client });
});

app.delete('/api/clients/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const idx = store.clients.findIndex((c) => c.id === req.params.id && c.userId === userId);
  if (idx === -1) return res.status(404).json({ error: 'Client not found.' });

  store.clients.splice(idx, 1);
  saveStore(store);
  res.json({ ok: true });
});

// Time Entries CRUD
app.post('/api/entries', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const clientId = String(req.body?.clientId || '');
  const title = String(req.body?.title || '').trim();
  const description = String(req.body?.description || '').trim();
  const date = String(req.body?.date || todayDateString());
  const startTime = String(req.body?.startTime || '09:00');
  const endTime = String(req.body?.endTime || '10:00');
  const durationSeconds = Number(req.body?.durationSeconds);
  const billable = req.body?.billable !== undefined ? Boolean(req.body.billable) : true;

  const clientExists = store.clients.some((c) => c.id === clientId && c.userId === userId);
  if (!clientExists) {
    return res.status(400).json({ error: 'Please select a valid client.' });
  }
  if (!description && !title) {
    return res.status(400).json({ error: 'Please enter a description or task title.' });
  }
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return res.status(400).json({ error: 'Duration must be greater than 0.' });
  }

  const entry: TimeEntryRecord = {
    id: `ent_${crypto.randomBytes(6).toString('hex')}`,
    userId,
    clientId,
    title: title || description.slice(0, 48),
    description: description || title,
    date,
    startTime,
    endTime,
    durationSeconds: Math.round(durationSeconds),
    billable,
    status: 'logged',
    invoiceId: null,
    createdAt: new Date().toISOString(),
  };

  store.entries.unshift(entry);
  saveStore(store);
  res.status(201).json({ entry });
});

app.put('/api/entries/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const entry = store.entries.find((e) => e.id === req.params.id && e.userId === userId);
  if (!entry) return res.status(404).json({ error: 'Time entry not found.' });

  if (req.body?.clientId) {
    const ok = store.clients.some((c) => c.id === req.body.clientId && c.userId === userId);
    if (!ok) return res.status(400).json({ error: 'Invalid client.' });
    entry.clientId = String(req.body.clientId);
  }
  if (req.body?.title !== undefined) entry.title = String(req.body.title).trim();
  if (req.body?.description !== undefined) entry.description = String(req.body.description).trim();
  if (req.body?.date !== undefined) entry.date = String(req.body.date);
  if (req.body?.startTime !== undefined) entry.startTime = String(req.body.startTime);
  if (req.body?.endTime !== undefined) entry.endTime = String(req.body.endTime);
  if (req.body?.durationSeconds !== undefined) {
    const dur = Number(req.body.durationSeconds);
    if (!Number.isFinite(dur) || dur <= 0) {
      return res.status(400).json({ error: 'Invalid duration.' });
    }
    entry.durationSeconds = Math.round(dur);
  }
  if (req.body?.billable !== undefined) entry.billable = Boolean(req.body.billable);
  if (req.body?.status !== undefined && ['logged', 'approved', 'invoiced'].includes(req.body.status)) {
    entry.status = req.body.status;
  }

  saveStore(store);
  res.json({ entry });
});

app.delete('/api/entries/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const idx = store.entries.findIndex((e) => e.id === req.params.id && e.userId === userId);
  if (idx === -1) return res.status(404).json({ error: 'Time entry not found.' });

  store.entries.splice(idx, 1);
  saveStore(store);
  res.json({ ok: true });
});

// Invoices CRUD
app.post('/api/invoices', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const clientId = String(req.body?.clientId || '');
  const entryIds = Array.isArray(req.body?.entryIds) ? (req.body.entryIds as string[]) : [];
  const taxRate = Number(req.body?.taxRate || 0);
  const notes = String(req.body?.notes || 'Thank you for your business. Net 14 terms.');

  const client = store.clients.find((c) => c.id === clientId && c.userId === userId);
  if (!client) return res.status(400).json({ error: 'Client not found.' });

  const selectedEntries = store.entries.filter(
    (e) =>
      e.userId === userId &&
      e.clientId === clientId &&
      e.billable &&
      (entryIds.length > 0 ? entryIds.includes(e.id) : e.status === 'logged')
  );

  if (selectedEntries.length === 0) {
    return res.status(400).json({ error: 'No unbilled billable time entries selected for this client.' });
  }

  const items: InvoiceLineItem[] = selectedEntries.map((e) => {
    const hours = Number((e.durationSeconds / 3600).toFixed(2));
    const amount = Number((hours * client.hourlyRate).toFixed(2));
    return {
      entryId: e.id,
      date: e.date,
      description: e.description || e.title,
      hours,
      rate: client.hourlyRate,
      amount,
    };
  });

  const subtotal = Number(items.reduce((acc, i) => acc + i.amount, 0).toFixed(2));
  const safeTaxRate = Number.isFinite(taxRate) && taxRate >= 0 && taxRate <= 100 ? taxRate : 0;
  const total = Number((subtotal * (1 + safeTaxRate / 100)).toFixed(2));

  const invoiceCount = store.invoices.filter((i) => i.userId === userId).length;
  const invoiceId = `inv_${crypto.randomBytes(6).toString('hex')}`;
  const approvalToken = crypto.randomBytes(12).toString('hex');

  const invoice: InvoiceRecord = {
    id: invoiceId,
    userId,
    clientId: client.id,
    invoiceNumber: `WLP-${1043 + invoiceCount}`,
    clientName: client.name,
    clientEmail: client.email,
    currency: client.currency,
    hourlyRate: client.hourlyRate,
    items,
    subtotal,
    taxRate: safeTaxRate,
    total,
    notes,
    status: 'sent',
    approvalToken,
    issuedAt: todayDateString(0),
    dueAt: todayDateString(14),
    approvedAt: null,
  };

  for (const e of selectedEntries) {
    e.status = 'invoiced';
    e.invoiceId = invoiceId;
  }

  store.invoices.unshift(invoice);
  saveStore(store);
  res.status(201).json({ invoice });
});

app.patch('/api/invoices/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const invoice = store.invoices.find((i) => i.id === req.params.id && i.userId === userId);
  if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });

  if (
    req.body?.status &&
    ['sent', 'approved', 'changes_requested', 'paid'].includes(req.body.status)
  ) {
    invoice.status = req.body.status;
    if (req.body.status === 'approved' && !invoice.approvedAt) {
      invoice.approvedAt = new Date().toISOString();
    }
  }
  saveStore(store);
  res.json({ invoice });
});

app.delete('/api/invoices/:id', requireAuth, (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const idx = store.invoices.findIndex((i) => i.id === req.params.id && i.userId === userId);
  if (idx === -1) return res.status(404).json({ error: 'Invoice not found.' });

  const [removed] = store.invoices.splice(idx, 1);
  // Restore linked entries back to logged if invoice was deleted
  for (const e of store.entries) {
    if (e.invoiceId === removed.id) {
      e.status = 'logged';
      e.invoiceId = null;
    }
  }
  saveStore(store);
  res.json({ ok: true });
});

// ============================================================================
// Public Client Approval Portal (NO LOGIN REQUIRED)
// ============================================================================
app.get('/api/public/approval/:token', (req, res) => {
  const token = String(req.params.token || '').trim();
  const invoice = store.invoices.find((i) => i.approvalToken === token);
  if (!invoice) {
    return res.status(404).json({ error: 'Approval link not found or expired.' });
  }

  const freelancer = store.users.find((u) => u.id === invoice.userId);
  res.json({
    invoice: {
      invoiceNumber: invoice.invoiceNumber,
      freelancerName: freelancer?.name || 'Freelancer',
      clientName: invoice.clientName,
      currency: invoice.currency,
      hourlyRate: invoice.hourlyRate,
      items: invoice.items,
      subtotal: invoice.subtotal,
      taxRate: invoice.taxRate,
      total: invoice.total,
      notes: invoice.notes,
      status: invoice.status,
      clientNote: invoice.clientNote || '',
      issuedAt: invoice.issuedAt,
      dueAt: invoice.dueAt,
      approvedAt: invoice.approvedAt || null,
    },
  });
});

app.post('/api/public/approval/:token/approve', (req, res) => {
  const token = String(req.params.token || '').trim();
  const invoice = store.invoices.find((i) => i.approvalToken === token);
  if (!invoice) {
    return res.status(404).json({ error: 'Approval link not found.' });
  }

  const clientNote = String(req.body?.note || '').trim();
  invoice.status = 'approved';
  invoice.approvedAt = new Date().toISOString();
  if (clientNote) invoice.clientNote = clientNote;

  for (const item of invoice.items) {
    const entry = store.entries.find((e) => e.id === item.entryId);
    if (entry) {
      entry.status = 'approved';
    }
  }

  saveStore(store);
  res.json({
    ok: true,
    status: invoice.status,
    approvedAt: invoice.approvedAt,
  });
});

app.post('/api/public/approval/:token/request-changes', (req, res) => {
  const token = String(req.params.token || '').trim();
  const invoice = store.invoices.find((i) => i.approvalToken === token);
  if (!invoice) {
    return res.status(404).json({ error: 'Approval link not found.' });
  }

  const clientNote = String(req.body?.note || '').trim();
  if (!clientNote) {
    return res.status(400).json({ error: 'Please include a short note explaining the requested change.' });
  }

  invoice.status = 'changes_requested';
  invoice.clientNote = clientNote;
  saveStore(store);

  res.json({ ok: true, status: invoice.status });
});

// ============================================================================
// AI Description Rewrite (Server-Side @google/genai Proxy)
// ============================================================================
app.post('/api/ai/rewrite-description', requireAuth, async (req: AuthedRequest, res) => {
  const rawInput = String(req.body?.rawInput || '').trim();
  const clientName = String(req.body?.clientName || '').trim();

  if (!rawInput) {
    return res.status(400).json({ error: 'Enter a brief note first (e.g., "payment API").' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server. Set it in .env or Settings > Secrets.',
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const contextHint = clientName ? ` for client "${clientName}"` : '';
    let responseText = '';
    let lastErr: unknown = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Short freelancer work note${contextHint}: "${rawInput}"`,
          config: {
            systemInstruction:
              'You rewrite brief freelancer time-log notes into one concise, professional, client-ready invoice line-item sentence in past tense (8-16 words). Return ONLY the single sentence with no quotes, markdown, or extra commentary. Example: "payment API" -> "Implemented payment API unit tests and code review."',
          },
        });
        responseText = (response.text || '').trim().replace(/^["']|["']$/g, '');
        if (responseText) break;
      } catch (err: unknown) {
        lastErr = err;
        const apiErr = err as { status?: number };
        if ((apiErr?.status === 503 || apiErr?.status === 500) && attempt < 2) {
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }

    if (!responseText) {
      if (lastErr) throw lastErr;
      return res.status(502).json({ error: 'AI returned an empty response. Please try again.' });
    }
    res.json({ rewritten: responseText });
  } catch (err: unknown) {
    const apiErr = err as { status?: number; message?: string };
    console.error('Gemini API error:', apiErr?.status, apiErr?.message);
    const statusCode =
      typeof apiErr?.status === 'number' && apiErr.status >= 400 && apiErr.status < 600
        ? apiErr.status
        : 502;
    let cleanMessage =
      apiErr?.message ||
      'Unable to rewrite description right now. Please verify your GEMINI_API_KEY in Settings > Secrets.';
    try {
      const parsed = JSON.parse(cleanMessage) as { error?: { message?: string } };
      if (parsed?.error?.message) {
        cleanMessage = parsed.error.message;
      }
    } catch {}
    res.status(statusCode).json({ error: cleanMessage });
  }
});

// ============================================================================
// Server Boot (Vite Dev Middleware vs Production Static Dist)
// ============================================================================
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WorkLog Prime server running on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export { app };
export default app;
