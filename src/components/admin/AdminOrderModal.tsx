import {
  Archive,
  CheckCircle2,
  Mail,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDateTime, formatNpr } from '../../lib/api.ts';
import type { AdminRole, OrderRecord, OrderStatus } from '../../shared/types.ts';
import { StatusBadge } from '../StatusBadge.tsx';

interface AdminOrderModalProps {
  order: OrderRecord | null;
  proofUrl: string | null;
  adminRole: AdminRole;
  updating: boolean;
  onClose: () => void;
  onUpdateStatus: (status: OrderStatus, notes: string, rejectionReason: string) => Promise<void>;
  onSaveNotes: (notes: string) => Promise<void>;
  onToggleArchive: (archived: boolean) => Promise<void>;
  onRefundOrder: (order: OrderRecord, reason: string) => Promise<void>;
  onRequestDelete: (order: OrderRecord) => void;
}

export function AdminOrderModal({
  order,
  proofUrl,
  adminRole,
  updating,
  onClose,
  onUpdateStatus,
  onSaveNotes,
  onToggleArchive,
  onRefundOrder,
  onRequestDelete,
}: AdminOrderModalProps) {
  const [noteDraft, setNoteDraft] = useState('');
  const [rejectionDraft, setRejectionDraft] = useState('');
  const [refundReason, setRefundReason] = useState('');

  useEffect(() => {
    if (order) {
      setNoteDraft(order.adminNotes || '');
      setRejectionDraft(order.rejectionReason || '');
      setRefundReason('');
    }
  }, [order]);

  if (!order) return null;

  const isWalletOrder = order.paymentMethod === 'Wallet';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[#0a0c13] border border-amber-500/35 p-6 space-y-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-amber-500/20">
          <div>
            <p className="font-mono-tabular text-lg font-bold text-amber-300">{order.orderCode}</p>
            <p className="text-xs text-slate-400">
              {order.gameName} — {order.packageName} · {formatDateTime(order.createdAt)}
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap justify-end">
            {order.refunded && (
              <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-[11px] font-semibold text-amber-300">
                Refunded to Wallet
              </span>
            )}
            <StatusBadge status={order.status} />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close order modal"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#06080d] border border-slate-800 p-4 space-y-2 text-xs">
              <p className="text-amber-300 font-semibold">Player &amp; Payment Details</p>
              <div className="flex justify-between">
                <span className="text-slate-400">Payment Method:</span>
                <span className="font-semibold text-amber-300">
                  {isWalletOrder ? 'SULOK Wallet Balance' : 'eSewa QR Payment'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Player UID:</span>
                <span className="font-mono-tabular font-bold text-white">{order.playerUid}</span>
              </div>
              {order.playerName && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Player Name:</span>
                  <span className="text-white">{order.playerName}</span>
                </div>
              )}
              {order.serverRegion && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Server / Zone:</span>
                  <span className="font-mono-tabular text-white">{order.serverRegion}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-400">
                  {isWalletOrder ? 'Wallet Tx Ref:' : 'eSewa Ref:'}
                </span>
                <span className="font-mono-tabular text-amber-300">{order.transactionRef}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Original / Discount:</span>
                <span className="font-mono-tabular text-slate-300">
                  {formatNpr(order.originalAmount)} (-{formatNpr(order.discountAmount)})
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-slate-800">
                <span className="text-slate-300 font-semibold">Payable Amount:</span>
                <span className="font-mono-tabular font-bold text-emerald-300">
                  {formatNpr(order.payableAmount)}
                </span>
              </div>
              {order.verifiedBy && (
                <div className="flex justify-between text-[11px] pt-1 text-slate-400">
                  <span>Last Updated By:</span>
                  <span>{order.verifiedBy}</span>
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-[#06080d] border border-slate-800 p-4 space-y-1.5 text-xs">
              <p className="text-amber-300 font-semibold">Customer Information</p>
              <p className="text-sm font-semibold text-white">{order.customerName}</p>
              <a
                href={`mailto:${order.customerEmail}`}
                className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300"
              >
                <Mail className="w-3.5 h-3.5" />
                <span>{order.customerEmail}</span>
              </a>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-300">
                  Private Admin Notes
                </label>
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void onSaveNotes(noteDraft)}
                  className="text-[11px] font-semibold text-amber-300 hover:text-amber-200"
                >
                  Save Note Only
                </button>
              </div>
              <textarea
                rows={2}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Internal verification note..."
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-rose-300">
                Rejection Reason (visible to customer if rejected)
              </label>
              <input
                type="text"
                value={rejectionDraft}
                onChange={(e) => setRejectionDraft(e.target.value)}
                placeholder="e.g. Transaction reference mismatch or unclear receipt"
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-400"
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl bg-[#06080d] border border-slate-800 p-4 flex flex-col items-center justify-center min-h-[260px]">
              {isWalletOrder && !order.screenshotUrl ? (
                <div className="text-center space-y-2.5 max-w-xs">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center mx-auto">
                    <Wallet className="w-6 h-6 text-amber-300" />
                  </div>
                  <p className="text-sm font-semibold text-amber-200">
                    Paid with SULOK Wallet Balance
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {formatNpr(order.payableAmount)} was deducted atomically from the customer&apos;s verified wallet balance ({order.transactionRef}).
                  </p>
                </div>
              ) : proofUrl ? (
                <img
                  src={proofUrl}
                  alt="Customer eSewa payment screenshot"
                  className="max-h-72 object-contain rounded-lg"
                />
              ) : (
                <p className="text-xs text-slate-400">Loading payment screenshot...</p>
              )}
            </div>

            {isWalletOrder && (
              <div className="rounded-2xl bg-[#100d07] border border-amber-500/30 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Wallet Order Refund</span>
                  </p>
                  {order.refunded && (
                    <span className="text-[11px] font-semibold text-emerald-400">Already Refunded</span>
                  )}
                </div>
                {order.refunded ? (
                  <p className="text-xs text-slate-400">
                    Funds for this order have already been returned to the customer&apos;s wallet. Duplicate refunds are blocked.
                  </p>
                ) : (
                  <>
                    <p className="text-[11px] text-slate-400">
                      Cancel/reject this order and credit {formatNpr(order.payableAmount)} back to {order.customerName}&apos;s wallet (one-time only).
                    </p>
                    <input
                      type="text"
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      placeholder="Refund reason (e.g. Invalid UID or server issue)"
                      className="w-full rounded-xl bg-[#06080d] border border-amber-500/30 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      disabled={updating || refundReason.trim().length < 3}
                      onClick={() => void onRefundOrder(order, refundReason.trim())}
                      className="w-full py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 disabled:opacity-50"
                    >
                      Refund {formatNpr(order.payableAmount)} to Customer Wallet
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-amber-500/20 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={updating}
              onClick={() => void onUpdateStatus('Verified', noteDraft, rejectionDraft)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-sky-600 hover:bg-sky-500 disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Verify Payment</span>
            </button>
            <button
              type="button"
              disabled={updating}
              onClick={() => void onUpdateStatus('Processing', noteDraft, rejectionDraft)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Mark Processing</span>
            </button>
            <button
              type="button"
              disabled={updating}
              onClick={() => void onUpdateStatus('Completed', noteDraft, rejectionDraft)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Mark Completed</span>
            </button>
            <button
              type="button"
              disabled={updating}
              onClick={() => void onUpdateStatus('Rejected', noteDraft, rejectionDraft)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50"
            >
              <XCircle className="w-4 h-4" />
              <span>Reject Payment</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={updating}
              onClick={() => void onToggleArchive(!order.archived)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-amber-200 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>{order.archived ? 'Restore' : 'Archive'}</span>
            </button>
            {adminRole === 'super_admin' && (
              <button
                type="button"
                disabled={updating}
                onClick={() => onRequestDelete(order)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-300 bg-rose-500/10 border border-rose-500/30 hover:bg-rose-500/20"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
