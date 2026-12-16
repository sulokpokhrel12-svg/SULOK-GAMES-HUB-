import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Eye,
  Plus,
  QrCode,
  RefreshCw,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiFetch, fetchProtectedImageUrl, formatDateTime, formatNpr } from '../lib/api.ts';
import type {
  CustomerWallet,
  DepositRequest,
  WalletTransaction,
  WebsiteSettings,
} from '../shared/types.ts';

interface CustomerWalletSectionProps {
  settings: WebsiteSettings;
  onNotify: (title: string, message: string, type: 'success' | 'error' | 'info') => void;
  onWalletLoaded?: (wallet: CustomerWallet) => void;
}

const QUICK_AMOUNTS = [100, 250, 500, 1000, 2500];

export function CustomerWalletSection({
  settings,
  onNotify,
  onWalletLoaded,
}: CustomerWalletSectionProps) {
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<CustomerWallet | null>(null);
  const [deposits, setDeposits] = useState<DepositRequest[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Add Balance Modal
  const [addOpen, setAddOpen] = useState(false);
  const [amountInput, setAmountInput] = useState('500');
  const [txRefInput, setTxRefInput] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedDepositCode, setSubmittedDepositCode] = useState<string | null>(null);

  // Deposit Screenshot Preview Modal
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [proofTitle, setProofTitle] = useState('');

  const loadWallet = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        wallet: CustomerWallet;
        deposits: DepositRequest[];
        transactions: WalletTransaction[];
      }>('/api/wallet');
      setWallet(res.wallet);
      setDeposits(res.deposits);
      setTransactions(res.transactions);
      onWalletLoaded?.(res.wallet);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load wallet.');
    } finally {
      setLoading(false);
    }
  }, [onWalletLoaded]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  useEffect(() => {
    return () => {
      if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
      if (proofUrl) URL.revokeObjectURL(proofUrl);
    };
  }, [screenshotPreview, proofUrl]);

  const openAddBalance = () => {
    setFormError(null);
    setSubmittedDepositCode(null);
    setAmountInput('500');
    setTxRefInput('');
    setScreenshotFile(null);
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotPreview(null);
    setIdempotencyKey(crypto.randomUUID());
    setAddOpen(true);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFormError('Only PNG, JPG, or WEBP payment screenshots are accepted.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Screenshot file must be smaller than 5 MB.');
      return;
    }
    setFormError(null);
    setScreenshotFile(file);
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotPreview(URL.createObjectURL(file));
  };

  const handleDepositSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);

    const parsedAmount = Math.floor(Number(amountInput));
    if (!Number.isFinite(parsedAmount) || parsedAmount < 50 || parsedAmount > 500000) {
      setFormError('Minimum deposit amount is Rs. 50 (whole NPR up to Rs. 5,00,000).');
      return;
    }
    if (txRefInput.trim().length < 4) {
      setFormError('Please enter your eSewa Transaction ID / Reference.');
      return;
    }
    if (!screenshotFile) {
      setFormError('Please upload your eSewa payment screenshot.');
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('amountNpr', String(parsedAmount));
      fd.append('transactionRef', txRefInput.trim());
      fd.append('idempotencyKey', idempotencyKey);
      fd.append('screenshot', screenshotFile);

      const res = await apiFetch<{ deposit: DepositRequest }>('/api/wallet/deposit', {
        method: 'POST',
        body: fd,
      });

      setSubmittedDepositCode(res.deposit.depositCode);
      onNotify(
        'Deposit Request Submitted',
        `Request ${res.deposit.depositCode} (Rs. ${parsedAmount}) is pending admin verification.`,
        'success'
      );
      await loadWallet();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit deposit request.';
      setFormError(msg);
      onNotify('Deposit Failed', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspectDepositProof = async (dep: DepositRequest) => {
    if (!dep.screenshotUrl) return;
    try {
      const url = await fetchProtectedImageUrl(dep.screenshotUrl);
      if (proofUrl) URL.revokeObjectURL(proofUrl);
      setProofTitle(`${dep.depositCode} — eSewa Ref: ${dep.transactionRef}`);
      setProofUrl(url);
    } catch {
      onNotify('Preview Error', 'Unable to open payment screenshot.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Black & Gold Wallet Card */}
      <div className="relative rounded-3xl overflow-hidden border border-amber-500/35 bg-gradient-to-br from-[#0b0d14] via-[#07090f] to-[#120e05] p-6 sm:p-8 shadow-xl shadow-black/50">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-amber-300">
              <Wallet className="w-4 h-4 text-amber-400" />
              <span>SULOK GAMES HUB WALLET</span>
            </div>
            <div className="flex items-baseline gap-3">
              <p className="font-mono-tabular text-3xl sm:text-5xl font-extrabold text-amber-300 tracking-tight">
                {wallet ? formatNpr(wallet.availableBalance) : 'Rs. 0'}
              </p>
              <span className="text-xs text-slate-400">Available Balance</span>
            </div>
            <p className="text-xs text-slate-400 max-w-md leading-relaxed">
              Pre-load NPR funds via eSewa QR once and pay instantly for Free Fire, PUBG Mobile,
              Mobile Legends, and Roblox top-ups.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={openAddBalance}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold text-black bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-500 hover:from-amber-200 hover:to-yellow-400 shadow-lg shadow-amber-500/20 transition-all"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>ADD BALANCE</span>
            </button>
            <button
              type="button"
              onClick={() => void loadWallet()}
              aria-label="Refresh wallet balance"
              className="p-3.5 rounded-xl bg-black/50 border border-amber-500/25 text-amber-200 hover:border-amber-400/60 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-6 mt-6 border-t border-amber-500/20">
          <div className="rounded-2xl bg-black/40 border border-amber-500/15 p-4 space-y-1">
            <p className="text-[11px] text-slate-400">Available Balance</p>
            <p className="font-mono-tabular text-lg font-bold text-amber-300">
              {wallet ? formatNpr(wallet.availableBalance) : 'Rs. 0'}
            </p>
          </div>
          <div className="rounded-2xl bg-black/40 border border-amber-500/15 p-4 space-y-1">
            <p className="text-[11px] text-slate-400">Total Deposits</p>
            <p className="font-mono-tabular text-lg font-bold text-emerald-300">
              {wallet ? formatNpr(wallet.totalDeposits) : 'Rs. 0'}
            </p>
          </div>
          <div className="rounded-2xl bg-black/40 border border-amber-500/15 p-4 space-y-1">
            <p className="text-[11px] text-slate-400">Total Spending</p>
            <p className="font-mono-tabular text-lg font-bold text-sky-300">
              {wallet ? formatNpr(wallet.totalSpending) : 'Rs. 0'}
            </p>
          </div>
          <div className="rounded-2xl bg-black/40 border border-amber-500/15 p-4 space-y-1">
            <p className="text-[11px] text-slate-400">Pending Deposits</p>
            <p className="font-mono-tabular text-lg font-bold text-amber-200">
              {wallet ? formatNpr(wallet.pendingDepositsAmount) : 'Rs. 0'}
            </p>
            <p className="text-[10px] text-slate-500">
              {wallet?.pendingDepositsCount || 0} awaiting approval
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Deposit Requests List */}
      {deposits.length > 0 && (
        <div className="rounded-2xl border border-amber-500/20 bg-[#090b11] overflow-hidden">
          <div className="px-5 py-4 border-b border-amber-500/15 flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-white">Deposit Requests</h3>
            <span className="text-xs text-slate-400">{deposits.length} requests</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#06080d] border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Deposit ID</th>
                  <th className="py-3 px-4 font-medium">Amount</th>
                  <th className="py-3 px-4 font-medium">eSewa Ref</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium">Submitted</th>
                  <th className="py-3 px-4 font-medium">Proof</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {deposits.map((dep) => (
                  <tr key={dep.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-mono-tabular font-bold text-amber-300">
                      {dep.depositCode}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular font-semibold text-white">
                      {formatNpr(dep.amountNpr)}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-300">
                      {dep.transactionRef}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          dep.status === 'Approved'
                            ? 'text-emerald-300'
                            : dep.status === 'Rejected'
                            ? 'text-rose-300'
                            : 'text-amber-300'
                        }`}
                      >
                        {dep.status === 'Approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : dep.status === 'Rejected' ? (
                          <AlertCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {dep.status}
                      </span>
                      {dep.status === 'Rejected' && dep.rejectionReason && (
                        <p className="text-[11px] text-rose-300/90 mt-0.5 max-w-[200px]">
                          {dep.rejectionReason}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono-tabular text-slate-400">
                      {formatDateTime(dep.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      {dep.screenshotUrl && (
                        <button
                          type="button"
                          onClick={() => void handleInspectDepositProof(dep)}
                          className="p-1.5 rounded-lg bg-[#06080d] border border-slate-700 text-slate-300 hover:text-white"
                          aria-label="View deposit proof"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Wallet Transaction History */}
      <div className="rounded-2xl border border-amber-500/20 bg-[#090b11] overflow-hidden">
        <div className="px-5 py-4 border-b border-amber-500/15 flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-white">Wallet Transaction History</h3>
          <span className="text-xs text-slate-400">{transactions.length} transactions</span>
        </div>

        {loading && transactions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Loading wallet ledger...</div>
        ) : transactions.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Wallet className="w-8 h-8 text-amber-400/60 mx-auto" />
            <p className="text-sm text-slate-300">No wallet transactions yet.</p>
            <p className="text-xs text-slate-500">
              Click ADD BALANCE above to top up your wallet via eSewa.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#06080d] border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-medium">Transaction ID</th>
                  <th className="py-3 px-4 font-medium">Date &amp; Time</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Amount</th>
                  <th className="py-3 px-4 font-medium">Previous</th>
                  <th className="py-3 px-4 font-medium">New Balance</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {transactions.map((tx) => {
                  const isCredit =
                    tx.type === 'Deposit' || tx.type === 'Refund' || tx.type === 'Admin Credit';
                  return (
                    <tr key={tx.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4">
                        <p className="font-mono-tabular font-bold text-amber-300">{tx.txCode}</p>
                        {tx.referenceId && (
                          <p className="text-[11px] font-mono-tabular text-slate-500">
                            Ref: {tx.referenceId}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-400">
                        {formatDateTime(tx.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isCredit ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          )}
                          {tx.type}
                        </span>
                        {tx.reason && (
                          <p className="text-[11px] text-slate-400 mt-0.5 max-w-[220px] truncate">
                            {tx.reason}
                          </p>
                        )}
                      </td>
                      <td
                        className={`py-3 px-4 font-mono-tabular font-bold ${
                          isCredit ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {isCredit ? '+' : '-'} {formatNpr(tx.amountNpr)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-slate-400">
                        {formatNpr(tx.previousBalance)}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-white">
                        {formatNpr(tx.newBalance)}
                      </td>
                      <td className="py-3 px-4">
                        <span className="text-emerald-300 font-semibold">{tx.status}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Balance Deposit Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl bg-[#090b11] border border-amber-500/35 p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-amber-500/20">
              <div>
                <h3 className="font-display text-lg font-bold text-amber-300">
                  Add Wallet Balance
                </h3>
                <p className="text-xs text-slate-400">Minimum deposit Rs. 50 via eSewa QR</p>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {submittedDepositCode ? (
              <div className="rounded-2xl bg-[#06080d] border border-emerald-500/35 p-6 text-center space-y-4">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <div className="space-y-1">
                  <h4 className="font-display text-lg font-bold text-white">
                    Deposit Request Submitted
                  </h4>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Your wallet will be credited automatically once an administrator verifies your
                    eSewa payment proof.
                  </p>
                </div>
                <div className="rounded-xl bg-[#0b0e17] border border-amber-500/25 p-3">
                  <p className="text-[11px] text-slate-400">Unique Deposit ID</p>
                  <p className="font-mono-tabular text-lg font-bold text-amber-300">
                    {submittedDepositCode}
                  </p>
                  <p className="text-[11px] text-amber-200 mt-1">Status: Pending Verification</p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="w-full py-2.5 rounded-xl text-sm font-bold text-black bg-amber-400 hover:bg-amber-300"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleDepositSubmit} className="space-y-4">
                {formError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-300">
                    Desired Deposit Amount (NPR, min Rs. 50) *
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={500000}
                    required
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="w-full rounded-xl bg-[#06080d] border border-amber-500/30 px-4 py-2.5 text-base font-mono-tabular font-bold text-amber-300 focus:outline-none focus:border-amber-400"
                  />
                  <div className="flex flex-wrap gap-2">
                    {QUICK_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setAmountInput(String(amt))}
                        className={`px-3 py-1 rounded-lg text-xs font-mono-tabular font-semibold border transition-colors ${
                          Number(amountInput) === amt
                            ? 'bg-amber-400 text-black border-amber-300'
                            : 'bg-[#06080d] border-slate-800 text-slate-300 hover:border-amber-500/40'
                        }`}
                      >
                        Rs. {amt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* eSewa QR */}
                <div className="rounded-2xl bg-[#06080d] border border-slate-800 p-4 flex flex-col items-center text-center space-y-2.5">
                  <p className="text-xs font-semibold text-emerald-400">
                    Scan &amp; Pay Exact Amount: {formatNpr(Math.max(0, Number(amountInput) || 0))}
                  </p>
                  {settings.esewaQrUrl ? (
                    <div className="p-2.5 rounded-xl bg-white">
                      <img
                        src={settings.esewaQrUrl}
                        alt="Official eSewa QR Code"
                        referrerPolicy="no-referrer"
                        className="w-44 h-44 object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-44 h-44 rounded-xl border border-dashed border-slate-700 flex flex-col items-center justify-center p-3 space-y-1.5">
                      <QrCode className="w-10 h-10 text-slate-500" />
                      <p className="text-[11px] text-slate-400">eSewa QR Code Pending Admin Upload</p>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    eSewa Transaction ID / Reference *
                  </label>
                  <input
                    type="text"
                    required
                    value={txRefInput}
                    onChange={(e) => setTxRefInput(e.target.value)}
                    placeholder="e.g. 0A7X9K2M"
                    className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3.5 py-2.5 text-sm font-mono-tabular text-white focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300">
                    Payment Screenshot *
                  </label>
                  <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-[#06080d] hover:border-amber-400/60 p-4 cursor-pointer">
                    {screenshotPreview ? (
                      <img
                        src={screenshotPreview}
                        alt="Deposit payment proof"
                        className="max-h-36 rounded-lg object-contain"
                      />
                    ) : (
                      <>
                        <Upload className="w-5 h-5 text-amber-300" />
                        <span className="text-xs text-slate-300">
                          Click to upload eSewa screenshot (PNG/JPG/WEBP)
                        </span>
                      </>
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="sr-only"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl text-sm font-bold text-black bg-gradient-to-r from-amber-300 to-yellow-500 hover:from-amber-200 hover:to-yellow-400 disabled:opacity-60"
                >
                  {submitting ? 'Submitting Deposit Request...' : 'Submit Deposit Request'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Proof Modal */}
      {proofUrl && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#090b11] border border-amber-500/30 overflow-hidden">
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
            <div className="p-4 bg-[#06080d] flex items-center justify-center">
              <img
                src={proofUrl}
                alt="Deposit payment screenshot"
                className="max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
