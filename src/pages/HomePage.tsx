import {
  ArrowRight,
  Crown,
  Headphones,
  ShieldCheck,
  Wallet,
  Zap,
} from 'lucide-react';
import { formatDateTime } from '../lib/api.ts';
import type {
  GameCategory,
  PageRoute,
  Product,
  PublicRecentOrder,
  WebsiteSettings,
} from '../shared/types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';

interface HomePageProps {
  settings: WebsiteSettings;
  categories: GameCategory[];
  products: Product[];
  recentOrders: PublicRecentOrder[];
  onSelectCategory: (slug: string) => void;
  onNavigate: (page: PageRoute) => void;
}

export function HomePage({
  settings,
  categories,
  products,
  recentOrders,
  onSelectCategory,
  onNavigate,
}: HomePageProps) {
  const heroStageArtwork =
    settings.heroBannerUrl && !settings.heroBannerUrl.includes('hero_gaming_arena_1797393666924')
      ? settings.heroBannerUrl
      : '/src/assets/images/hq_pubg_banner_1797395002508.jpg';

  return (
    <div className="space-y-12 pb-6">
      {/* Announcement Strip */}
      {settings.announcement && (
        <div className="border-b border-amber-500/20 bg-[#08090f]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 text-center text-xs font-medium text-amber-300">
            {settings.announcement}
          </div>
        </div>
      )}

      {/* Black & Gold Cinematic Hero + 4 Game Cards + 4-Item Trust Bar */}
      <section className="relative overflow-hidden bg-[#05060a] border-b border-amber-500/20">
        {/* Background Atmospheric Battlefield Artwork & Gold Geometric Rays */}
        <div className="absolute inset-0 pointer-events-none select-none">
          <div className="absolute inset-y-0 right-0 w-full lg:w-[68%] overflow-hidden">
            <img
              src={heroStageArtwork}
              alt="SULOK GAMES HUB arena showcase"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center opacity-60 scale-[1.04]"
            />
            {/* Warm Golden Aura Glow */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at 68% 36%, rgba(245, 185, 66, 0.28) 0%, rgba(217, 119, 6, 0.1) 34%, transparent 66%)',
              }}
            />
            {/* Angular Gold Energy Triangle Accent */}
            <svg
              aria-hidden="true"
              viewBox="0 0 800 500"
              className="hidden md:block absolute right-6 top-4 w-[520px] h-[360px] opacity-65"
            >
              <defs>
                <linearGradient id="goldEdge" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#fde68a" stopOpacity="0.9" />
                  <stop offset="55%" stopColor="#f59e0b" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#92400e" stopOpacity="0.08" />
                </linearGradient>
              </defs>
              <polygon
                points="140,260 690,45 520,420"
                fill="none"
                stroke="url(#goldEdge)"
                strokeWidth="2.5"
              />
              <line
                x1="90"
                y1="295"
                x2="740"
                y2="130"
                stroke="#fbbf24"
                strokeOpacity="0.35"
                strokeWidth="1.2"
              />
            </svg>
          </div>

          {/* Left & Bottom Scrim for High-Contrast Typography */}
          <div className="absolute inset-0 bg-gradient-to-r from-[#05060a] via-[#05060a]/90 to-[#05060a]/25" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#05060a] via-transparent to-[#05060a]/55" />

          {/* Corner Gold Architectural Lines */}
          <div className="hidden xl:block absolute left-0 top-10 w-16 h-0.5 bg-gradient-to-r from-amber-400/75 to-transparent rotate-[26deg] origin-left" />
          <div className="hidden xl:block absolute right-0 top-12 w-20 h-0.5 bg-gradient-to-l from-amber-400/75 to-transparent -rotate-[26deg] origin-right" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-10 space-y-9">
          {/* Hero Typography Column */}
          <div className="max-w-2xl space-y-5">
            <div className="flex items-center gap-2.5">
              <Crown className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs font-bold tracking-[0.2em] text-amber-300 uppercase">
                {settings.tagline}
              </span>
              <span className="hidden sm:block h-px w-24 bg-gradient-to-r from-amber-400/60 to-transparent" />
            </div>

            <h1 className="font-display text-3xl sm:text-5xl lg:text-[3.35rem] font-extrabold tracking-tight text-white leading-[1.07] text-balance">
              Nepal&apos;s Premier{' '}
              <span className="italic text-transparent bg-clip-text bg-gradient-to-r from-[#fde68a] via-[#f5b942] to-[#d97706]">
                Gold-Tier
              </span>{' '}
              Gaming Top-Up Arena
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Official <strong className="font-semibold text-white">NPR top-ups</strong> for Free
              Fire Diamonds, PUBG Mobile UC, Mobile Legends Diamonds, and Roblox Robux. Pay in one
              click using your{' '}
              <strong className="font-semibold text-white">SULOK Wallet or verified eSewa QR.</strong>
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('shop')}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl text-sm font-bold text-black bg-gradient-to-r from-[#f7d06b] via-[#eab308] to-[#ca8a04] hover:from-[#fde08d] hover:to-[#eab308] shadow-xl shadow-amber-500/20 transition-all whitespace-nowrap"
              >
                <Zap className="w-4 h-4 fill-black" />
                <span>Explore Top-Up Store</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="inline-flex items-center gap-2.5 px-5 py-3.5 rounded-xl text-sm font-semibold text-amber-100 bg-[#0a0c12]/90 border border-amber-400/55 hover:border-amber-300 hover:bg-amber-500/10 transition-colors whitespace-nowrap"
              >
                <Wallet className="w-4 h-4 text-amber-400" />
                <span>My Wallet &amp; Account</span>
              </button>
            </div>
          </div>

          {/* 4 Game Category Cards Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {categories.slice(0, 4).map((cat) => {
              const catProds = products.filter((p) => p.categorySlug === cat.slug);
              const lowestPrice = catProds.length
                ? Math.min(...catProds.map((p) => p.priceNpr))
                : 0;

              return (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => onSelectCategory(cat.slug)}
                  className="group relative rounded-2xl overflow-hidden border border-amber-500/35 hover:border-amber-400 bg-[#080a10] aspect-[16/10] text-left shadow-xl shadow-black/60 transition-all duration-200 hover:-translate-y-0.5"
                >
                  <img
                    src={cat.bannerUrl}
                    alt={`${cat.name} top-up banner`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/35 to-transparent" />
                  <div className="absolute bottom-0 left-0 right-0 px-4 py-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-medium text-slate-300 truncate">
                        {cat.name} · {catProds.length} Packs
                      </p>
                      <p className="font-mono-tabular text-sm font-bold text-[#fde68a]">
                        From Rs. {lowestPrice.toLocaleString('en-NP')}
                      </p>
                    </div>
                    <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#f7d06b] to-[#d97706] text-black flex items-center justify-center shrink-0 shadow-md shadow-amber-500/25 group-hover:translate-x-0.5 transition-transform">
                      <ArrowRight className="w-4 h-4 stroke-[2.5]" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 4-Column Trust & Benefit Bar */}
          <div className="rounded-2xl border border-amber-500/25 bg-[#090b10]/90 backdrop-blur-md grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-amber-500/15 shadow-2xl shadow-black/60">
            <div className="px-5 py-4 flex items-center gap-3.5">
              <Zap className="w-6 h-6 text-[#f5b942] shrink-0" />
              <div>
                <p className="text-sm font-bold text-white">Fast Top-Up</p>
                <p className="text-xs text-slate-400">Instant UID Delivery</p>
              </div>
            </div>
            <div className="px-5 py-4 flex items-center gap-3.5">
              <ShieldCheck className="w-6 h-6 text-[#f5b942] shrink-0" />
              <div>
                <p className="text-sm font-bold text-white">Secure Payment</p>
                <p className="text-xs text-slate-400">Verified eSewa &amp; Wallet</p>
              </div>
            </div>
            <div className="px-5 py-4 flex items-center gap-3.5">
              <Headphones className="w-6 h-6 text-[#f5b942] shrink-0" />
              <div>
                <p className="text-sm font-bold text-white">24/7 Support</p>
                <p className="text-xs text-slate-400">Always Here</p>
              </div>
            </div>
            <div className="px-5 py-4 flex items-center gap-3.5">
              <Wallet className="w-6 h-6 text-[#f5b942] shrink-0" />
              <div>
                <p className="text-sm font-bold text-white">SULOK Wallet</p>
                <p className="text-xs text-slate-400">1-Click NPR Checkout</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Why Choose SULOK GAMES HUB + Wallet How-It-Works */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-amber-500/15">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5 text-[#f5b942] shrink-0" />
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white">
              Why Choose{' '}
              <span className="text-[#f5b942]">SULOK GAMES HUB</span>?
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('shop')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-amber-200 bg-[#0b0d14] border border-amber-500/45 hover:border-amber-400 hover:bg-amber-500/10 transition-colors self-start sm:self-auto whitespace-nowrap"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-[#090b11] border border-amber-500/20 p-6 space-y-2">
            <p className="font-mono-tabular text-xs font-bold text-amber-400">01 · DEPOSIT NPR</p>
            <h3 className="font-display text-base font-bold text-white">
              Load Wallet via eSewa QR
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Open Account &gt; My Wallet, click Add Balance (minimum Rs. 50), scan the official
              eSewa QR, and upload your payment receipt.
            </p>
          </div>

          <div className="rounded-2xl bg-[#090b11] border border-amber-500/20 p-6 space-y-2">
            <p className="font-mono-tabular text-xs font-bold text-amber-400">02 · VERIFICATION</p>
            <h3 className="font-display text-base font-bold text-white">
              Admin-Checked Security
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Every eSewa transaction reference is manually verified by our team before wallet
              balance or game delivery is approved.
            </p>
          </div>

          <div className="rounded-2xl bg-[#090b11] border border-amber-500/20 p-6 space-y-2">
            <p className="font-mono-tabular text-xs font-bold text-amber-400">03 · INSTANT TOP-UP</p>
            <h3 className="font-display text-base font-bold text-white">
              1-Click Game Checkout
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pick your Free Fire, PUBG, MLBB, or Roblox package, enter your Player UID, and pay
              with SULOK Wallet or eSewa QR.
            </p>
          </div>
        </div>
      </section>

      {/* Public Recent Top-Up Activity */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Recent Top-Up Activity
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Live order feed across SULOK GAMES HUB with customer privacy protected.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className="text-xs sm:text-sm font-semibold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <span>Track an Order</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-2xl border border-amber-500/20 bg-[#090b11] overflow-hidden">
          {recentOrders.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">
              No recent orders yet. Place your first top-up from the Game Shop!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 text-xs text-slate-400 bg-[#05060a]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Order ID</th>
                    <th className="py-3 px-4 font-medium">Game</th>
                    <th className="py-3 px-4 font-medium">Package</th>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {recentOrders.map((ord, i) => (
                    <tr key={`${ord.maskedOrderCode}-${i}`} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 font-mono-tabular text-xs font-semibold text-amber-300">
                        {ord.maskedOrderCode}
                      </td>
                      <td className="py-3 px-4 text-slate-200 font-medium">{ord.gameName}</td>
                      <td className="py-3 px-4 text-slate-300">{ord.packageName}</td>
                      <td className="py-3 px-4 text-xs text-slate-400 font-mono-tabular">
                        {formatDateTime(ord.createdAt)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={ord.status} compact />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
