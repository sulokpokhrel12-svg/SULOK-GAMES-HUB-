import { Bell, CheckCheck, Eye, Lock, ShoppingBag, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, fetchProtectedImageUrl, formatDateTime, formatNpr } from '../lib/api.ts';
import type { NotificationItem, OrderRecord, PageRoute, UserProfile } from '../shared/types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';

interface MyOrdersPageProps {
  user: UserProfile | null;
  notifications: NotificationItem[];
  onMarkNotificationsRead: () => Promise<void>;
  onTrackOrder: (orderCode: string) => void;
  onNavigate: (page: PageRoute) => void;
  embedded?: boolean;
}

export function MyOrdersPage({
  user,
  notifications,
  onMarkNotificationsRead,
  onTrackOrder,
  onNavigate,
  embedded = false,
}: MyOrdersPageProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [proofTitle, setProofTitle] = useState('');

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    setError(null);
    apiFetch<{ orders: OrderRecord[] }>('/api/my/orders')
      .then((res) => setOrders(res.orders))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load orders.'))
      .finally(() => setLoading(false));
  }, [user]);

  useEffect(() => {
    return () => {
      if (proofUrl) URL.revokeObjectURL(proofUrl);
    };
  }, [proofUrl]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-[#0d1326] border border-slate-800 mx-auto flex items-center justify-center">
          <Lock className="w-7 h-7 text-sky-400" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-white">Sign In to View Your Orders</h1>
          <p className="text-sm text-slate-400">
            Access your personal top-up history, payment verification proofs, and live order notifications.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('profile')}
          className="px-6 py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all"
        >
          Go to Sign In
        </button>
      </div>
    );
  }

  const handleOpenProof = async (order: OrderRecord) => {
    if (!order.screenshotUrl) return;
    try {
      const url = await fetchProtectedImageUrl(order.screenshotUrl);
      if (proofUrl) URL.revokeObjectURL(proofUrl);
      setProofTitle(`${order.orderCode} — Ref: ${order.transactionRef}`);
      setProofUrl(url);
    } catch {
      setError('Unable to load payment screenshot.');
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className={embedded ? 'space-y-6' : 'max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-10'}>
      {/* Notifications Panel (shown in standalone page; in embedded Account view Notifications has its own section or appears cleanly) */}
      {!embedded && (
        <section className="rounded-2xl border border-slate-800 bg-[#0d1326] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Bell className="w-5 h-5 text-sky-400" />
              <h2 className="font-display text-lg font-bold text-white">
                Order Notifications
              </h2>
              {unreadCount > 0 && (
                <span className="text-xs font-mono-tabular text-sky-300">
                  ({unreadCount} unread)
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void onMarkNotificationsRead()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:text-sky-300"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="text-sm text-slate-400">No notifications yet.</p>
          ) : (
            <div className="divide-y divide-slate-800/80 max-h-64 overflow-y-auto">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    n.isRead ? 'opacity-70' : ''
                  }`}
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-white">{n.title}</p>
                    <p className="text-xs text-slate-300">{n.message}</p>
                  </div>
                  <span className="text-[11px] font-mono-tabular text-slate-400 whitespace-nowrap">
                    {formatDateTime(n.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Order History */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">My Orders</h2>
          <button
            type="button"
            onClick={() => onNavigate('shop')}
            className="text-sm font-semibold text-amber-300 hover:text-amber-200"
          >
            + New Top-Up
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-200">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-slate-800 bg-[#090b11] p-8 text-center text-sm text-slate-400">
            Loading your order history...
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#090b11] p-10 text-center space-y-3">
            <ShoppingBag className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300">You have not placed any orders yet.</p>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="px-5 py-2.5 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-300 to-yellow-500"
            >
              Browse Game Shop
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-amber-500/20 bg-[#090b11] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 bg-[#06080d] text-xs text-slate-400">
                  <tr>
                    <th className="py-3.5 px-4 font-medium">Order ID</th>
                    <th className="py-3.5 px-4 font-medium">Game &amp; Package</th>
                    <th className="py-3.5 px-4 font-medium">Player UID</th>
                    <th className="py-3.5 px-4 font-medium">Paid</th>
                    <th className="py-3.5 px-4 font-medium">Status</th>
                    <th className="py-3.5 px-4 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {orders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-4">
                        <p className="font-mono-tabular text-xs font-bold text-amber-300">
                          {ord.orderCode}
                        </p>
                        <p className="text-[11px] text-slate-400 font-mono-tabular">
                          {formatDateTime(ord.createdAt)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-white">{ord.gameName}</p>
                        <p className="text-xs text-slate-400">{ord.packageName}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono-tabular text-xs text-slate-200">
                        {ord.playerUid}
                        {ord.serverRegion ? ` (${ord.serverRegion})` : ''}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-mono-tabular font-semibold text-white">
                          {formatNpr(ord.payableAmount)}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {ord.paymentMethod === 'Wallet' ? 'Wallet Balance' : 'eSewa QR'}
                        </p>
                        {ord.discountAmount > 0 && (
                          <p className="text-[11px] text-emerald-400">
                            Saved {formatNpr(ord.discountAmount)}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusBadge status={ord.status} />
                        {ord.refunded && (
                          <p className="text-[11px] text-emerald-300 font-semibold mt-1">
                            Refunded to Wallet
                          </p>
                        )}
                        {ord.status === 'Rejected' && ord.rejectionReason && (
                          <p className="text-[11px] text-rose-300 mt-1 max-w-[200px]">
                            {ord.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onTrackOrder(ord.orderCode)}
                            className="px-3 py-1.5 rounded-lg bg-[#060913] border border-slate-700 text-xs font-medium text-slate-200 hover:border-amber-400 transition-colors whitespace-nowrap"
                          >
                            Track
                          </button>
                          {ord.screenshotUrl && (
                            <button
                              type="button"
                              onClick={() => void handleOpenProof(ord)}
                              className="p-1.5 rounded-lg bg-[#060913] border border-slate-700 text-slate-300 hover:text-white"
                              aria-label="View payment screenshot"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Proof Modal */}
      {proofUrl && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#0d1326] border border-slate-700 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
              <p className="text-sm font-semibold text-white truncate">{proofTitle}</p>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(proofUrl);
                  setProofUrl(null);
                }}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#060913] flex items-center justify-center">
              <img
                src={proofUrl}
                alt="Payment screenshot"
                className="max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
