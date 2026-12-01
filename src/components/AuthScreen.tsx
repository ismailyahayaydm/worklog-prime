import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Moon,
  Sparkles,
  Sun,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import type { User } from '../types';
import { smartApiRequest } from '../utils/apiClient';

interface AuthScreenProps {
  onAuthSuccess: (user: User, token: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  initialResetToken?: string | null;
  onClearResetToken?: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          prompt: () => void;
        };
        oauth2?: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (resp: { access_token?: string; error?: string }) => void;
          }) => { requestAccessToken: () => void };
        };
      };
    };
  }
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onAuthSuccess,
  isDark,
  onToggleTheme,
  initialResetToken,
  onClearResetToken,
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot' | 'reset'>(
    initialResetToken ? 'reset' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [emailPreviewUrl, setEmailPreviewUrl] = useState<string | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);

  useEffect(() => {
    if (initialResetToken) {
      setMode('reset');
    }
  }, [initialResetToken]);

  useEffect(() => {
    smartApiRequest<{ googleClientId?: string | null }>('/api/auth/config')
      .then((data) => {
        if (data?.googleClientId) {
          setGoogleClientId(data.googleClientId);
        }
      })
      .catch(() => {});
  }, []);

  const handleDemoLogin = async () => {
    setError('');
    setInfoMessage('');
    setDemoLoading(true);
    try {
      const data = await smartApiRequest<{ user: User; token: string }>('/api/auth/demo', {
        method: 'POST',
        body: { rememberMe },
      });
      onAuthSuccess(data.user, data.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo.');
    } finally {
      setDemoLoading(false);
    }
  };

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setEmailPreviewUrl(null);
    setLoading(true);

    try {
      if (mode === 'login' || mode === 'signup') {
        const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
        const data = await smartApiRequest<{ user: User; token: string }>(endpoint, {
          method: 'POST',
          body: { email, password, rememberMe },
        });
        onAuthSuccess(data.user, data.token);
      } else if (mode === 'forgot') {
        const data = await smartApiRequest<{ message?: string; previewUrl?: string }>(
          '/api/auth/forgot-password',
          {
            method: 'POST',
            body: { email },
          }
        );
        setInfoMessage(data.message || 'Password reset email sent.');
        if (data.previewUrl) {
          setEmailPreviewUrl(data.previewUrl);
        }
      } else if (mode === 'reset') {
        const data = await smartApiRequest<{ message?: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: {
            token: initialResetToken || '',
            newPassword,
          },
        });
        setInfoMessage(data.message || 'Password updated. Sign in with your new password.');
        setMode('login');
        onClearResetToken?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleContinue = () => {
    setError('');
    setInfoMessage('');
    const effectiveClientId =
      googleClientId || (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || null;
    if (!effectiveClientId) {
      setInfoMessage(
        'Google Sign-In requires GOOGLE_CLIENT_ID in your .env or Vercel Environment Variables. Use "Try Demo - No Signup" or Create Account with Email & Password right above.'
      );
      return;
    }

    const triggerPrompt = () => {
      if (window.google?.accounts?.oauth2) {
        const client = window.google.accounts.oauth2.initTokenClient({
          client_id: effectiveClientId,
          scope: 'openid email profile',
          callback: async (resp) => {
            if (resp.error || !resp.access_token) {
              setError(resp.error ? `Google sign-in canceled (${resp.error}).` : 'Google sign-in failed.');
              return;
            }
            setLoading(true);
            try {
              const data = await smartApiRequest<{ user: User; token: string }>('/api/auth/google', {
                method: 'POST',
                body: { accessToken: resp.access_token, rememberMe },
              });
              onAuthSuccess(data.user, data.token);
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Google sign-in failed.');
            } finally {
              setLoading(false);
            }
          },
        });
        client.requestAccessToken();
        return;
      }

      if (!window.google?.accounts?.id) {
        setError('Google Sign-In script could not load. Please check your internet connection.');
        return;
      }
      window.google.accounts.id.initialize({
        client_id: effectiveClientId,
        callback: async (resp) => {
          if (!resp.credential) return;
          setLoading(true);
          try {
            const data = await smartApiRequest<{ user: User; token: string }>('/api/auth/google', {
              method: 'POST',
              body: { credential: resp.credential, rememberMe },
            });
            onAuthSuccess(data.user, data.token);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Google sign-in failed.');
          } finally {
            setLoading(false);
          }
        },
      });
      window.google.accounts.id.prompt();
    };

    if (!window.google?.accounts) {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = triggerPrompt;
      script.onerror = () => setError('Unable to reach Google Sign-In service.');
      document.head.appendChild(script);
    } else {
      triggerPrompt();
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#070D1F] text-slate-900 dark:text-slate-100 transition-colors">
      {/* Top Bar */}
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
        <BrandLogo size="md" showTagline />
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B132B] text-slate-700 dark:text-slate-200 hover:border-emerald-500/50 flex items-center justify-center gap-2 text-xs font-semibold transition-colors"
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
      </header>

      {/* Main Split Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col lg:flex-row items-center justify-center gap-10 lg:gap-16">
        {/* Left Editorial / Product Value Pitch */}
        <section className="w-full max-w-lg text-left space-y-5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 tracking-wide uppercase">
            <span>Freelancer Time Tracking &amp; Invoicing</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#0B132B] dark:text-white leading-[1.12] [text-wrap:balance]">
            Every Hour Logged.{' '}
            <span className="text-emerald-600 dark:text-emerald-400">Every Hour Billed.</span>
          </h1>

          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
            Track live earnings down to the cent, drag hours onto your weekly calendar, rewrite
            notes with AI, and generate offline PDF invoices with 1-click client approval links.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Live Earnings</div>
              <div className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
                $288.75
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Today: 8h 45m</div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">PDF Invoices</div>
              <div className="text-lg font-bold text-[#0B132B] dark:text-white mt-0.5">
                100% Offline
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">PDF · CSV · XLSX</div>
            </div>
            <div className="col-span-2 sm:col-span-1 p-3.5 rounded-xl bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Client Sign-Off</div>
              <div className="text-lg font-bold text-[#0B132B] dark:text-white mt-0.5">
                No Login
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">1-Click Approve</div>
            </div>
          </div>
        </section>

        {/* Right Auth Card */}
        <section className="w-full max-w-md bg-white dark:bg-[#0B132B] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-xl shadow-slate-900/5 dark:shadow-black/40">
          {/* Prominent Demo Login CTA */}
          <div className="mb-5">
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={demoLoading}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm shadow-emerald-600/20 active:scale-[0.99] transition-all disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>{demoLoading ? 'Launching Demo...' : 'Try Demo - No Signup'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
            <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 font-mono mt-2">
              demo@worklogprime.com / demo1234
            </p>
          </div>

          <div className="relative flex items-center py-2 mb-4">
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
            <span className="shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Or continue with account
            </span>
            <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
          </div>

          {/* Mode Tabs (Login / Signup) */}
          {(mode === 'login' || mode === 'signup') && (
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-[#070D1F] rounded-xl border border-slate-200 dark:border-slate-800 mb-4">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfoMessage('');
                }}
                className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#14224A] text-[#0B132B] dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError('');
                  setInfoMessage('');
                }}
                className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-[#14224A] text-[#0B132B] dark:text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {mode === 'forgot' && (
            <div className="mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Reset Your Password
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Enter your email and we will send a password reset link.
              </p>
            </div>
          )}

          {mode === 'reset' && (
            <div className="mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Choose a New Password
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Enter your new password below to regain access.
              </p>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoMessage && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 space-y-2">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                <span>{infoMessage}</span>
              </div>
              {emailPreviewUrl && (
                <a
                  href={emailPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 underline underline-offset-2 pl-6"
                >
                  <span>Open Sent Reset Email</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}

          <form onSubmit={handleSubmitAuth} className="space-y-3.5">
            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@freelance.com"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'signup') && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full min-h-[44px] pl-10 pr-11 py-2 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="min-h-[44px] min-w-[44px] absolute right-0 top-0 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  New Password
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-slate-50 dark:bg-[#070D1F] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>
              </div>
            )}

            {/* Remember Me + Forgot Password */}
            {(mode === 'login' || mode === 'signup') && (
              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer min-h-[36px]">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 accent-emerald-600"
                  />
                  <span>Remember Me</span>
                </label>

                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('forgot');
                      setError('');
                      setInfoMessage('');
                    }}
                    className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline min-h-[36px] px-1"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#0B132B] hover:bg-[#14224A] dark:bg-white dark:hover:bg-slate-100 text-white dark:text-[#0B132B] font-bold text-sm transition-colors disabled:opacity-60"
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : mode === 'signup'
                ? 'Create Account'
                : mode === 'forgot'
                ? 'Send Reset Email'
                : 'Update Password'}
            </button>

            {(mode === 'forgot' || mode === 'reset') && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setInfoMessage('');
                  onClearResetToken?.();
                }}
                className="w-full min-h-[40px] text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Back to Sign In
              </button>
            )}
          </form>

          {/* Continue with Google */}
          {(mode === 'login' || mode === 'signup') && (
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={handleGoogleContinue}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white dark:bg-[#070D1F] border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 text-slate-800 dark:text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2.5 transition-colors"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
