import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Bell, CheckCheck, CalendarCheck2, XCircle, CreditCard, Building2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AppNotification } from '../types';

interface NotificationBellProps {
  unreadCount: number;
  notifications: AppNotification[];
  onRefresh: () => void;
  onOpenAllTab?: () => void;
}

export function NotificationBell({
  unreadCount,
  notifications,
  onRefresh,
  onOpenAllTab,
}: NotificationBellProps) {
  const prefersReduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  async function markOneRead(id: string) {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      onRefresh();
    } catch {
      // ignore
    }
  }

  async function markAllRead() {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      onRefresh();
    } catch {
      // ignore
    }
  }

  function iconForType(type: AppNotification['type']) {
    if (type === 'booking_cancelled') return <XCircle className="w-4 h-4 text-[#093C2D] shrink-0" />;
    if (type === 'payment_update') return <CreditCard className="w-4 h-4 text-[#093C2D] shrink-0" />;
    if (type === 'facility_status') return <Building2 className="w-4 h-4 text-[#093C2D] shrink-0" />;
    return <CalendarCheck2 className="w-4 h-4 text-[#093C2D] shrink-0" />;
  }

  return (
    <div ref={wrapRef} className="relative">
      <motion.button
        type="button"
        whileHover={prefersReduced ? undefined : { scale: 1.05 }}
        whileTap={prefersReduced ? undefined : { scale: 0.94 }}
        onClick={() => {
          setOpen((v) => !v);
          onRefresh();
        }}
        aria-label="Notifications"
        className="group relative p-2 rounded-xl border border-[#FFFFFF]/25 bg-[#093C2D] text-[#FFFFFF] hover:border-[#F28C28] hover:text-[#F28C28] transition-colors cursor-pointer"
      >
        <Bell className="w-4 h-4 transition-transform duration-200 group-hover:rotate-12" />
        {unreadCount > 0 && (
          <span className="animate-badge-pulse absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F28C28] text-[#093C2D] font-mono text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: -8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: 'top right' }}
            className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[#0F5C45]/20 bg-[#FFFFFF] text-[#093C2D] shadow-2xl z-50 overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[#FFFFFF]/15 bg-[#0F5C45] text-[#FFFFFF] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold">Notifications</h3>
                <p className="text-[11px] text-[#F28C28] font-mono tabular-nums">{unreadCount} unread</p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="btn-micro inline-flex items-center gap-1 text-[11px] font-semibold text-[#F28C28] hover:underline cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-[#0F5C45]/10">
              {notifications.length === 0 ? (
                <div className="py-8 px-4 text-center text-xs text-[#0F5C45]/75">No notifications yet.</div>
              ) : (
                notifications.slice(0, 8).map((n, idx) => (
                  <motion.button
                    key={n.id}
                    type="button"
                    initial={prefersReduced ? false : { opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.2, delay: idx * 0.03 }}
                    onClick={() => {
                      if (!n.is_read) markOneRead(n.id);
                    }}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors hover:bg-[#F2F7F5] cursor-pointer ${
                      n.is_read ? 'opacity-70' : 'bg-[#FEF3E6]/70'
                    }`}
                  >
                    <div className="mt-0.5 p-1.5 rounded-lg bg-[#F28C28]/25">{iconForType(n.type)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#093C2D] truncate">{n.title}</span>
                        {!n.is_read && <span className="w-2 h-2 rounded-full bg-[#F28C28] ring-1 ring-[#093C2D] shrink-0" />}
                      </div>
                      <p className="text-[11px] text-[#093C2D]/80 mt-0.5 leading-relaxed">{n.message}</p>
                      <div className="text-[10px] font-mono text-[#0F5C45]/70 mt-1">
                        {new Date(n.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                      </div>
                    </div>
                  </motion.button>
                ))
              )}
            </div>

            {onOpenAllTab && (
              <div className="px-4 py-2.5 border-t border-[#0F5C45]/10 bg-[#F2F7F5] text-center">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenAllTab();
                  }}
                  className="btn-micro text-xs font-semibold text-[#0F5C45] hover:underline cursor-pointer"
                >
                  Open Full Notifications Center
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface NotificationsPanelProps {
  notifications: AppNotification[];
  loading?: boolean;
  onRefresh: () => void;
}

export function NotificationsPanel({ notifications, loading, onRefresh }: NotificationsPanelProps) {
  const prefersReduced = useReducedMotion();
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  async function markOneRead(id: string) {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      onRefresh();
    } catch {
      // ignore
    }
  }

  async function markAllRead() {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      onRefresh();
    } catch {
      // ignore
    }
  }

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#093C2D]">Notifications</h2>
          <p className="text-xs text-[#0F5C45]/80 mt-0.5">
            Live alerts for slot bookings, payments, cancellations, and facility status updates
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl tangerine-cta px-3.5 py-2 text-xs font-bold cursor-pointer"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark All Read ({unreadCount})</span>
          </button>
        )}
      </div>

      <div className="white-card rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 rounded-xl skeleton-shimmer" />
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#0F5C45]/75">
            <Bell className="w-8 h-8 text-[#0F5C45]/35 mx-auto mb-2" />
            No notifications received yet.
          </div>
        ) : (
          <div className="divide-y divide-[#0F5C45]/10">
            {notifications.map((n, idx) => (
              <motion.div
                key={n.id}
                initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.25) }}
                className={`px-5 py-4 flex items-start justify-between gap-4 transition-colors ${
                  n.is_read ? 'opacity-75' : 'bg-[#FEF3E6]/65'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {!n.is_read && <span className="w-2 h-2 rounded-full bg-[#F28C28] ring-1 ring-[#093C2D] shrink-0" />}
                    <span className="text-sm font-bold text-[#093C2D]">{n.title}</span>
                  </div>
                  <p className="text-xs text-[#093C2D]/80 leading-relaxed">{n.message}</p>
                  <div className="text-[11px] font-mono text-[#0F5C45]/70">
                    {new Date(n.created_at).toLocaleString('en-IN')}
                  </div>
                </div>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markOneRead(n.id)}
                    className="btn-micro rounded-lg border border-[#0F5C45]/25 bg-[#F2F7F5] px-2.5 py-1 text-[11px] font-semibold text-[#093C2D] hover:bg-[#F28C28] shrink-0 cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
              </motion.div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );
}
