import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Lock,
  QrCode,
  ShieldCheck,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { apiFetch, formatNpr } from '../lib/api.ts';
import type {
  CustomerWallet,
  DiscountSettings,
  GameCategory,
  PaymentMethod,
  Product,
  UserProfile,
  WebsiteSettings,
} from '../shared/types.ts';
import { SurpriseRewardReveal } from './SurpriseRewardModal.tsx';

interface OrderDrawerProps {
  open: boolean;
  onClose: () => void;
  categories: GameCategory[];
  products: Product[];
  initialCategorySlug?: string;
  initialProductId?: number;
  user: UserProfile | null;
  settings: WebsiteSettings;
  discountSettings: DiscountSettings;
  onOrderCreated: (orderCode: string) => void;
  onNavigateToSignIn?: () => void;
  onNavigateToWallet?: () => void;
  onNotify: (title: string, message: string, type: 'success' | 'error' | 'info') => void;
}

export function OrderDrawer({
  open,
  onClose,
  categories,
  products,
  initialCategorySlug,
  initialProductId,
  user,
  settings,
  discountSettings,
  onOrderCreated,
  onNavigateToSignIn,
  onNavigateToWallet,
  onNotify,
}: OrderDrawerProps) {
  const [step, setStep] = useState<'details' | 'surprise' | 'payment' | 'success'>('details');
  const [categorySlug, setCategorySlug] = useState<string>('');
  const [productId, setProductId] = useState<number>(0);

  const [playerUid, setPlayerUid] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [serverRegion, setServerRegion] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');

  const [discountAmount, setDiscountAmount] = useState(0);
  const [payableAmount, setPayableAmount] = useState(0);
  const [surpriseToken, setSurpriseToken] = useState<string | null>(null);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('eSewa');
  const [wallet, setWallet] = useState<CustomerWallet | null>(null);
  const [loadingWallet, setLoadingWallet] = useState(false);

  const [transactionRef, setTransactionRef] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdOrderCode, setCreatedOrderCode] = useState('');
  const [createdMethod, setCreatedMethod] = useState<PaymentMethod>('eSewa');

  useEffect(() => {
    if (!open) return;
    setStep('details');
    setFormError(null);
    setDiscountAmount(0);
    setSurpriseToken(null);
    setTransactionRef('');
    setScreenshotFile(null);
    setScreenshotPreview(null);
    setCreatedOrderCode('');
    setIdempotencyKey(crypto.randomUUID());

    const defaultCat = initialCategorySlug || categories[0]?.slug || '';
    setCategorySlug(defaultCat);

    const catProducts = products.filter((p) => p.categorySlug === defaultCat);
    const chosenProd =
      (initialProductId && products.find((p) => p.id === initialProductId)) || catProducts[0];
    if (chosenProd) {
      setProductId(chosenProd.id);
      setPayableAmount(chosenProd.priceNpr);
    }

    if (user) {
      setCustomerName(user.fullName || '');
      setCustomerEmail(user.email || '');
      if (user.id > 0) {
        setLoadingWallet(true);
        apiFetch<{ wallet: CustomerWallet }>('/api/wallet')
          .then((res) => {
            setWallet(res.wallet);
            if (!settings.esewaEnabled || res.wallet.availableBalance >= (chosenProd?.priceNpr ?? 0)) {
              setPaymentMethod('Wallet');
            } else {
              setPaymentMethod('eSewa');
            }
          })
          .catch(() => setWallet(null))
          .finally(() => setLoadingWallet(false));
      } else {
        setWallet(null);
        setPaymentMethod('eSewa');
      }
    }
  }, [open, initialCategorySlug, initialProductId, categories, products, user, settings.esewaEnabled]);

  useEffect(() => {
    return () => {
      if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    };
  }, [screenshotPreview]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.slug === categorySlug) || categories[0],
    [categories, categorySlug]
  );

  const categoryProducts = useMemo(
    () => products.filter((p) => p.categorySlug === activeCategory?.slug),
    [products, activeCategory]
  );

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === productId) || categoryProducts[0],
    [products, productId, categoryProducts]
  );

  if (!open) return null;

  const canUseWallet = Boolean(user && user.id > 0);
  const walletBalance = wallet?.availableBalance ?? 0;
  const insufficientWallet = paymentMethod === 'Wallet' && walletBalance < payableAmount;

  const handleCategoryChange = (slug: string) => {
    setCategorySlug(slug);
    const firstProd = products.find((p) => p.categorySlug === slug);
    if (firstProd) {
      setProductId(firstProd.id);
      setPayableAmount(firstProd.priceNpr);
    }
    setDiscountAmount(0);
    setSurpriseToken(null);
  };

  const handleProductChange = (id: number) => {
    setProductId(id);
    const prod = products.find((p) => p.id === id);
    if (prod) {
      setPayableAmount(prod.priceNpr);
    }
    setDiscountAmount(0);
    setSurpriseToken(null);
  };

  const handleProceedFromDetails = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!user) {
      setFormError('Please sign in to place a top-up order.');
      return;
    }
    if (settings.maintenanceMode) {
      setFormError(settings.maintenanceMessage || 'Storefront is under maintenance.');
      return;
    }
    if (!selectedProduct || !activeCategory) {
      setFormError('Please select a game and package.');
      return;
    }
    if (selectedProduct.availability === 'out_of_stock') {
      setFormError(`${selectedProduct.name} is currently out of stock.`);
      return;
    }
    if (playerUid.trim().length < 3) {
      setFormError(`Please enter a valid ${activeCategory.uidLabel}.`);
      return;
    }
    if (activeCategory.requiresServer && serverRegion.trim().length < 2) {
      setFormError('Please enter your Server / Zone ID.');
      return;
    }
    if (customerName.trim().length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }

    if (discountSettings.enabled && selectedProduct.discountEligible) {
      setStep('surprise');
    } else {
      setDiscountAmount(0);
      setPayableAmount(selectedProduct.priceNpr);
      setSurpriseToken(null);
      setStep('payment');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFormError('Please upload a PNG, JPG, or WEBP screenshot.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Screenshot image must be under 5 MB.');
      return;
    }
    setFormError(null);
    setScreenshotFile(file);
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotPreview(URL.createObjectURL(file));
  };

  const handleSubmitOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || submitting) return;
    setFormError(null);

    if (paymentMethod === 'Wallet') {
      if (!canUseWallet) {
        setFormError('Please sign in with a customer account to pay using wallet balance.');
        return;
      }
      if (walletBalance < payableAmount) {
        setFormError('INSUFFICIENT BALANCE! PLEASE ADD FUNDS TO YOUR WALLET.');
        return;
      }
    } else {
      if (!settings.esewaEnabled) {
        setFormError('eSewa QR payments are temporarily paused. Use Wallet Balance instead.');
        return;
      }
      if (transactionRef.trim().length < 4) {
        setFormError('Please enter your eSewa Transaction Reference ID.');
        return;
      }
      if (!screenshotFile) {
        setFormError('Please upload your eSewa payment screenshot.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('productId', String(selectedProduct.id));
      formData.append('playerUid', playerUid.trim());
      formData.append('playerName', playerName.trim());
      formData.append('serverRegion', serverRegion.trim());
      formData.append('customerName', customerName.trim());
      formData.append('customerEmail', customerEmail.trim());
      formData.append('paymentMethod', paymentMethod);
      formData.append('idempotencyKey', idempotencyKey);
      if (surpriseToken) {
        formData.append('surpriseToken', surpriseToken);
      }
      if (paymentMethod === 'eSewa') {
        formData.append('transactionRef', transactionRef.trim());
        if (screenshotFile) {
          formData.append('screenshot', screenshotFile);
        }
      }

      const res = await apiFetch<{
        orderCode: string;
        payableAmount: number;
        discountAmount: number;
        paymentMethod: PaymentMethod;
      }>('/api/orders', {
        method: 'POST',
        body: formData,
      });

      setCreatedOrderCode(res.orderCode);
      setCreatedMethod(res.paymentMethod || paymentMethod);
      setStep('success');
      onNotify(
        'Order Submitted!',
        res.paymentMethod === 'Wallet'
          ? `Order ${res.orderCode} paid via Wallet Balance and queued for delivery.`
          : `Order ${res.orderCode} is now Pending Verification.`,
        'success'
      );
      onOrderCreated(res.orderCode);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to submit order.';
      setFormError(msg);
      onNotify('Order Submission Error', msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
      <div className="relative w-full max-w-xl bg-[#080d1d] border-l border-slate-800 h-full overflow-y-auto flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#080d1d]/95 backdrop-blur-md border-b border-slate-800">
          <div className="flex items-center gap-3">
            {step === 'payment' && (
              <button
                type="button"
                onClick={() => setStep('details')}
                aria-label="Back to order details"
                className="p-1.5 rounded-lg bg-[#0d1326] border border-slate-700 text-slate-300 hover:text-white"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                {step === 'success' ? 'Order Confirmed' : 'Top-Up Checkout'}
              </h2>
              <p className="text-xs text-slate-400">
                {activeCategory?.name || 'Gaming Top-Up'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 flex-1 space-y-6">
          {!user ? (
            <div className="rounded-2xl border border-blue-500/35 bg-[#0d1326] p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-blue-500/15 border border-blue-500/30 mx-auto flex items-center justify-center">
                <Lock className="w-6 h-6 text-sky-300" />
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-lg font-bold text-white">
                  Sign In Required to Top Up
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  For account safety and order tracking, only signed-in users can place a top-up order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onNavigateToSignIn) onNavigateToSignIn();
                  else onClose();
                }}
                className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500"
              >
                Sign In / Create Account
              </button>
            </div>
          ) : settings.maintenanceMode ? (
            <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-6 text-center space-y-3">
              <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
              <h3 className="font-display text-lg font-bold text-white">Store Under Maintenance</h3>
              <p className="text-xs text-amber-200 leading-relaxed">
                {settings.maintenanceMessage || 'Top-up checkout is temporarily paused.'}
              </p>
            </div>
          ) : (
            <>
              {formError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              {step === 'details' && (
                <form onSubmit={handleProceedFromDetails} className="space-y-5">
                  {/* Game Selector */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">Select Game</label>
                    <div className="grid grid-cols-2 gap-2">
                      {categories.map((cat) => (
                        <button
                          key={cat.slug}
                          type="button"
                          onClick={() => handleCategoryChange(cat.slug)}
                          className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left transition-all ${
                            activeCategory?.slug === cat.slug
                              ? 'bg-blue-600/20 border-blue-500 text-white'
                              : 'bg-[#0d1326] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                          }`}
                        >
                          {cat.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Package Selector */}
                  <div className="space-y-1.5">
                    <label htmlFor="checkout-package" className="block text-xs font-medium text-slate-300">
                      Selected Package
                    </label>
                    <select
                      id="checkout-package"
                      value={selectedProduct?.id || ''}
                      onChange={(e) => handleProductChange(Number(e.target.value))}
                      className="w-full rounded-xl bg-[#0d1326] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                    >
                      {categoryProducts.map((prod) => (
                        <option
                          key={prod.id}
                          value={prod.id}
                          disabled={prod.availability === 'out_of_stock'}
                        >
                          {prod.name} — {formatNpr(prod.priceNpr)}
                          {discountSettings.enabled && prod.discountEligible ? ' · Surprise Gift' : ''}
                          {prod.availability === 'out_of_stock' ? ' (Out of Stock)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Player Info */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="player-uid" className="block text-xs font-medium text-slate-300">
                        {activeCategory?.uidLabel || 'Player UID'} *
                      </label>
                      <input
                        id="player-uid"
                        type="text"
                        required
                        value={playerUid}
                        onChange={(e) => setPlayerUid(e.target.value)}
                        placeholder="Enter UID / ID"
                        className="w-full rounded-xl bg-[#0d1326] border border-slate-700 px-3.5 py-2.5 text-sm font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="player-name" className="block text-xs font-medium text-slate-300">
                        In-Game Name
                      </label>
                      <input
                        id="player-name"
                        type="text"
                        value={playerName}
                        onChange={(e) => setPlayerName(e.target.value)}
                        placeholder="Optional character nickname"
                        className="w-full rounded-xl bg-[#0d1326] border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {activeCategory?.requiresServer && (
                    <div className="space-y-1.5">
                      <label htmlFor="server-region" className="block text-xs font-medium text-slate-300">
                        Server / Zone ID *
                      </label>
                      <input
                        id="server-region"
                        type="text"
                        required
                        value={serverRegion}
                        onChange={(e) => setServerRegion(e.target.value)}
                        placeholder="e.g. 12345"
                        className="w-full rounded-xl bg-[#0d1326] border border-slate-700 px-3.5 py-2.5 text-sm font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  )}

                  {/* Customer Contact */}
                  <div className="pt-2 border-t border-slate-800/80 space-y-4">
                    <p className="text-xs font-semibold text-slate-300">Customer Contact</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label htmlFor="cust-name" className="block text-xs font-medium text-slate-300">
                          Your Full Name *
                        </label>
                        <input
                          id="cust-name"
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Full name"
                          className="w-full rounded-xl bg-[#0d1326] border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="cust-email" className="block text-xs font-medium text-slate-300">
                          Email Address *
                        </label>
                        <input
                          id="cust-email"
                          type="email"
                          required
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full rounded-xl bg-[#0d1326] border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>
                  </div>

                  {selectedProduct && (
                    <div className="rounded-xl bg-[#0d1326] border border-slate-800 p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs text-slate-400">Selected Package</p>
                        <p className="text-sm font-semibold text-white">
                          {selectedProduct.name}
                          {discountSettings.enabled && selectedProduct.discountEligible && (
                            <span className="ml-2 text-xs font-semibold text-amber-300">
                              · Surprise Gift
                            </span>
                          )}
                        </p>
                      </div>
                      <p className="font-mono-tabular text-lg font-bold text-sky-300">
                        {formatNpr(selectedProduct.priceNpr)}
                      </p>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full py-3.5 px-5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 shadow-lg shadow-blue-600/25 transition-all"
                  >
                    Continue to Payment
                  </button>
                </form>
              )}

              {step === 'surprise' && selectedProduct && (
                <SurpriseRewardReveal
                  productId={selectedProduct.id}
                  productName={selectedProduct.name}
                  originalPrice={selectedProduct.priceNpr}
                  logoUrl={settings.logoUrl}
                  onResolved={(res) => {
                    setDiscountAmount(res.discountAmount);
                    setPayableAmount(res.finalAmount);
                    setSurpriseToken(res.surpriseToken);
                    setStep('payment');
                  }}
                />
              )}

              {step === 'payment' && selectedProduct && (
                <form onSubmit={handleSubmitOrder} className="space-y-5">
                  {/* Payable Summary */}
                  <div className="rounded-xl bg-[#0d1326] border border-slate-800 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>
                        {activeCategory?.name} — {selectedProduct.name}
                      </span>
                      <span className="font-mono-tabular">
                        {formatNpr(selectedProduct.priceNpr)}
                      </span>
                    </div>
                    {discountAmount > 0 && (
                      <div className="flex items-center justify-between text-xs text-emerald-400">
                        <span>Surprise Reward Applied</span>
                        <span className="font-mono-tabular">- {formatNpr(discountAmount)}</span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                      <span className="text-sm font-semibold text-white">Total Payable</span>
                      <span className="font-mono-tabular text-xl font-bold text-amber-300">
                        {formatNpr(payableAmount)}
                      </span>
                    </div>
                  </div>

                  {/* 2 Payment Methods Selector */}
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-300">
                      Choose Payment Method
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {canUseWallet && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentMethod('Wallet');
                            setFormError(null);
                          }}
                          className={`p-3.5 rounded-2xl border text-left transition-all space-y-1 ${
                            paymentMethod === 'Wallet'
                              ? 'bg-gradient-to-br from-[#1b1506] to-[#0c0e18] border-amber-400 text-amber-200 shadow-lg shadow-amber-500/10'
                              : 'bg-[#0d1326] border-slate-800 text-slate-300 hover:border-amber-500/40'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                              <Wallet className="w-4 h-4 text-amber-400" />
                              SULOK Wallet Balance
                            </span>
                          </div>
                          <p className="font-mono-tabular text-xs text-amber-300/90">
                            {loadingWallet
                              ? 'Loading balance...'
                              : `Available: ${formatNpr(walletBalance)}`}
                          </p>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('eSewa');
                          setFormError(null);
                        }}
                        className={`p-3.5 rounded-2xl border text-left transition-all space-y-1 ${
                          paymentMethod === 'eSewa'
                            ? 'bg-gradient-to-br from-[#0a1d19] to-[#0d1326] border-emerald-400 text-emerald-200 shadow-lg shadow-emerald-500/10'
                            : 'bg-[#0d1326] border-slate-800 text-slate-300 hover:border-emerald-500/40'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                            <QrCode className="w-4 h-4 text-emerald-400" />
                            eSewa QR Payment
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">Scan QR &amp; upload receipt</p>
                      </button>
                    </div>
                  </div>

                  {paymentMethod === 'Wallet' ? (
                    <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-br from-[#141007] to-[#090b13] p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs text-amber-300/80 font-medium">
                            SULOK GAMES HUB Wallet Balance
                          </p>
                          <p className="font-mono-tabular text-2xl font-extrabold text-amber-300 mt-0.5">
                            {formatNpr(walletBalance)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] text-slate-400">After Purchase</p>
                          <p
                            className={`font-mono-tabular text-sm font-bold ${
                              insufficientWallet ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {insufficientWallet
                              ? 'Insufficient'
                              : formatNpr(walletBalance - payableAmount)}
                          </p>
                        </div>
                      </div>

                      {insufficientWallet ? (
                        <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 p-4 space-y-3">
                          <p className="text-xs font-extrabold text-rose-300 tracking-wide">
                            INSUFFICIENT BALANCE! PLEASE ADD FUNDS TO YOUR WALLET.
                          </p>
                          <p className="text-[11px] text-rose-200/80">
                            You need {formatNpr(payableAmount - walletBalance)} more to complete this order via Wallet, or switch to eSewa QR Payment above.
                          </p>
                          {onNavigateToWallet && (
                            <button
                              type="button"
                              onClick={onNavigateToWallet}
                              className="w-full py-2.5 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400"
                            >
                              Add Balance to Wallet
                            </button>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {formatNpr(payableAmount)} will be securely deducted from your SULOK Wallet and your order will enter the Pending delivery queue immediately—no screenshot required.
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={submitting || insufficientWallet || loadingWallet}
                        className="w-full py-3.5 px-5 rounded-xl text-sm font-bold text-black bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 shadow-lg shadow-amber-500/20 disabled:opacity-45 transition-all"
                      >
                        {submitting
                          ? 'Processing Wallet Payment...'
                          : `Pay with Wallet (${formatNpr(payableAmount)})`}
                      </button>
                    </div>
                  ) : !settings.esewaEnabled ? (
                    <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-6 text-center space-y-2">
                      <AlertCircle className="w-7 h-7 text-rose-400 mx-auto" />
                      <h3 className="font-display text-base font-bold text-white">
                        eSewa QR Payments Paused
                      </h3>
                      <p className="text-xs text-rose-200 leading-relaxed">
                        Direct eSewa QR submissions are temporarily paused. Please choose SULOK Wallet Balance above if you have funds.
                      </p>
                    </div>
                  ) : (
                    <>
                      {/* eSewa QR Display */}
                      <div className="rounded-2xl bg-[#0d1326] border border-slate-800 p-5 flex flex-col items-center text-center space-y-3">
                        <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-400">
                          <ShieldCheck className="w-4 h-4" />
                          <span>Official eSewa QR Payment</span>
                        </div>

                        {settings.esewaQrUrl ? (
                          <div className="p-3 rounded-2xl bg-white shadow-lg">
                            <img
                              src={settings.esewaQrUrl}
                              alt="eSewa Payment QR Code"
                              referrerPolicy="no-referrer"
                              className="w-52 h-52 object-contain"
                            />
                          </div>
                        ) : (
                          <div className="w-52 h-52 rounded-2xl border border-dashed border-slate-700 bg-[#060913] flex flex-col items-center justify-center p-4 space-y-2">
                            <QrCode className="w-12 h-12 text-slate-500" />
                            <p className="text-xs font-medium text-slate-300">
                              eSewa QR Code Pending Upload
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Admin can upload the live eSewa QR from Admin Settings.
                            </p>
                          </div>
                        )}

                        <div className="w-full text-left rounded-xl bg-[#060913] border border-slate-800/80 p-3.5 text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                          {settings.paymentInstructions}
                        </div>
                      </div>

                      {/* Transaction Reference */}
                      <div className="space-y-1.5">
                        <label htmlFor="tx-ref" className="block text-xs font-medium text-slate-300">
                          eSewa Transaction Reference / Code *
                        </label>
                        <input
                          id="tx-ref"
                          type="text"
                          required
                          value={transactionRef}
                          onChange={(e) => setTransactionRef(e.target.value)}
                          placeholder="e.g. 0A7X9K2M"
                          className="w-full rounded-xl bg-[#0d1326] border border-slate-700 px-3.5 py-2.5 text-sm font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                        />
                      </div>

                      {/* Payment Screenshot Upload */}
                      <div className="space-y-2">
                        <label className="block text-xs font-medium text-slate-300">
                          Payment Screenshot Proof *
                        </label>
                        <label className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-[#0d1326] hover:border-blue-500/70 p-4 cursor-pointer transition-colors">
                          {screenshotPreview ? (
                            <img
                              src={screenshotPreview}
                              alt="Uploaded payment proof preview"
                              className="max-h-44 rounded-lg object-contain"
                            />
                          ) : (
                            <>
                              <Upload className="w-6 h-6 text-sky-400" />
                              <span className="text-xs text-slate-300">
                                Click to upload eSewa receipt screenshot (PNG/JPG/WEBP)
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
                        className="w-full py-3.5 px-5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-emerald-600 to-blue-600 hover:from-emerald-500 hover:to-blue-500 shadow-lg shadow-blue-600/20 disabled:opacity-60 transition-all"
                      >
                        {submitting
                          ? 'Submitting Order...'
                          : `Submit Order (${formatNpr(payableAmount)})`}
                      </button>
                    </>
                  )}
                </form>
              )}

              {step === 'success' && (
                <div className="rounded-2xl bg-[#0d1326] border border-emerald-500/35 p-6 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 mx-auto flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8 text-emerald-400" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-xl font-bold text-white">
                      Order Submitted Successfully
                    </h3>
                    <p className="text-sm text-slate-300">
                      {createdMethod === 'Wallet'
                        ? 'Paid from your SULOK Wallet Balance. Track delivery progress in Account > My Orders.'
                        : 'Save your Order ID below to track payment verification and delivery.'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#060913] border border-slate-800 p-4 space-y-1">
                    <p className="text-xs text-slate-400">Your Unique Order ID</p>
                    <p className="font-mono-tabular text-xl font-bold text-amber-300 tracking-wide">
                      {createdOrderCode}
                    </p>
                    <p className="text-xs text-amber-300 pt-1">
                      Status: Pending {createdMethod === 'Wallet' ? 'Delivery' : 'Verification'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 transition-all"
                  >
                    Done
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
