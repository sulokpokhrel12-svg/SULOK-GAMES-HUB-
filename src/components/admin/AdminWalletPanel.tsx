import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Download,
  Eye,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  apiFetch,
  fetchProtectedImageUrl,
  formatDateTime,
  formatNpr,
  getAuthToken,
} from '../../lib/api.ts';
import type {
  AdminWalletCustomerRow,
  AdminWalletSummary,
  DepositRequest,
  WalletTransaction,
} from '../../shared/types.ts';

interface AdminWalletPanelProps {
  onWorkspaceRefresh: () => Promise<void>;
  onNotify: (title: string, message: string, type: 'success' | 'error' | 'info') => void;
}

export function AdminWalletPanel({ onWorkspaceRefresh, onNotify }: AdminWalletPanelProps) {
  const [subTab, setSubTab] = useState<'deposits' | 'wallets' | 'transactions'>('deposits');
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<AdminWalletSummary | null>(null);
  const [wallets, setWallets] = useState<AdminWalletCustomerRow[]>([]);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);

  // Filters
  const [depositFilter, setDepositFilter] = useState<'Pending' | 'All' | 'Approved' | 'Rejected'>('Pending');
  const [depositSearch, setDepositSearch] = useState('');
  const [walletSearch, setWalletSearch] = useState('');
  const [txFrom, setTxFrom] = useState('');
  const [txTo, setTxTo] = useState('');
  const [txStatus, setTxStatus] = useState('');
  const [txType, setTxType] = useState('');
  const [txSearch, setTxSearch] = useState('');

  // Deposit inspection modal
  const [selectedDeposit, setSelectedDeposit] = useState<DepositRequest | null>(null);
  const [depositProofUrl, setDepositProofUrl] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [depositBusy, setDepositBusy] = useState(false);

  // Manual wallet adjust modal
  const [adjustCustomer, setAdjustCustomer] = useState<AdminWalletCustomerRow | null>(null);
  const [adjustType, setAdjustType] = useState<'Admin Credit' | 'Admin Debit'>('Admin Credit');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustBusy, setAdjustBusy] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  const loadWalletData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (txFrom) params.set('from', txFrom);
      if (txTo) params.set('to', txTo);
      if (txStatus) params.set('status', txStatus);
      if (txType) params.set('type', txType);

      const res = await apiFetch<{
        summary: AdminWalletSummary;
        wallets: AdminWalletCustomerRow[];
        deposits: DepositRequest[];
        transactions: WalletTransaction[];
      }>(`/api/admin/wallet/overview?${params.toString()}`);

      setSummary(res.summary);
      setWallets(res.wallets);
      setDeposits(res.deposits);
      setTransactions(res.transactions);
    } catch (err) {
      onNotify(
        'Wallet Load Failed',
        err instanceof Error ? err.message : 'Unable to load wallet management data.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [txFrom, txTo, txStatus, txType, onNotify]);

  useEffect(() => {
    void loadWalletData();
  }, [loadWalletData]);

  useEffect(() => {
    return () => {
      if (depositProofUrl) URL.revokeObjectURL(depositProofUrl);
    };
  }, [depositProofUrl]);

  const openDepositInspector = async (dep: DepositRequest) => {
    setSelectedDeposit(dep);
    setRejectReason(dep.rejectionReason || '');
    if (depositProofUrl) {
      URL.revokeObjectURL(depositProofUrl);
      setDepositProofUrl(null);
    }
    if (dep.screenshotUrl) {
      try {
        const blobUrl = await fetchProtectedImageUrl(dep.screenshotUrl);
        setDepositProofUrl(blobUrl);
      } catch {
        setDepositProofUrl(null);
      }
    }
  };

  const handleApproveDeposit = async (dep: DepositRequest) => {
    if (depositBusy) return;
    setDepositBusy(true);
    try {
      const res = await apiFetch<{
        depositCode: string;
        amountNpr: number;
        newBalance: number;
      }>(`/api/admin/wallet/deposits/${dep.id}/approve`, {
        method: 'POST',
      });
      onNotify(
        'Deposit Approved',
        `Credited ${formatNpr(res.amountNpr)} to ${dep.userName}'s wallet (${res.depositCode}).`,
        'success'
      );
      setSelectedDeposit(null);
      await Promise.all([loadWalletData(), onWorkspaceRefresh()]);
    } catch (err) {
      onNotify(
        'Approval Blocked',
        err instanceof Error ? err.message : 'Failed to approve deposit.',
        'error'
      );
    } finally {
      setDepositBusy(false);
    }
  };

  const handleRejectDeposit = async (dep: DepositRequest) => {
    if (depositBusy) return;
    if (rejectReason.trim().length < 3) {
      onNotify('Reason Required', 'Please provide a clear rejection reason.', 'error');
      return;
    }
    setDepositBusy(true);
    try {
      await apiFetch(`/api/admin/wallet/deposits/${dep.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      onNotify('Deposit Rejected', `${dep.depositCode} marked as Rejected.`, 'info');
      setSelectedDeposit(null);
      await Promise.all([loadWalletData(), onWorkspaceRefresh()]);
    } catch (err) {
      onNotify(
        'Rejection Failed',
        err instanceof Error ? err.message : 'Failed to reject deposit.',
        'error'
      );
    } finally {
      setDepositBusy(false);
    }
  };

  const handleAdjustWallet = async (e: FormEvent) => {
    e.preventDefault();
    if (!adjustCustomer || adjustBusy) return;
    const amt = Number(adjustAmount);
    if (!Number.isInteger(amt) || amt < 1) {
      onNotify('Invalid Amount', 'Enter a whole NPR amount of at least Rs. 1.', 'error');
      return;
    }
    if (adjustReason.trim().length < 3) {
      onNotify('Reason Required', 'Please provide an adjustment reason for the audit log.', 'error');
      return;
    }
    setAdjustBusy(true);
    try {
      const res = await apiFetch<{ txCode: string; newBalance: number }>('/api/admin/wallet/adjust', {
        method: 'POST',
        body: JSON.stringify({
          userId: adjustCustomer.userId,
          type: adjustType,
          amountNpr: amt,
          reason: adjustReason.trim(),
        }),
      });
      onNotify(
        `${adjustType} Applied`,
        `${adjustCustomer.fullName} new balance: ${formatNpr(res.newBalance)} (${res.txCode}).`,
        'success'
      );
      setAdjustCustomer(null);
      setAdjustAmount('');
      setAdjustReason('');
      await Promise.all([loadWalletData(), onWorkspaceRefresh()]);
    } catch (err) {
      onNotify(
        'Adjustment Failed',
        err instanceof Error ? err.message : 'Unable to adjust customer wallet.',
        'error'
      );
    } finally {
      setAdjustBusy(false);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const params = new URLSearchParams();
      if (txFrom) params.set('from', txFrom);
      if (txTo) params.set('to', txTo);
      if (txStatus) params.set('status', txStatus);
      const token = getAuthToken();
      const res = await fetch(`/api/admin/wallet/export?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Failed to export wallet report.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sulok_wallet_report_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('Report Exported', 'Wallet transaction CSV downloaded.', 'success');
    } catch (err) {
      onNotify('Export Error', err instanceof Error ? err.message : 'CSV export failed.', 'error');
    } finally {
      setExportingCsv(false);
    }
  };

  const filteredDeposits = useMemo(() => {
    const q = depositSearch.trim().toLowerCase();
    return deposits.filter((d) => {
      if (depositFilter !== 'All' && d.status !== depositFilter) return false;
      if (!q) return true;
      return (
        d.depositCode.toLowerCase().includes(q) ||
        d.userName.toLowerCase().includes(q) ||
        d.userEmail.toLowerCase().includes(q) ||
        d.transactionRef.toLowerCase().includes(q)
      );
    });
  }, [deposits, depositFilter, depositSearch]);

  const filteredWallets = useMemo(() => {
    const q = walletSearch.trim().toLowerCase();
    if (!q) return wallets;
    return wallets.filter(
      (w) => w.fullName.toLowerCase().includes(q) || w.email.toLowerCase().includes(q)
    );
  }, [wallets, walletSearch]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter(
      (t) =>
        t.txCode.toLowerCase().includes(q) ||
        (t.userName || '').toLowerCase().includes(q) ||
        (t.userEmail || '').toLowerCase().includes(q) ||
        t.referenceId.toLowerCase().includes(q) ||
        t.reason.toLowerCase().includes(q)
    );
  }, [transactions, txSearch]);

  return (
    <div className="space-y-6">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="rounded-2xl bg-gradient-to-br from-[#161106] to-[#0a0c13] border border-amber-500/40 p-4 space-y-1">
          <p className="text-[11px] text-amber-300/80 font-medium">Total Wallet Liability</p>
          <p className="font-mono-tabular text-xl font-bold text-amber-300">
            {formatNpr(summary?.totalLiabilityNpr ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl bg-[#0a0c13] border border-amber-500/25 p-4 space-y-1">
          <p className="text-[11px] text-slate-400">Pending Deposits</p>
          <p className="font-mono-tabular text-xl font-bold text-amber-200">
            {summary?.pendingDepositsCount ?? 0} ({formatNpr(summary?.pendingDepositsNpr ?? 0)})
          </p>
        </div>
        <div className="rounded-2xl bg-[#0a0c13] border border-slate-800 p-4 space-y-1">
          <p className="text-[11px] text-slate-400">Approved Deposits</p>
          <p className="font-mono-tabular text-xl font-bold text-emerald-400">
            {formatNpr(summary?.totalDepositsApprovedNpr ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl bg-[#0a0c13] border border-slate-800 p-4 space-y-1">
          <p className="text-[11px] text-slate-400">Total Refunds Issued</p>
          <p className="font-mono-tabular text-xl font-bold text-sky-300">
            {formatNpr(summary?.totalRefundsNpr ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl bg-[#0a0c13] border border-slate-800 p-4 space-y-1">
          <p className="text-[11px] text-slate-400">Active Customer Wallets</p>
          <p className="font-mono-tabular text-xl font-bold text-white">
            {summary?.activeWalletsCount ?? 0}
          </p>
        </div>
      </div>

      {/* Section Tabs + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            {
              id: 'deposits' as const,
              label: `Deposit Verification (${summary?.pendingDepositsCount ?? 0} Pending)`,
              icon: ShieldCheck,
            },
            { id: 'wallets' as const, label: 'Customer Balances & Adjust', icon: Users },
            { id: 'transactions' as const, label: 'Wallet Ledger & CSV', icon: Wallet },
          ].map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-all ${
                  active
                    ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-black border-amber-300 shadow-lg shadow-amber-500/20'
                    : 'bg-[#0a0c13] border-slate-800 text-slate-300 hover:border-amber-500/40'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadWalletData()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0a0c13] border border-amber-500/30 text-xs font-semibold text-amber-200 hover:border-amber-400"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Wallets</span>
        </button>
      </div>

      {/* 1. DEPOSIT VERIFICATION QUEUE */}
      {subTab === 'deposits' && (
        <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(['Pending', 'All', 'Approved', 'Rejected'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setDepositFilter(status)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    depositFilter === status
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#06080d] border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={depositSearch}
                onChange={(e) => setDepositSearch(e.target.value)}
                placeholder="Deposit ID, email, eSewa ref..."
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4">Deposit ID</th>
                  <th className="py-2.5 pr-4">Customer</th>
                  <th className="py-2.5 pr-4">Amount</th>
                  <th className="py-2.5 pr-4">eSewa Ref</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Submitted</th>
                  <th className="py-2.5">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredDeposits.map((dep) => (
                  <tr key={dep.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-mono-tabular font-bold text-amber-300">
                      {dep.depositCode}
                    </td>
                    <td className="py-3 pr-4">
                      <p className="text-white font-semibold">{dep.userName}</p>
                      <p className="text-[11px] text-slate-400">{dep.userEmail}</p>
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular font-bold text-emerald-300">
                      {formatNpr(dep.amountNpr)}
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular text-slate-300">
                      {dep.transactionRef}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          dep.status === 'Approved'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                            : dep.status === 'Rejected'
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                        }`}
                      >
                        {dep.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular text-slate-400">
                      {formatDateTime(dep.createdAt)}
                    </td>
                    <td className="py-3">
                      <button
                        type="button"
                        onClick={() => void openDepositInspector(dep)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-200 hover:bg-amber-500/25 font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Verify</span>
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredDeposits.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      No deposit requests match the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 2. CUSTOMER WALLETS & ADJUSTMENTS */}
      {subTab === 'wallets' && (
        <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-white">Customer Wallet Directory</h3>
              <p className="text-xs text-slate-400">
                Inspect balances or issue audited manual credits/debits. Negative balances are blocked.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={walletSearch}
                onChange={(e) => setWalletSearch(e.target.value)}
                placeholder="Search customer name or email..."
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4">Customer</th>
                  <th className="py-2.5 pr-4">Available Balance</th>
                  <th className="py-2.5 pr-4">Total Deposits</th>
                  <th className="py-2.5 pr-4">Total Spending</th>
                  <th className="py-2.5 pr-4">Pending Deposits</th>
                  <th className="py-2.5">Manual Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredWallets.map((w) => (
                  <tr key={w.userId} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-white">{w.fullName}</p>
                      <p className="text-[11px] text-slate-400">{w.email}</p>
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular font-bold text-amber-300">
                      {formatNpr(w.availableBalance)}
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular text-emerald-300">
                      {formatNpr(w.totalDeposits)}
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular text-slate-300">
                      {formatNpr(w.totalSpending)}
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular text-slate-400">
                      {w.pendingDepositsCount}
                    </td>
                    <td className="py-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustCustomer(w);
                          setAdjustType('Admin Credit');
                          setAdjustAmount('');
                          setAdjustReason('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-200 hover:bg-amber-500/25 font-semibold"
                      >
                        Credit / Debit
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredWallets.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No matching customer wallets found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. TRANSACTION LEDGER & CSV EXPORT */}
      {subTab === 'transactions' && (
        <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 items-end">
            <div className="lg:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1">Search Ledger</label>
              <input
                type="text"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder="Tx ID, email, reference, reason..."
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Type</label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value)}
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="">All Types</option>
                <option value="Deposit">Deposit</option>
                <option value="Purchase">Purchase</option>
                <option value="Refund">Refund</option>
                <option value="Admin Credit">Admin Credit</option>
                <option value="Admin Debit">Admin Debit</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">From Date</label>
              <input
                type="date"
                value={txFrom}
                onChange={(e) => setTxFrom(e.target.value)}
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">To Date</label>
              <input
                type="date"
                value={txTo}
                onChange={(e) => setTxTo(e.target.value)}
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <button
              type="button"
              disabled={exportingCsv}
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingCsv ? 'Exporting...' : 'Export CSV'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">Status filter:</span>
            {['', 'Completed', 'Pending', 'Rejected'].map((st) => (
              <button
                key={st || 'all'}
                type="button"
                onClick={() => setTxStatus(st)}
                className={`px-2.5 py-1 rounded-lg border ${
                  txStatus === st
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#06080d] border-slate-800 text-slate-400'
                }`}
              >
                {st || 'All'}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2.5 pr-4">Tx ID</th>
                  <th className="py-2.5 pr-4">Customer</th>
                  <th className="py-2.5 pr-4">Type</th>
                  <th className="py-2.5 pr-4">Amount</th>
                  <th className="py-2.5 pr-4">Prev → New</th>
                  <th className="py-2.5 pr-4">Reference / Reason</th>
                  <th className="py-2.5 pr-4">Admin</th>
                  <th className="py-2.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredTransactions.map((tx) => {
                  const isDebit = tx.type === 'Purchase' || tx.type === 'Admin Debit';
                  return (
                    <tr key={tx.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-4 font-mono-tabular font-bold text-amber-300">
                        {tx.txCode}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="text-white font-medium">{tx.userName || `User #${tx.userId}`}</p>
                        <p className="text-[11px] text-slate-400">{tx.userEmail || ''}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isDebit ? 'text-rose-300' : 'text-emerald-300'
                          }`}
                        >
                          {isDebit ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          )}
                          {tx.type}
                        </span>
                      </td>
                      <td
                        className={`py-3 pr-4 font-mono-tabular font-bold ${
                          isDebit ? 'text-rose-300' : 'text-emerald-300'
                        }`}
                      >
                        {isDebit ? '-' : '+'}
                        {formatNpr(tx.amountNpr)}
                      </td>
                      <td className="py-3 pr-4 font-mono-tabular text-slate-300">
                        {formatNpr(tx.previousBalance)} →{' '}
                        <span className="text-amber-300 font-semibold">{formatNpr(tx.newBalance)}</span>
                      </td>
                      <td className="py-3 pr-4 max-w-xs">
                        <p className="font-mono-tabular text-[11px] text-sky-300">{tx.referenceId}</p>
                        <p className="text-slate-400 truncate">{tx.reason}</p>
                      </td>
                      <td className="py-3 pr-4 text-slate-400">{tx.adminEmail || '—'}</td>
                      <td className="py-3 font-mono-tabular text-slate-400">
                        {formatDateTime(tx.createdAt)}
                      </td>
                    </tr>
                  );
                })}
                {filteredTransactions.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No wallet transactions found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DEPOSIT INSPECTION MODAL */}
      {selectedDeposit && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#0a0c13] border border-amber-500/40 p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-amber-500/20">
              <div>
                <p className="font-mono-tabular text-lg font-bold text-amber-300">
                  {selectedDeposit.depositCode}
                </p>
                <p className="text-xs text-slate-400">
                  {selectedDeposit.userName} ({selectedDeposit.userEmail}) ·{' '}
                  {formatDateTime(selectedDeposit.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDeposit(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-3 text-xs">
                <div className="rounded-2xl bg-[#06080d] border border-slate-800 p-4 space-y-2">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Requested Amount:</span>
                    <span className="font-mono-tabular font-bold text-amber-300 text-sm">
                      {formatNpr(selectedDeposit.amountNpr)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">eSewa Transaction ID:</span>
                    <span className="font-mono-tabular font-semibold text-white">
                      {selectedDeposit.transactionRef}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Current Status:</span>
                    <span className="font-semibold text-amber-300">{selectedDeposit.status}</span>
                  </div>
                  {selectedDeposit.reviewedBy && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">Reviewed By:</span>
                      <span className="text-slate-300">{selectedDeposit.reviewedBy}</span>
                    </div>
                  )}
                </div>

                {selectedDeposit.status === 'Pending' ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-rose-300">
                        Rejection Reason (required if rejecting)
                      </label>
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="e.g. eSewa receipt amount does not match"
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-rose-400"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={depositBusy}
                        onClick={() => void handleApproveDeposit(selectedDeposit)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Approve &amp; Credit Wallet</span>
                      </button>
                      <button
                        type="button"
                        disabled={depositBusy}
                        onClick={() => void handleRejectDeposit(selectedDeposit)}
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#06080d] border border-slate-800 p-3 text-slate-300">
                    This deposit request has already been processed ({selectedDeposit.status}).
                    {selectedDeposit.rejectionReason && (
                      <p className="text-rose-300 mt-1">Reason: {selectedDeposit.rejectionReason}</p>
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#06080d] border border-slate-800 p-4 flex items-center justify-center min-h-[240px]">
                {depositProofUrl ? (
                  <img
                    src={depositProofUrl}
                    alt="eSewa deposit payment proof"
                    className="max-h-72 object-contain rounded-lg"
                  />
                ) : (
                  <p className="text-xs text-slate-400">Loading eSewa receipt screenshot...</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MANUAL CREDIT / DEBIT MODAL */}
      {adjustCustomer && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleAdjustWallet}
            className="w-full max-w-md rounded-3xl bg-[#0a0c13] border border-amber-500/40 p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold text-white">Adjust Wallet Balance</h3>
                <p className="text-xs text-slate-400">
                  {adjustCustomer.fullName} · Current: {formatNpr(adjustCustomer.availableBalance)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustCustomer(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['Admin Credit', 'Admin Debit'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAdjustType(t)}
                  className={`py-2.5 rounded-xl text-xs font-bold border ${
                    adjustType === t
                      ? t === 'Admin Credit'
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                        : 'bg-rose-500/20 border-rose-400 text-rose-300'
                      : 'bg-[#06080d] border-slate-800 text-slate-400'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Amount (NPR)</label>
              <input
                type="number"
                min={1}
                max={500000}
                required
                value={adjustAmount}
                onChange={(e) => setAdjustAmount(e.target.value)}
                placeholder="e.g. 500"
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3.5 py-2.5 text-sm font-mono-tabular text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Audit Reason *</label>
              <input
                type="text"
                required
                minLength={3}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="e.g. Bonus reward credit or reversal adjustment"
                className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <button
              type="submit"
              disabled={adjustBusy}
              className="w-full py-3 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 disabled:opacity-50"
            >
              {adjustBusy ? 'Applying...' : `Confirm ${adjustType}`}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
