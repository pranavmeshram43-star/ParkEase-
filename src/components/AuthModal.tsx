import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X, ShieldCheck, Car, Building2, AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { ParkEaseLogo } from './ParkEaseLogo';
import type { User } from '../types';

interface AuthModalProps {
  initialMode?: 'login' | 'register' | 'admin';
  initialRegRole?: 'customer' | 'owner';
  onClose: () => void;
  onAuthenticated: (token: string, user: User) => void;
  onOpenAdminLogin?: () => void;
}

interface AdminStatusResponse {
  hasEnvPasscode: boolean;
  hasClaimedAdmin: boolean;
  claimedEmailHint: string | null;
}

export function AuthModal({
  initialMode = 'login',
  initialRegRole = 'customer',
  onClose,
  onAuthenticated,
  onOpenAdminLogin,
}: AuthModalProps) {
  const prefersReduced = useReducedMotion();
  const [tab, setTab] = useState<'login' | 'register' | 'admin'>(initialMode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form
  const [regRole, setRegRole] = useState<'customer' | 'owner'>(initialRegRole);
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPlate, setRegPlate] = useState('');
  const [regModel, setRegModel] = useState('');

  // Admin portal state
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [adminStatusLoading, setAdminStatusLoading] = useState(false);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');

  useEffect(() => {
    setTab(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setRegRole(initialRegRole);
  }, [initialRegRole]);

  useEffect(() => {
    if (tab !== 'admin') return;
    let active = true;
    setAdminStatusLoading(true);
    apiFetch<AdminStatusResponse>('/api/auth/admin-status')
      .then((res) => {
        if (!active) return;
        setAdminStatus(res);
      })
      .catch(() => {
        if (active) setAdminStatus({ hasEnvPasscode: false, hasClaimedAdmin: false, claimedEmailHint: null });
      })
      .finally(() => {
        if (active) setAdminStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tab]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: regName,
          email: regEmail,
          password: regPassword,
          role: regRole,
          phone: regPhone,
          vehiclePlate: regRole === 'customer' ? regPlate : '',
          vehicleModel: regRole === 'customer' ? regModel : '',
        }),
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to register account.');
    } finally {
      setLoading(false);
    }
  }

  async function handleAdminSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const needsClaim = adminStatus && !adminStatus.hasEnvPasscode && !adminStatus.hasClaimedAdmin;

    if (needsClaim) {
      if (adminPassword.length < 8) {
        setError('Administrator password must be at least 8 characters.');
        return;
      }
      if (adminPassword !== adminConfirm) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint = needsClaim ? '/api/auth/admin-claim' : '/api/auth/admin-login';
      const payload = needsClaim
        ? { name: adminName, email: adminEmail, password: adminPassword }
        : { email: adminEmail, password: adminPassword };

      const res = await apiFetch<{ token: string; user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Administrator authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  const needsAdminClaim = Boolean(adminStatus && !adminStatus.hasEnvPasscode && !adminStatus.hasClaimedAdmin);
  const inputCls =
    'input-micro w-full rounded-xl border border-[#0F5C45]/20 bg-[#F2F7F5] px-3.5 py-2.5 text-sm text-[#093C2D] placeholder:text-[#0F5C45]/45 focus:border-[#0F5C45] focus:ring-2 focus:ring-[#F28C28] focus:outline-none';

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={prefersReduced ? undefined : { opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#093C2D]/70 backdrop-blur-sm p-4"
    >
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, scale: 0.95, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={prefersReduced ? undefined : { opacity: 0, scale: 0.96, y: 10 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="white-card rounded-2xl w-full max-w-md overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 bg-[#0F5C45] text-[#FFFFFF]">
          <div className="flex items-center gap-3 min-w-0">
            <ParkEaseLogo variant="icon" theme="on-emerald" size="sm" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold truncate">
                {tab === 'admin' ? 'Administrator Access' : 'ParkEase Account Access'}
              </h2>
              <p className="text-xs text-[#FFFFFF]/80 mt-0.5 truncate">
                {tab === 'admin'
                  ? 'Secure administrator claim and governance sign-in'
                  : 'Smart Parking. Simplified.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="btn-micro p-1.5 rounded-lg text-[#FFFFFF]/80 hover:text-[#F28C28] hover:bg-[#093C2D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {tab !== 'admin' ? (
          <div className="px-6 pt-4">
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F2F7F5] border border-[#0F5C45]/12 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError('');
                }}
                className={`btn-micro py-2 px-3 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer ${
                  tab === 'login' ? 'bg-[#0F5C45] text-[#FFFFFF]' : 'text-[#093C2D]/75 hover:text-[#093C2D]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError('');
                }}
                className={`btn-micro py-2 px-3 text-xs font-bold rounded-lg whitespace-nowrap cursor-pointer ${
                  tab === 'register' ? 'bg-[#0F5C45] text-[#FFFFFF]' : 'text-[#093C2D]/75 hover:text-[#093C2D]'
                }`}
              >
                Create Account
              </button>
            </div>
          </div>
        ) : (
          <div className="px-6 pt-4">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError('');
              }}
              className="btn-micro inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F5C45] hover:text-[#093C2D] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Driver &amp; Owner Sign In</span>
            </button>
          </div>
        )}

        <div className="p-6 max-h-[80vh] overflow-y-auto">
          <AnimatePresence mode="wait">
            {error && (
              <motion.div
                key={error}
                initial={prefersReduced ? false : { opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="mb-4 flex items-start gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3.5 py-2.5 text-xs text-[#093C2D]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#093C2D]" />
                <span>{error}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {tab === 'login' && (
            <motion.form
              key="auth-login"
              initial={prefersReduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              onSubmit={handleLogin}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="aarav.deshmukh@example.in"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  className={inputCls}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl tangerine-cta px-4 py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              </button>
              <div className="pt-2 border-t border-[#0F5C45]/12 flex flex-col items-center gap-2 text-xs text-[#0F5C45]/80">
                <div>
                  New to ParkEase?{' '}
                  <button
                    type="button"
                    onClick={() => setTab('register')}
                    className="text-[#093C2D] font-bold underline hover:text-[#0F5C45] cursor-pointer"
                  >
                    Create Account
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenAdminLogin) {
                      onClose();
                      onOpenAdminLogin();
                    } else {
                      setTab('admin');
                      setError('');
                    }
                  }}
                  className="text-[11px] font-medium text-[#0F5C45]/75 hover:text-[#093C2D] underline cursor-pointer"
                >
                  Administrator Sign In / First-Run Claim
                </button>
              </div>
            </motion.form>
          )}

          {tab === 'register' && (
            <motion.form
              key="auth-register"
              initial={prefersReduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              onSubmit={handleRegister}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-1.5">Account Role</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRegRole('customer')}
                    className={`btn-micro flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-bold cursor-pointer ${
                      regRole === 'customer'
                        ? 'border-[#093C2D] bg-[#F28C28] text-[#093C2D]'
                        : 'border-[#0F5C45]/15 bg-[#F2F7F5] text-[#093C2D]/75 hover:border-[#0F5C45]/45'
                    }`}
                  >
                    <Car className="w-4 h-4 shrink-0" />
                    <span>Customer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegRole('owner')}
                    className={`btn-micro flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-bold cursor-pointer ${
                      regRole === 'owner'
                        ? 'border-[#093C2D] bg-[#F28C28] text-[#093C2D]'
                        : 'border-[#0F5C45]/15 bg-[#F2F7F5] text-[#093C2D]/75 hover:border-[#0F5C45]/45'
                    }`}
                  >
                    <Building2 className="w-4 h-4 shrink-0" />
                    <span>Parking Owner</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#093C2D] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Aarav Deshmukh"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#093C2D] mb-1">Phone</label>
                  <input
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="+91 98230 12345"
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="aarav@example.in"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#093C2D] mb-1">Password (min 6 characters)</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Create a secure password"
                  className={inputCls}
                />
              </div>

              {regRole === 'customer' && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-[#093C2D] mb-1">License Plate</label>
                    <input
                      type="text"
                      value={regPlate}
                      onChange={(e) => setRegPlate(e.target.value.toUpperCase())}
                      placeholder="MH31AB1234"
                      className={`${inputCls} font-mono uppercase`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#093C2D] mb-1">Vehicle Model</label>
                    <input
                      type="text"
                      value={regModel}
                      onChange={(e) => setRegModel(e.target.value)}
                      placeholder="Tata Nexon EV"
                      className={inputCls}
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl tangerine-cta px-4 py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {loading
                    ? 'Creating account...'
                    : regRole === 'owner'
                      ? 'Register as Parking Owner'
                      : 'Register as Customer'}
                </span>
              </button>
            </motion.form>
          )}

          {tab === 'admin' && (
            <div>
              {adminStatusLoading ? (
                <div className="py-8 flex flex-col items-center gap-2 text-xs text-[#0F5C45]/75">
                  <Loader2 className="w-5 h-5 animate-spin text-[#0F5C45]" />
                  <span>Checking administrator configuration...</span>
                </div>
              ) : (
                <motion.form
                  key="auth-admin"
                  initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2 }}
                  onSubmit={handleAdminSubmit}
                  className="space-y-3.5"
                >
                  <div className="flex items-start gap-2.5 rounded-xl border border-[#0F5C45]/15 bg-[#F2F7F5] p-3.5 text-xs text-[#093C2D]">
                    <ShieldCheck className="w-4 h-4 text-[#0F5C45] shrink-0 mt-0.5" />
                    <div>
                      {needsAdminClaim ? (
                        <>
                          <span className="font-bold block">First-Run Administrator Claim</span>
                          <span className="text-[#093C2D]/80">
                            No server passcode is set yet. Claim the primary administrator account below to unlock system governance.
                          </span>
                        </>
                      ) : adminStatus?.hasEnvPasscode ? (
                        <>
                          <span className="font-bold block">Environment-Protected Admin Portal</span>
                          <span className="text-[#093C2D]/80">
                            Sign in using your administrator email and configured server passcode.
                          </span>
                        </>
                      ) : (
                        <>
                          <span className="font-bold block">Administrator Sign In</span>
                          <span className="text-[#093C2D]/80">
                            Enter your claimed administrator email and password.
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {needsAdminClaim && (
                    <div>
                      <label className="block text-xs font-semibold text-[#093C2D] mb-1">Administrator Name</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        value={adminName}
                        onChange={(e) => setAdminName(e.target.value)}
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
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@parkease.com"
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#093C2D] mb-1">
                      {needsAdminClaim ? 'Create Admin Password (min 8 chars)' : 'Admin Password / Passcode'}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={needsAdminClaim ? 8 : 1}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="••••••••"
                      className={inputCls}
                    />
                  </div>

                  {needsAdminClaim && (
                    <div>
                      <label className="block text-xs font-semibold text-[#093C2D] mb-1">Confirm Admin Password</label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={adminConfirm}
                        onChange={(e) => setAdminConfirm(e.target.value)}
                        placeholder="••••••••"
                        className={inputCls}
                      />
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl tangerine-cta px-4 py-2.5 text-sm font-bold disabled:opacity-60 cursor-pointer"
                  >
                    {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>
                      {loading
                        ? 'Verifying...'
                        : needsAdminClaim
                          ? 'Claim & Enter Admin Dashboard'
                          : 'Sign In to Admin Dashboard'}
                    </span>
                  </button>
                </motion.form>
              )}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
