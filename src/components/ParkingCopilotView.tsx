import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Bot,
  Car,
  Clock,
  Eye,
  ImageOff,
  Loader2,
  Lock,
  MapPin,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Umbrella,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { FacilityDetailModal } from './FacilityDetailModal';
import type { CopilotChatResponse, CopilotMessage, ParkingLocation, User } from '../types';

interface ParkingCopilotViewProps {
  user: User | null;
  startTime: string;
  endTime: string;
  vehicleTypeFilter: string;
  maxBudget: string;
  evRequired: boolean;
  coveredRequired: boolean;
  savedIds: Set<string>;
  onToggleSave: (locationId: string) => void;
  onOpenBooking: (location: ParkingLocation) => void;
  onRequireAuth: (mode?: 'login' | 'register') => void;
  onExplore: () => void;
}

const MAX_MSG_LEN = 500;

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

export function ParkingCopilotView({
  user,
  startTime,
  endTime,
  vehicleTypeFilter,
  maxBudget,
  evRequired,
  coveredRequired,
  savedIds,
  onToggleSave,
  onOpenBooking,
  onRequireAuth,
  onExplore,
}: ParkingCopilotViewProps) {
  const prefersReduced = useReducedMotion();
  const [messages, setMessages] = useState<CopilotMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastFailedPrompt, setLastFailedPrompt] = useState('');
  const [detailLocation, setDetailLocation] = useState<ParkingLocation | null>(null);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});
  const scrollAnchorRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollAnchorRef.current?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'end' });
  }, [messages, loading, prefersReduced]);

  // Reset conversation cleanly when active user changes
  useEffect(() => {
    setMessages([]);
    setError('');
    setLastFailedPrompt('');
    setInput('');
  }, [user?.id]);

  if (!user) {
    return (
      <motion.section
        initial={prefersReduced ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="max-w-3xl mx-auto py-8"
      >
        <div className="emerald-surface rounded-[2rem] p-8 sm:p-10 text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-[#F28C28] text-[#093C2D] flex items-center justify-center mx-auto shadow-md">
            <Bot className="w-7 h-7" />
          </div>
          <div className="space-y-2 max-w-xl mx-auto">
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#F28C28]">
              ParkEase AI Assistant
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFFFF]">
              Sign In to Chat with Nagpur Parking Copilot
            </h1>
            <p className="text-xs sm:text-sm text-[#FFFFFF]/85 leading-relaxed">
              Ask natural-language questions about live Nagpur parking availability, EV charging bays, covered shelters,
              2W/4W vehicle fit, and hourly tariffs powered by Google Gemini and live SQLite bay data.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onRequireAuth('login')}
              className="btn-micro inline-flex items-center gap-2 rounded-xl tangerine-cta px-5 py-2.5 text-xs cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Sign In to Continue</span>
            </button>
            <button
              type="button"
              onClick={() => onRequireAuth('register')}
              className="btn-micro rounded-xl border border-[#FFFFFF]/35 px-5 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:border-[#F28C28] hover:text-[#F28C28] cursor-pointer"
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={onExplore}
              className="btn-micro rounded-xl bg-[#FFFFFF]/10 px-4 py-2.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#FFFFFF]/20 cursor-pointer"
            >
              Browse Nagpur Map
            </button>
          </div>
        </div>
      </motion.section>
    );
  }

  const suggestedQuestions = SUGGESTED_QUESTIONS_BY_ROLE[user.role] || SUGGESTED_QUESTIONS_BY_ROLE.customer;

  async function sendQuestion(questionText: string) {
    const trimmed = questionText.trim();
    if (loading) return;
    if (trimmed.length < 2) {
      setError('Please enter a parking question of at least 2 characters.');
      return;
    }
    if (trimmed.length > MAX_MSG_LEN) {
      setError(`Please keep questions under ${MAX_MSG_LEN} characters.`);
      return;
    }

    setError('');
    setLastFailedPrompt('');

    const userMsg: CopilotMessage = {
      id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: trimmed,
      timestamp: new Date().toISOString(),
    };

    const historySnapshot = messages
      .filter((m) => !m.error)
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const budgetNum = maxBudget.trim() && Number(maxBudget) > 0 ? Number(maxBudget) : undefined;
      const res = await apiFetch<CopilotChatResponse>('/api/copilot/chat', {
        method: 'POST',
        body: JSON.stringify({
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
        }),
      });

      const assistantMsg: CopilotMessage = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'model',
        text: res.reply,
        timestamp: new Date().toISOString(),
        matchedFacilities: Array.isArray(res.matchedFacilities) ? res.matchedFacilities : [],
        followUpSuggestions: Array.isArray(res.followUpSuggestions) ? res.followUpSuggestions : [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errMsg =
        err instanceof ApiError
          ? err.message
          : 'Unable to reach Gemini AI Copilot right now. Please try again.';
      setError(errMsg);
      setLastFailedPrompt(trimmed);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendQuestion(input);
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Emerald Copilot Header */}
      <motion.div
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="emerald-surface rounded-2xl p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-widest text-[#F28C28]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Google Gemini AI · Live SQLite Grounded</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#FFFFFF]">
            ParkEase Parking Copilot
          </h1>
          <p className="text-xs text-[#FFFFFF]/80 flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#F28C28]" />
              <span>Window: {formatWindowSummary(startTime, endTime)}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span>Nagpur, Maharashtra Exclusive</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError('');
                setLastFailedPrompt('');
              }}
              className="btn-micro inline-flex items-center gap-1.5 rounded-xl border border-[#FFFFFF]/30 px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:border-[#F28C28] hover:text-[#F28C28] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Chat</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExplore}
            className="btn-micro rounded-xl tangerine-cta px-4 py-2 text-xs cursor-pointer"
          >
            Explore Map
          </button>
        </div>
      </motion.div>

      {/* Main Chat Container */}
      <div className="white-card rounded-2xl overflow-hidden flex flex-col">
        {/* Suggested Prompts Bar */}
        <div className="px-4 sm:px-6 py-4 bg-[#F2F7F5] border-b border-[#0F5C45]/12 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#0F5C45]">
              Suggested Nagpur Questions
            </span>
            <span className="text-[11px] text-[#093C2D]/65 font-mono">Click any prompt to ask</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {suggestedQuestions.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void sendQuestion(q)}
                className="btn-micro text-left rounded-xl border border-[#0F5C45]/20 bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#093C2D] hover:border-[#F28C28] hover:bg-[#FEF3E6] disabled:opacity-50 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Conversation Feed */}
        <div className="p-4 sm:p-6 min-h-[360px] max-h-[540px] overflow-y-auto space-y-5 bg-[#FFFFFF]">
          {messages.length === 0 && !loading && (
            <div className="py-10 text-center max-w-lg mx-auto space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#E5EFE9] border border-[#0F5C45]/15 text-[#0F5C45] flex items-center justify-center mx-auto">
                <Bot className="w-6 h-6" />
              </div>
              <h2 className="font-display text-lg font-semibold text-[#093C2D]">
                Ask anything about Nagpur parking availability
              </h2>
              <p className="text-xs text-[#093C2D]/75 leading-relaxed">
                Copilot checks real-time SQLite slot inventory, hourly rates, EV bays, covered shelters, and 2W/4W vehicle
                compatibility across approved Nagpur facilities before answering.
              </p>
            </div>
          )}

          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} gap-2`}>
                <div className={`flex items-start gap-2.5 max-w-[92%] sm:max-w-[82%] ${isUser ? 'flex-row-reverse' : ''}`}>
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isUser ? 'bg-[#F28C28] text-[#093C2D]' : 'bg-[#0F5C45] text-[#FFFFFF]'
                    }`}
                  >
                    {isUser ? <UserIcon className="w-4 h-4" /> : <Bot className="w-4 h-4 text-[#F28C28]" />}
                  </div>

                  <div
                    className={`rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-line ${
                      isUser
                        ? 'bg-[#0F5C45] text-[#FFFFFF] rounded-tr-sm'
                        : 'bg-[#F2F7F5] border border-[#0F5C45]/15 text-[#093C2D] rounded-tl-sm'
                    }`}
                  >
                    <div>{msg.text}</div>
                    <div
                      className={`mt-1.5 text-[10px] font-mono ${
                        isUser ? 'text-[#FFFFFF]/65 text-right' : 'text-[#093C2D]/50'
                      }`}
                    >
                      {formatTimeShort(msg.timestamp)}
                    </div>
                  </div>
                </div>

                {/* Grounded SQLite Facility Cards */}
                {!isUser && msg.matchedFacilities && msg.matchedFacilities.length > 0 && (
                  <div className="w-full pl-0 sm:pl-10 grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {msg.matchedFacilities.map((loc) => {
                      const coverUrl =
                        (Array.isArray(loc.image_urls) && loc.image_urls[0]) || loc.image_url || '';
                      const hasPhoto = Boolean(coverUrl) && !imgErrors[loc.id];
                      const hasEv = Boolean(loc.has_ev || Number(loc.available_ev_slots || 0) > 0);
                      const hasCovered = Boolean(
                        loc.has_covered ||
                          Number(loc.available_covered_slots || 0) > 0 ||
                          loc.amenities.some((a) => a.toLowerCase().includes('cover') || a.toLowerCase().includes('shade')),
                      );

                      return (
                        <div
                          key={`${msg.id}-${loc.id}`}
                          className="rounded-xl border border-[#0F5C45]/20 bg-[#FFFFFF] overflow-hidden shadow-xs flex flex-col"
                        >
                          <div className="flex items-stretch gap-3 p-3">
                            <div className="w-20 h-20 rounded-lg bg-[#093C2D] overflow-hidden shrink-0 flex items-center justify-center">
                              {hasPhoto ? (
                                <img
                                  src={coverUrl}
                                  alt={loc.name}
                                  referrerPolicy="no-referrer"
                                  onError={() => setImgErrors((prev) => ({ ...prev, [loc.id]: true }))}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <ImageOff className="w-5 h-5 text-[#F28C28]/80" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <h3 className="font-display text-sm font-semibold text-[#093C2D] leading-snug truncate">
                                  {loc.name}
                                </h3>
                                <span className="font-mono text-xs font-extrabold text-[#F28C28] shrink-0">
                                  ₹{loc.price_per_hour.toFixed(0)}/hr
                                </span>
                              </div>

                              <p className="text-[11px] text-[#093C2D]/70 flex items-center gap-1 truncate">
                                <MapPin className="w-3 h-3 text-[#0F5C45] shrink-0" />
                                <span className="truncate">{loc.address}, Nagpur</span>
                              </p>

                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="font-mono font-bold text-[#0F5C45]">
                                  {loc.available_slots}/{loc.total_slots} open
                                </span>
                                <span className="inline-flex items-center gap-1 text-[#093C2D]/75">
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

                          <div className="px-3 py-2 bg-[#F2F7F5] border-t border-[#0F5C45]/10 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailLocation(loc)}
                              className="btn-micro inline-flex items-center gap-1 rounded-lg border border-[#0F5C45]/25 bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#0F5C45] cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View Details</span>
                            </button>

                            {user.role === 'customer' && (
                              <button
                                type="button"
                                onClick={() => onOpenBooking(loc)}
                                className="btn-micro rounded-lg tangerine-cta px-3 py-1 text-[11px] cursor-pointer"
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
                  <div className="pl-0 sm:pl-10 flex flex-wrap gap-1.5 pt-0.5">
                    {msg.followUpSuggestions.map((sug) => (
                      <button
                        key={`${msg.id}-${sug}`}
                        type="button"
                        disabled={loading}
                        onClick={() => void sendQuestion(sug)}
                        className="btn-micro rounded-lg border border-[#0F5C45]/20 bg-[#E5EFE9]/70 px-2.5 py-1 text-[11px] font-semibold text-[#0F5C45] hover:border-[#F28C28] hover:bg-[#FEF3E6] disabled:opacity-50 cursor-pointer"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#0F5C45] text-[#FFFFFF] flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-[#F28C28]" />
              </div>
              <div className="rounded-2xl rounded-tl-sm bg-[#F2F7F5] border border-[#0F5C45]/15 px-4 py-3 text-xs text-[#093C2D] inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F5C45]" />
                <span>Checking live Nagpur parking bays with Gemini...</span>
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
              className="mx-4 sm:mx-6 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F28C28] bg-[#FEF3E6] px-3.5 py-2.5 text-xs text-[#093C2D]"
            >
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-[#F28C28]" />
                <span>{error}</span>
              </div>
              {lastFailedPrompt && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void sendQuestion(lastFailedPrompt)}
                  className="btn-micro inline-flex items-center gap-1 rounded-lg bg-[#093C2D] px-2.5 py-1 text-[11px] font-semibold text-[#FFFFFF] hover:bg-[#0F5C45] cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Input Composer */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 bg-[#F2F7F5] border-t border-[#0F5C45]/12 space-y-2">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={input}
              maxLength={MAX_MSG_LEN}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about Nagpur parking prices, open slots, EV charging, or covered bays..."
              aria-label="Ask ParkEase Parking Copilot"
              className="input-micro flex-1 rounded-xl border border-[#0F5C45]/20 bg-[#FFFFFF] px-4 py-3 text-sm text-[#093C2D] placeholder:text-[#093C2D]/45 focus:border-[#0F5C45] focus:ring-2 focus:ring-[#F28C28] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || input.trim().length < 2}
              className="btn-micro inline-flex items-center justify-center gap-2 rounded-xl tangerine-cta px-5 py-3 text-xs whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{loading ? 'Thinking...' : 'Ask Copilot'}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#093C2D]/65">
            <span>
              Read-only AI parking guidance grounded in live SQLite availability. Use <strong>Book Now</strong> or{' '}
              <strong>My Bookings</strong> to reserve or cancel bays.
            </span>
            <span className="font-mono tabular-nums">
              {input.length}/{MAX_MSG_LEN}
            </span>
          </div>
        </form>
      </div>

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
    </div>
  );
}
