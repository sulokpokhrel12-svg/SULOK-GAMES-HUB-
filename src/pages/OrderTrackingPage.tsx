import {
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, formatDateTime, formatNpr } from '../lib/api.ts';
import type { OrderStatus } from '../shared/types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';

interface TrackedOrder {
  orderCode: string;
  gameName: string;
  packageName: string;
  playerUid: string;
  playerName?: string | null;
  serverRegion?: string | null;
  originalAmount: number;
  discountAmount: number;
  payableAmount: number;
  status: OrderStatus;
  paymentStatus: string;
  transactionRef?: string;
  rejectionReason?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

interface OrderTrackingPageProps {
  initialOrderCode?: string;
}

const TIMELINE_STEPS: Array<{ status: OrderStatus; label: string; desc: string }> = [
  {
    status: 'Pending',
    label: 'Pending Verification',
    desc: 'Order received and awaiting admin review of eSewa proof.',
  },
  {
    status: 'Verified',
    label: 'Payment Verified',
    desc: 'eSewa payment confirmed by administrator.',
  },
  {
    status: 'Processing',
    label: 'Top-Up Processing',
    desc: 'Delivering currency directly to your Player UID.',
  },
  {
    status: 'Completed',
    label: 'Completed',
    desc: 'Top-up delivered successfully to your game account.',
  },
];

export function OrderTrackingPage({ initialOrderCode = '' }: OrderTrackingPageProps) {
  const [queryCode, setQueryCode] = useState(initialOrderCode);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tracked, setTracked] = useState<TrackedOrder | null>(null);

  const performLookup = async (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ order: TrackedOrder }>(
        `/api/orders/track/${encodeURIComponent(clean)}`
      );
      setTracked(res.order);
    } catch (err) {
      setTracked(null);
      setError(err instanceof Error ? err.message : 'Order not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderCode) {
      setQueryCode(initialOrderCode);
      void performLookup(initialOrderCode);
    }
  }, [initialOrderCode]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void performLookup(queryCode);
  };

  const activeStepIndex = tracked
    ? TIMELINE_STEPS.findIndex((s) => s.status === tracked.status)
    : -1;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="font-display text-3xl font-extrabold text-white">Order Tracking</h1>
        <p className="text-sm text-slate-400">
          Enter your unique Order ID (for example <span className="font-mono-tabular text-slate-300">SGH-2026-XXXXXX</span>) to check live verification and delivery status.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryCode}
            onChange={(e) => setQueryCode(e.target.value)}
            placeholder="Enter Order ID (e.g. SGH-2026-...)"
            className="w-full rounded-xl bg-[#0d1326] border border-slate-700 pl-11 pr-4 py-3 text-sm font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 transition-all whitespace-nowrap"
        >
          {loading ? 'Searching...' : 'Track Order'}
        </button>
      </form>

      {error && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-5 text-sm text-rose-200">
          {error}
        </div>
      )}

      {tracked && (
        <div className="rounded-3xl border border-slate-800 bg-[#0d1326] p-6 sm:p-8 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-800">
            <div>
              <p className="text-xs text-slate-400">Order Reference</p>
              <h2 className="font-mono-tabular text-2xl font-bold text-sky-300 mt-0.5">
                {tracked.orderCode}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Placed on {formatDateTime(tracked.createdAt)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={tracked.status} />
              <button
                type="button"
                onClick={() => void performLookup(tracked.orderCode)}
                aria-label="Refresh order status"
                className="p-2 rounded-lg bg-[#060913] border border-slate-800 text-slate-300 hover:text-white transition-colors"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Progress Steps or Rejected Banner */}
          {tracked.status === 'Rejected' ? (
            <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-5 flex items-start gap-3">
              <XCircle className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-rose-200">
                  Payment Verification Rejected
                </p>
                <p className="text-xs text-rose-300/90 leading-relaxed">
                  {tracked.rejectionReason ||
                    tracked.adminNotes ||
                    'Your payment proof could not be verified. Please contact support with your eSewa receipt.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              {TIMELINE_STEPS.map((step, idx) => {
                const completed = idx <= activeStepIndex;
                const current = idx === activeStepIndex;
                const Icon =
                  step.status === 'Pending'
                    ? Clock
                    : step.status === 'Verified'
                    ? ShieldCheck
                    : step.status === 'Processing'
                    ? Loader2
                    : CheckCircle2;

                return (
                  <div
                    key={step.status}
                    className={`rounded-2xl border p-4 space-y-2 transition-colors ${
                      current
                        ? 'border-sky-500/60 bg-sky-500/10'
                        : completed
                        ? 'border-emerald-500/35 bg-emerald-500/5'
                        : 'border-slate-800 bg-[#060913]/60 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <Icon
                        className={`w-5 h-5 ${
                          current && step.status === 'Processing' ? 'animate-spin' : ''
                        } ${
                          completed ? 'text-sky-300' : 'text-slate-500'
                        }`}
                      />
                      <span className="font-mono-tabular text-[11px] text-slate-400">
                        0{idx + 1}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-white">{step.label}</p>
                    <p className="text-xs text-slate-400 leading-relaxed">{step.desc}</p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Order Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-800 text-sm">
            <div>
              <p className="text-xs text-slate-400">Game</p>
              <p className="font-semibold text-white mt-0.5">{tracked.gameName}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Package</p>
              <p className="font-semibold text-white mt-0.5">{tracked.packageName}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Player UID</p>
              <p className="font-mono-tabular text-white mt-0.5">{tracked.playerUid}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Payable Amount</p>
              <p className="font-mono-tabular font-bold text-sky-300 mt-0.5">
                {formatNpr(tracked.payableAmount)}
              </p>
              {tracked.discountAmount > 0 && (
                <p className="text-[11px] text-emerald-400">
                  Saved {formatNpr(tracked.discountAmount)}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
