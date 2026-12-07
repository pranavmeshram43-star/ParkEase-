import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Car,
  Clock,
  Eye,
  ImageOff,
  Loader2,
  Lock,
  MapPin,
  Minus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Umbrella,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import { apiStreamSse, ApiError } from '../lib/api';
import { FacilityDetailModal } from './FacilityDetailModal';
import type { CopilotChatResponse, CopilotMessage, ParkingLocation, User } from '../types';

interface FloatingCopilotProps {
  user: User | null;
  isOpen: boolean;
  isMinimized: boolean;
  hasBottomNav: boolean;
  startTime: string;
  endTime: string;
  vehicleTypeFilter: string;
  maxBudget: string;
  evRequired: boolean;
  coveredRequired: boolean;
  savedIds: Set<string>;
  onOpen: () => void;
  onMinimize: () => void;
  onClose: () => void;
  onToggleSave: (locationId: string) => void;
  onOpenBooking: (location: ParkingLocation) => void;
  onRequireAuth: (mode?: 'login' | 'register') => void;
  onExplore: () => void;
}

const MAX_MSG_LEN = 500;
const NON_RETRYABLE_ERROR_CODES = new Set(['AI_RATE_LIMIT', 'RATE_LIMITED', 'AI_AUTH_ERROR', 'AI_NOT_CONFIGURED']);

const SUGGESTED_QUESTIONS_BY_ROLE: Record<'customer' | 'owner' | 'admin', string[]> = {
  customer: [
    'Which Sitabuldi parking hubs have open EV charging bays right now?',
    'Find covered 4-wheeler parking in Nagpur under ₹50/hr',
    'Are there any 2-wheeler parking slots available near Dharampeth?',
    'Compare MIHAN and Sadar parking prices and open slots',
  ],
  owner: [
    'Which Nagpur zones currently have the highest available EV bays?',
    'Compare average hourly parking rates across Sitabuldi and MIHAN',
    'Which facilities currently offer covered 4-wheeler parking?',
    'How many approved Nagpur hubs have open slots right now?',
  ],
  admin: [
    'Summarize live approved Nagpur parking availability and pricing range',
    'Which Nagpur facilities currently have open EV charging bays?',
    'List available 2-wheeler compatible hubs in Dharampeth and Sadar',
    'What is the cheapest currently open parking lot in Nagpur?',
  ],
};

function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function formatWindowSummary(startIso: string, endIso: string): string {
  const s = new Date(startIso);
  const e = new Date(endIso);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return 'Current 2-hour window';
  return `${s.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${s.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  })} – ${e.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;
}

/**
 * Original ParkEase AI emblem: geometric smart-bay shield + curved guidance lane + 4-point intelligence spark.
 */
export function ParkEaseAiIcon({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Orbital signal arc */}
      <path
        d="M7.5 18C7.5 12.2 12.2 7.5 18 7.5C20.9 7.5 23.5 8.68 25.4 10.6"
        stroke="#F28C28"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M28.5 18C28.5 23.8 23.8 28.5 18 28.5C15.1 28.5 12.5 27.32 10.6 25.4"
        stroke="rgba(255,255,255,0.65)"
        strokeWidth="1.9"
        strokeLinecap="round"
      />

      {/* Precision parking bay arch + P pillar */}
      <path
        d="M12.6 24.4V11.8H18.4C21.25 11.8 23.1 13.45 23.1 16C23.1 18.55 21.25 20.2 18.4 20.2H15.5V24.4H12.6ZM15.5 17.7H18.1C19.45 17.7 20.25 17.02 20.25 16C20.25 14.98 19.45 14.3 18.1 14.3H15.5V17.7Z"
        fill="#FFFFFF"
      />

      {/* 4-point AI intelligence spark */}
      <path
        d="M27.2 6.8L28.1 9.6L30.9 10.5L28.1 11.4L27.2 14.2L26.3 11.4L23.5 10.5L26.3 9.6L27.2 6.8Z"
        fill="#F28C28"
      />
    </svg>
  );
}

export function FloatingCopilot({
  user,
  isOpen,
  isMinimized,
  hasBottomNav,
  startTime,
  endTime,
  vehicleTypeFilter,
  maxBudget,
  evRequired,
  coveredRequired,
  savedIds,
  onOpen,
  onMinimize,
  onClose,
  onToggleSave,
  onOpenBooking,
  onRequireAuth,
  onExplore,
}: FloatingCopilotProps) {
  const prefersReduced = useReducedMotion();
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState('');
  const [canRetryError, setCanRetryError] = useState(true);
  const [detailLocation, setDetailLocation] = useState<ParkingLocation | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const [showTooltip, setShowTooltip] = useState(false);
  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const panelVisible = isOpen && !isMinimized;

  useEffect(() => {
    if (panelVisible) {
      scrollAnchorRef.current?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'end' });
    }
  }, [messages, loading, panelVisible, prefersReduced]);

  // Reset conversation and abort active stream cleanly when active user changes
  useEffect(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    inFlightRef.current = false;
    setLoading(false);
    setStreamingMsgId(null);
    setMessages([]);
    setError('');
    setLastFailedPrompt('');
    setCanRetryError(true);
    setInput('');
  }, [user?.id]);

  // Safe spacing above bottom nav on mobile when logged in, and flush with safe-area padding otherwise
  const bottomOffsetCls = hasBottomNav
    ? 'bottom-[calc(4.85rem+env(safe-area-inset-bottom))] lg:bottom-6'
    : 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))]';

  const suggestedQuestions =
    user ? SUGGESTED_QUESTIONS_BY_ROLE[user.role] || SUGGESTED_QUESTIONS_BY_ROLE.customer : [];

  async function sendQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (inFlightRef.current || loading || !user) return;
    if (trimmed.length < 2) {
      setError('Please enter a parking question of at least 2 characters.');
      setCanRetryError(false);
      return;
    }
    if (trimmed.length > MAX_MSG_LEN) {
      setError(`Please keep questions under ${MAX_MSG_LEN} characters.`);
      setCanRetryError(false);
      return;
    }

    inFlightRef.current = true;
    setError('');
    setLastFailedPrompt('');
    setCanRetryError(true);

    const userMsg: CopilotMessage = {
      id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };
    const assistantMsgId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const historySnapshot = messages
      .filter((m) => !m.error && m.text.trim().length > 0)
      .slice(-4)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setStreamingMsgId(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const budgetNum = maxBudget.trim() && Number(maxBudget) > 0 ? Number(maxBudget) : undefined;
      let hasStreamedAnyText = false;

      const res = await apiStreamSse<CopilotChatResponse>(
        '/api/copilot/chat/stream',
        {
          message: trimmed,
          history: historySnapshot,
          context: {
            vehicleType: vehicleTypeFilter === '2w' || vehicleTypeFilter === '4w' ? vehicleTypeFilter : 'all',
            maxBudget: budgetNum,
            evRequired,
            coveredRequired,
            startTime,
            endTime,
          },
        },
        {
          signal: controller.signal,
          timeoutMs: 20_000,
          onChunk: (delta) => {
            if (controller.signal.aborted) return;
            if (!hasStreamedAnyText) {
              hasStreamedAnyText = true;
              setStreamingMsgId(assistantMsgId);
              setMessages((prev) => [
                ...prev,
                {
                  id: assistantMsgId,
                  role: 'model',
                  text: delta,
                  timestamp: new Date().toISOString(),
                },
              ]);
            } else {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, text: m.text + delta } : m)),
              );
            }
          },
        },
      );

      if (controller.signal.aborted) return;

      setMessages((prev) => {
        const exists = prev.some((m) => m.id === assistantMsgId);
        const completedMsg: CopilotMessage = {
          id: assistantMsgId,
          role: 'model',
          text: res.reply,
          timestamp: new Date().toISOString(),
          matchedFacilities: Array.isArray(res.matchedFacilities) ? res.matchedFacilities : [],
          followUpSuggestions: Array.isArray(res.followUpSuggestions) ? res.followUpSuggestions : [],
        };
        if (exists) {
          return prev.map((m) => (m.id === assistantMsgId ? completedMsg : m));
        }
        return [...prev, completedMsg];
      });
    } catch (err) {
      if (controller.signal.aborted && !hasTimeoutError(err)) {
        return;
      }
      // Remove incomplete partial bubble if stream failed before finishing
      setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));

      let errMsg = 'Unable to reach Gemini AI Copilot right now. Please try again.';
      let retryAllowed = true;
      if (err instanceof ApiError) {
        errMsg = err.message;
        if (err.status === 429 || (err.code && NON_RETRYABLE_ERROR_CODES.has(err.code))) {
          retryAllowed = false;
        }
      } else if (hasTimeoutError(err)) {
        errMsg = 'Gemini AI took too long to respond. Please try a shorter question.';
      }
      setError(errMsg);
      setCanRetryError(retryAllowed);
      setLastFailedPrompt(retryAllowed ? trimmed : '');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      inFlightRef.current = false;
      setLoading(false);
      setStreamingMsgId(null);
    }
  }

  function hasTimeoutError(err: unknown): boolean {
    return err instanceof Error && (err.name === 'TimeoutError' || err.message.toLowerCase().includes('timed out'));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  const hasActiveSession = isMinimized && messages.length > 0;

  return (
    <>
      {/* Circular Floating AI Copilot Launcher (bottom-right) */}
      <AnimatePresence>
        {!panelVisible && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, scale: 0.85, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.85, y: 12 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            className={`fixed right-4 sm:right-6 ${bottomOffsetCls} z-40 flex items-center gap-3`}
          >
            {/* Subtle Tooltip */}
            <AnimatePresence>
              {showTooltip && (
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, x: 8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: 6 }}
                  transition={{ duration: 0.16 }}
                  role="tooltip"
                  className="pointer-events-none hidden sm:flex items-center gap-1.5 rounded-xl bg-[#093C2D] text-[#FFFFFF] border border-[#F28C28]/45 px-3 py-1.5 text-xs font-semibold shadow-lg whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#F28C28]" />
                  <span>{hasActiveSession ? 'Resume ParkEase AI' : 'Ask ParkEase AI'}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <button
              type="button"
              onClick={onOpen}
              onMouseEnter={() => setShowTooltip(true)}
              onMouseLeave={() => setShowTooltip(false)}
              onFocus={() => setShowTooltip(true)}
              onBlur={() => setShowTooltip(false)}
              aria-label="Ask ParkEase AI"
              title="Ask ParkEase AI"
              className="group relative animate-float-slow w-14 h-14 sm:w-[60px] sm:h-[60px] rounded-full flex items-center justify-center bg-gradient-to-br from-[#137055] via-[#0F5C45] to-[#093C2D] border border-[#FFFFFF]/35 ring-2 ring-[#F28C28]/70 shadow-[0_12px_30px_-6px_rgba(9,60,45,0.6),0_0_24px_-4px_rgba(242,140,40,0.48)] hover:scale-105 hover:ring-[#F28C28] hover:shadow-[0_16px_36px_-6px_rgba(9,60,45,0.72),0_0_30px_-2px_rgba(242,140,40,0.72)] active:scale-95 transition-all duration-200 cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-[#F28C28]"
            >
              {/* Soft outer ambient halo */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1.5 rounded-full bg-gradient-to-tr from-[#F28C28]/25 via-transparent to-[#137055]/30 blur-md opacity-75 group-hover:opacity-100 transition-opacity duration-300"
              />
              <ParkEaseAiIcon className="relative w-8 h-8 sm:w-9 sm:h-9 transition-transform duration-200 group-hover:rotate-3 group-hover:scale-105" />

              {/* Minimized active chat badge */}
              {hasActiveSession && (
                <span
                  aria-label={`${messages.length} messages in minimized chat`}
                  className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-[#F28C28] text-[#093C2D] font-mono text-[10px] font-extrabold flex items-center justify-center border-2 border-[#FFFFFF] shadow-sm"
                >
                  {messages.length}
                </span>
              )}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Copilot Chat Panel / Responsive Drawer */}
      <AnimatePresence>
        {panelVisible && (
          <motion.aside
            role="dialog"
            aria-label="ParkEase AI Copilot"
            initial={prefersReduced ? false : { opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            className={`fixed inset-x-3 sm:inset-x-auto sm:right-6 ${bottomOffsetCls} z-40 sm:w-[430px] max-w-[calc(100vw-1.5rem)] h-[min(620px,calc(100dvh-7.5rem))] flex flex-col rounded-2xl overflow-hidden bg-[#FFFFFF] border border-[#0F5C45]/25 shadow-[0_28px_64px_-16px_rgba(9,60,45,0.48),0_0_0_1px_rgba(15,92,69,0.08)]`}
          >
            {/* Emerald Drawer Header */}
            <div className="bg-gradient-to-r from-[#093C2D] via-[#0F5C45] to-[#137055] text-[#FFFFFF] px-4 py-3.5 border-b border-[#FFFFFF]/15 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#093C2D]/70 border border-[#F28C28]/50 flex items-center justify-center shrink-0 shadow-xs">
                  <ParkEaseAiIcon className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-display text-base font-semibold text-[#FFFFFF] truncate">
                      ParkEase AI Copilot
                    </h2>
                  </div>
                  <p className="text-[10px] font-mono text-[#F28C28] flex items-center gap-1 truncate">
                    <Sparkles className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">Gemini Live · Nagpur Parking</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {user && messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      abortControllerRef.current?.abort();
                      abortControllerRef.current = null;
                      inFlightRef.current = false;
                      setLoading(false);
                      setStreamingMsgId(null);
                      setMessages([]);
                      setError('');
                      setLastFailedPrompt('');
                      setCanRetryError(true);
                    }}
                    title="Clear chat"
                    aria-label="Clear chat"
                    className="btn-micro p-1.5 rounded-lg text-[#FFFFFF]/75 hover:text-[#F28C28] hover:bg-[#FFFFFF]/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onMinimize}
                  title="Minimize"
                  aria-label="Minimize Copilot"
                  className="btn-micro p-1.5 rounded-lg text-[#FFFFFF]/80 hover:text-[#FFFFFF] hover:bg-[#FFFFFF]/12 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  title="Close"
                  aria-label="Close Copilot"
                  className="btn-micro p-1.5 rounded-lg text-[#FFFFFF]/80 hover:text-[#F28C28] hover:bg-[#FFFFFF]/12 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {!user ? (
              /* Unauthenticated Gate inside Drawer */
              <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center space-y-5 bg-[#FFFFFF]">
                <div className="w-14 h-14 rounded-2xl bg-[#0F5C45] flex items-center justify-center shadow-md border border-[#F28C28]/45">
                  <ParkEaseAiIcon className="w-9 h-9" />
                </div>
                <div className="space-y-2 max-w-xs">
                  <p className="text-[11px] font-mono font-bold uppercase tracking-widest text-[#F28C28]">
                    Ask ParkEase AI
                  </p>
                  <h3 className="font-display text-xl font-semibold text-[#093C2D]">
                    Sign In for Live Nagpur Parking Advice
                  </h3>
                  <p className="text-xs text-[#093C2D]/75 leading-relaxed">
                    Check real-time Nagpur bay availability, EV chargers, covered garages, and hourly rates powered by
                    Google Gemini and live SQLite inventory.
                  </p>
                </div>

                <div className="w-full max-w-xs space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onRequireAuth('login')}
                    className="btn-micro w-full inline-flex items-center justify-center gap-2 rounded-xl tangerine-cta px-4 py-2.5 text-xs cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Sign In to Continue</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onRequireAuth('register')}
                      className="btn-micro rounded-xl border border-[#0F5C45]/25 px-3 py-2 text-xs font-semibold text-[#0F5C45] hover:border-[#F28C28] hover:bg-[#FEF3E6] cursor-pointer"
                    >
                      Create Account
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onMinimize();
                        onExplore();
                      }}
                      className="btn-micro rounded-xl bg-[#F2F7F5] px-3 py-2 text-xs font-semibold text-[#093C2D] hover:bg-[#E5EFE9] cursor-pointer"
                    >
                      Browse Map
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Active Window Context + Suggested Prompts */}
                <div className="px-3.5 py-2.5 bg-[#F2F7F5] border-b border-[#0F5C45]/12 space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#093C2D]/70">
                    <span className="inline-flex items-center gap-1 truncate">
                      <Clock className="w-3 h-3 text-[#F28C28] shrink-0" />
                      <span className="truncate">{formatWindowSummary(startTime, endTime)}</span>
                    </span>
                    <span className="font-bold uppercase tracking-wider text-[#0F5C45] shrink-0">Nagpur Live</span>
                  </div>

                  {messages.length === 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {suggestedQuestions.slice(0, 3).map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={loading}
                          onClick={() => void sendQuestion(q)}
                          className="btn-micro text-left rounded-lg border border-[#0F5C45]/20 bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#093C2D] hover:border-[#F28C28] hover:bg-[#FEF3E6] disabled:opacity-50 cursor-pointer line-clamp-1"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Conversation Feed */}
                <div className="flex-1 overflow-y-auto p-3.5 space-y-4 bg-[#FFFFFF]">
                  {messages.length === 0 && !loading && (
                    <div className="py-8 text-center max-w-xs mx-auto space-y-2.5">
                      <div className="w-11 h-11 rounded-2xl bg-[#0F5C45] flex items-center justify-center mx-auto shadow-xs">
                        <ParkEaseAiIcon className="w-7 h-7" />
                      </div>
                      <h3 className="font-display text-base font-semibold text-[#093C2D]">
                        Ask anything about Nagpur parking
                      </h3>
                      <p className="text-xs text-[#093C2D]/70 leading-relaxed">
                        Grounded in live SQLite slot availability, hourly rates, EV bays, covered shelters, and 2W/4W
                        fit across approved Nagpur facilities.
                      </p>
                    </div>
                  )}

                  {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-2`}>
                        <div className={`flex items-start gap-2 max-w-[92%] ${isUser ? 'flex-row-reverse' : ''}`}>
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isUser ? 'bg-[#F28C28] text-[#093C2D]' : 'bg-[#0F5C45] text-[#FFFFFF]'
                            }`}
                          >
                            {isUser ? <UserIcon className="w-3.5 h-3.5" /> : <ParkEaseAiIcon className="w-5 h-5" />}
                          </div>

                          <div
                            className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                              isUser
                                ? 'bg-[#0F5C45] text-[#FFFFFF] rounded-tr-sm'
                                : 'bg-[#F2F7F5] border border-[#0F5C45]/15 text-[#093C2D] rounded-tl-sm'
                            }`}
                          >
                            <div>
                              {msg.text}
                              {msg.id === streamingMsgId && (
                                <span
                                  aria-hidden="true"
                                  className="inline-block w-1.5 h-3.5 ml-1 align-middle bg-[#F28C28] animate-pulse rounded-xs"
                                />
                              )}
                            </div>
                            <div
                              className={`mt-1 text-[10px] font-mono ${
                                isUser ? 'text-[#FFFFFF]/65 text-right' : 'text-[#093C2D]/50'
                              }`}
                            >
                              {msg.id === streamingMsgId ? 'Streaming...' : formatTimeShort(msg.timestamp)}
                            </div>
                          </div>
                        </div>

                        {/* Grounded SQLite Facility Cards */}
                        {!isUser && msg.matchedFacilities && msg.matchedFacilities.length > 0 && (
                          <div className="w-full pl-9 space-y-2">
                            {msg.matchedFacilities.map((loc) => {
                              const coverUrl =
                                (Array.isArray(loc.image_urls) && loc.image_urls[0]) || loc.image_url || '';
                              const hasPhoto = Boolean(coverUrl) && !imgErrors[loc.id];
                              const hasEv = Boolean(loc.has_ev || Number(loc.available_ev_slots || 0) > 0);
                              const hasCovered = Boolean(
                                loc.has_covered ||
                                  Number(loc.available_covered_slots || 0) > 0 ||
                                  loc.amenities.some(
                                    (a) => a.toLowerCase().includes('cover') || a.toLowerCase().includes('shade'),
                                  ),
                              );

                              return (
                                <div
                                  key={`${msg.id}-${loc.id}`}
                                  className="rounded-xl border border-[#0F5C45]/20 bg-[#FFFFFF] overflow-hidden shadow-xs flex flex-col"
                                >
                                  <div className="flex items-stretch gap-2.5 p-2.5">
                                    <div className="w-16 h-16 rounded-lg bg-[#093C2D] overflow-hidden shrink-0 flex items-center justify-center">
                                      {hasPhoto ? (
                                        <img
                                          src={coverUrl}
                                          alt={loc.name}
                                          referrerPolicy="no-referrer"
                                          onError={() => setImgErrors((prev) => ({ ...prev, [loc.id]: true }))}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <ImageOff className="w-4 h-4 text-[#F28C28]/80" />
                                      )}
                                    </div>

                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <div className="flex items-start justify-between gap-2">
                                        <h4 className="font-display text-xs font-semibold text-[#093C2D] leading-snug truncate">
                                          {loc.name}
                                        </h4>
                                        <span className="font-mono text-[11px] font-extrabold text-[#F28C28] shrink-0">
                                          ₹{loc.price_per_hour.toFixed(0)}/hr
                                        </span>
                                      </div>

                                      <p className="text-[10px] text-[#093C2D]/70 flex items-center gap-1 truncate">
                                        <MapPin className="w-3 h-3 text-[#0F5C45] shrink-0" />
                                        <span className="truncate">{loc.address}</span>
                                      </p>

                                      <div className="flex flex-wrap items-center gap-2 text-[10px] pt-0.5">
                                        <span className="font-mono font-bold text-[#0F5C45]">
                                          {loc.available_slots}/{loc.total_slots} open
                                        </span>
                                        <span className="inline-flex items-center gap-0.5 text-[#093C2D]/75">
                                          <Car className="w-3 h-3 text-[#0F5C45]" />
                                          {loc.vehicle_types || '2W & 4W'}
                                        </span>
                                        {hasEv && (
                                          <span className="inline-flex items-center gap-0.5 text-[#0F5C45] font-semibold">
                                            <Zap className="w-3 h-3 text-[#F28C28]" /> EV
                                          </span>
                                        )}
                                        {hasCovered && (
                                          <span className="inline-flex items-center gap-0.5 text-[#0F5C45] font-semibold">
                                            <Umbrella className="w-3 h-3 text-[#0F5C45]" /> Covered
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="px-2.5 py-1.5 bg-[#F2F7F5] border-t border-[#0F5C45]/10 flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setDetailLocation(loc)}
                                      className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#FFFFFF] px-2 py-1 text-[10px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>Details</span>
                                    </button>

                                    {user.role === 'customer' && (
                                      <button
                                        type="button"
                                        onClick={() => onOpenBooking(loc)}
                                        className="btn-micro rounded-lg tangerine-cta px-2.5 py-1 text-[10px] cursor-pointer"
                                      >
                                        Book Now
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Dynamic Follow-up Suggestions */}
                        {!isUser && msg.followUpSuggestions && msg.followUpSuggestions.length > 0 && (
                          <div className="pl-9 flex flex-wrap gap-1.5">
                            {msg.followUpSuggestions.map((sug) => (
                              <button
                                key={`${msg.id}-${sug}`}
                                type="button"
                                disabled={loading}
                                onClick={() => void sendQuestion(sug)}
                                className="btn-micro rounded-lg border border-[#0F5C45]/20 bg-[#E5EFE9]/75 px-2 py-1 text-[10px] font-semibold text-[#0F5C45] hover:border-[#F28C28] hover:bg-[#FEF3E6] disabled:opacity-50 cursor-pointer"
                              >
                                {sug}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {loading && !streamingMsgId && (
                    <div className="flex items-start gap-2">
                      <div className="w-7 h-7 rounded-lg bg-[#0F5C45] flex items-center justify-center shrink-0">
                        <ParkEaseAiIcon className="w-5 h-5" />
                      </div>
                      <div className="rounded-2xl rounded-tl-sm bg-[#F2F7F5] border border-[#0F5C45]/15 px-3.5 py-2.5 text-xs text-[#093C2D] inline-flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F5C45]" />
                        <span>Checking Nagpur bays with Gemini...</span>
                      </div>
                    </div>
                  )}

                  <div ref={scrollAnchorRef} />
                </div>

                {/* Error Alert */}
                <AnimatePresence>
                  {error && (
                    <motion.div
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 4 }}
                      className="mx-3.5 mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3 py-2 text-[11px] text-[#093C2D] shrink-0"
                    >
                      <div className="flex items-start gap-1.5 min-w-0 flex-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#F28C28] mt-0.5" />
                        <span className="leading-snug">{error}</span>
                      </div>
                      {lastFailedPrompt && canRetryError && (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void sendQuestion(lastFailedPrompt)}
                          className="btn-micro inline-flex items-center gap-1 rounded-lg bg-[#093C2D] px-2 py-1 text-[10px] font-semibold text-[#FFFFFF] hover:bg-[#0F5C45] cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Input Composer */}
                <form
                  onSubmit={handleSubmit}
                  className="p-3 bg-[#F2F7F5] border-t border-[#0F5C45]/12 space-y-1.5 shrink-0"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={input}
                      maxLength={MAX_MSG_LEN}
                      onChange={(e) => setInput(e.target.value)}
                      placeholder="Ask about Nagpur parking, EV, or rates..."
                      aria-label="Ask ParkEase AI"
                      className="input-micro flex-1 rounded-xl border border-[#0F5C45]/20 bg-[#FFFFFF] px-3 py-2.5 text-xs text-[#093C2D] placeholder:text-[#093C2D]/45 focus:border-[#0F5C45] focus:ring-2 focus:ring-[#F28C28] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={loading || input.trim().length < 2}
                      aria-label="Send message"
                      className="btn-micro inline-flex items-center justify-center rounded-xl tangerine-cta w-10 h-10 shrink-0 disabled:opacity-50 cursor-pointer"
                    >
                      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[#093C2D]/60">
                    <span className="truncate">Grounded in live SQLite Nagpur bay inventory</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {input.length}/{MAX_MSG_LEN}
                    </span>
                  </div>
                </form>
              </>
            )}
          </motion.aside>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {detailLocation && (
          <FacilityDetailModal
            location={detailLocation}
            startTime={startTime}
            endTime={endTime}
            isSaved={savedIds.has(detailLocation.id) || Boolean(detailLocation.is_saved)}
            onToggleSave={onToggleSave}
            onClose={() => setDetailLocation(null)}
            onBookNow={onOpenBooking}
          />
        )}
      </AnimatePresence>
    </>
  );
}
