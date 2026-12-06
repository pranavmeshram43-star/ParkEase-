import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ShieldCheck, Lock, AlertCircle, ArrowLeft, Loader2, KeyRound } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import type { User } from '../types';

interface AdminStatusResponse {
  hasEnvPasscode: boolean;
  hasClaimedAdmin: boolean;
  claimedEmailHint: string | null;
}

interface AdminLoginViewProps {
  onAuthenticated: (token: string, user: User) => void;
  onBackToExplore: () => void;
}

export function AdminLoginView({ onAuthenticated, onBackToExplore }: AdminLoginViewProps) {
  const prefersReduced = useReducedMotion();
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setStatusLoading(true);
    apiFetch<AdminStatusResponse>('/api/auth/admin-status')
      .then((res) => {
        if (active) setAdminStatus(res);
      })
      .catch(() => {
        if (active) setAdminStatus({ hasEnvPasscode: false, hasClaimedAdmin: false, claimedEmailHint: null });
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const needsClaim = Boolean(adminStatus && !adminStatus.hasEnvPasscode && !adminStatus.hasClaimedAdmin);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (needsClaim) {
      if (name.trim().length < 2) {
        setError('Administrator name must be at least 2 characters.');
        return;
      }
      if (password.length < 8) {
        setError('Administrator password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = needsClaim ? '/api/auth/admin-claim' : '/api/auth/admin-login';
      const payload = needsClaim
        ? { name: name.trim(), email: email.trim(), password }
        : { email: email.trim(), password };
      const res = await apiFetch<{ token: string; user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Administrator authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls =
    'input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-4 py-2.5 text-sm text-[#093C2D] placeholder:text-[#0F5C45]/45 focus:border-[#0F5C45] focus:ring-2 focus:ring-[#F28C28] focus:outline-none';

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-4xl mx-auto py-4 sm:py-8 space-y-6"
    >
      <button
        type="button"
        onClick={onBackToExplore}
        className="btn-micro inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F5C45] hover:text-[#093C2D] cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Nagpur Public Parking</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Emerald Security Column */}
        <div className="lg:col-span-5 emerald-deep-surface rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[#F28C28] text-[#093C2D] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#F28C28]">
                ParkEase Governance
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFFFF] mt-1">
                Admin Portal Sign In
              </h1>
              <p className="text-xs sm:text-sm text-[#FFFFFF]/80 mt-2 leading-relaxed">
                Dedicated governance access for platform oversight, facility approval, booking audits, and revenue analytics across Nagpur.
              </p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs text-[#FFFFFF]/85 border-t border-[#FFFFFF]/15 pt-5">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#F28C28] shrink-0" />
              <span>Public administrator registration is disabled</span>
            </div>
            <div className="flex items-center gap-2">
              <KeyRound className="w-3.5 h-3.5 text-[#F28C28] shrink-0" />
              <span>Protected by server-enforced role verification</span>
            </div>
          </div>
        </div>

        {/* White Admin Auth Card */}
        <div className="lg:col-span-7 white-card rounded-2xl p-6 sm:p-8 flex flex-col justify-center">
          {statusLoading ? (
            <div className="py-12 flex flex-col items-center gap-2 text-xs text-[#0F5C45]">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Checking administrator authorization mode...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-3.5 text-xs text-[#093C2D] flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#0F5C45] shrink-0 mt-0.5" />
                <div>
                  {needsClaim ? (
                    <>
                      <span className="font-bold block">First-Run Administrator Claim</span>
                      <span className="text-[#093C2D]/80">
                        No administrator account has been claimed yet. Claim the primary administrator account once to initialize platform governance.
                      </span>
                    </>
                  ) : adminStatus?.hasEnvPasscode ? (
                    <>
                      <span className="font-bold block">Environment-Protected Admin Access</span>
                      <span className="text-[#093C2D]/80">
                        Enter your administrator email and configured server passcode to open the Admin Dashboard.
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="font-bold block">Verified Administrator Sign In</span>
                      <span className="text-[#093C2D]/80">
                        Sign in with your claimed administrator email and password.
                      </span>
                    </>
                  )}
                </div>
              </div>

              <AnimatePresence mode="wait">
                {error && (
                  <motion.div
                    key={error}
                    initial={prefersReduced ? false : { opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
                    className="flex items-start gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3.5 py-2.5 text-xs text-[#093C2D]"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#093C2D]" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {needsClaim && (
                <div>
                  <label className="block text-xs font-semibold text-[#093C2D] mb-1">Administrator Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Primary Administrator"
                    className={inputCls}
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-1">Administrator Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@parkease.in"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-1">
                  {needsClaim ? 'Create Admin Password (min 8 characters)' : 'Admin Password / Passcode'}
                </label>
                <input
                  type="password"
                  required
                  minLength={needsClaim ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={inputCls}
                />
              </div>

              {needsClaim && (
                <div>
                  <label className="block text-xs font-semibold text-[#093C2D] mb-1">Confirm Admin Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className={inputCls}
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn-micro w-full inline-flex items-center justify-center gap-2 rounded-xl tangerine-cta px-4 py-3 text-sm font-bold disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {submitting
                    ? 'Authenticating...'
                    : needsClaim
                      ? 'Claim & Enter Admin Portal'
                      : 'Sign In to Admin Portal'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </motion.div>
  );
}
