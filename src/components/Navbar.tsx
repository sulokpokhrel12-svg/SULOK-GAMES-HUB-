import {
  Bell,
  Gamepad2,
  Headphones,
  HelpCircle,
  Home,
  Package,
  Plus,
  Search,
  Shield,
  User,
  Wallet,
} from 'lucide-react';
import type { PageRoute, UserProfile, WebsiteSettings } from '../shared/types.ts';

interface NavbarProps {
  currentPage: PageRoute;
  onNavigate: (page: PageRoute) => void;
  user: UserProfile | null;
  walletBalance?: number | null;
  settings: WebsiteSettings;
  unreadNotifications: number;
}

export function BrandLogoMark({ logoUrl }: { logoUrl?: string }) {
  return (
    <img
      src={logoUrl || '/SULOK-GAMES-HUB-/sulok-mark.svg'}
      alt="SULOK GAMES HUB logo"
      referrerPolicy="no-referrer"
      className="w-10 h-10 rounded-xl object-contain border border-amber-400/35 bg-[#05060a] animate-logo-emblem shrink-0"
    />
  );
}

export function Navbar({
  currentPage,
  onNavigate,
  user,
  walletBalance,
  settings,
  unreadNotifications,
}: NavbarProps) {
  const navLinks: Array<{ id: PageRoute; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'shop', label: 'Top-Up', icon: Gamepad2 },
    { id: 'track', label: 'Track Order', icon: Search },
    { id: 'support', label: 'Support', icon: Headphones },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-amber-500/20 bg-[#05060a]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Title (single line) */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400 rounded-lg"
          >
            <BrandLogoMark logoUrl={settings.logoUrl} />
            <span className="font-display text-base sm:text-lg font-extrabold tracking-tight brand-gradient-text whitespace-nowrap">
              {settings.siteName || 'SULOK GAMES HUB'}
            </span>
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-2 lg:gap-4 text-sm font-medium"
          >
            {navLinks.map((link) => {
              const Icon = link.icon;
              const active = currentPage === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => onNavigate(link.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl whitespace-nowrap shrink-0 transition-all duration-150 ${
                    active
                      ? 'bg-gradient-to-r from-[#f7d06b] to-[#d99b26] text-black font-bold shadow-md shadow-amber-500/20'
                      : 'text-slate-300 hover:text-amber-300 hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-black' : 'text-amber-400/80'}`} />
                  <span>{link.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Wallet Pill + Admin Trigger + Account Action */}
          <div className="flex items-center gap-2 shrink-0">
            {user && typeof walletBalance === 'number' && (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="hidden sm:inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-full bg-[#0b0d14] border border-amber-500/40 hover:border-amber-400 text-xs font-semibold text-amber-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Wallet className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-mono-tabular">
                  Rs. {walletBalance.toLocaleString('en-NP', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="w-5 h-5 rounded-full bg-gradient-to-br from-[#f7d06b] to-[#d99b26] text-black flex items-center justify-center">
                  <Plus className="w-3 h-3 stroke-[2.75]" />
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                currentPage === 'admin'
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-[#0b0d14] border-slate-800 text-slate-300 hover:border-amber-400/60 hover:text-amber-200'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              <span>Admin</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className={`relative inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                  currentPage === 'profile' || currentPage === 'my-orders'
                    ? 'bg-amber-500/15 border-amber-400 text-amber-200'
                    : 'bg-[#0b0d14] border-amber-500/35 hover:border-amber-400 text-white'
                }`}
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.fullName}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <User className="w-4 h-4 text-amber-400" />
                )}
                <span className="max-w-[125px] truncate">{user.fullName.split(' ')[0]} · Account</span>
                {unreadNotifications > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-amber-300">
                    <Bell className="w-3.5 h-3.5" />
                    {unreadNotifications}
                  </span>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="px-4 py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-[#f7d06b] to-[#d99b26] hover:from-[#fde08d] hover:to-[#eab308] shadow-lg shadow-amber-500/20 transition-all whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-15 bg-[#05060a]/95 backdrop-blur-md border-t border-amber-500/20 grid grid-cols-4 items-center"
      >
        {[
          { id: 'home' as PageRoute, label: 'Home', icon: Home },
          { id: 'shop' as PageRoute, label: 'Shop', icon: Gamepad2 },
          { id: 'track' as PageRoute, label: 'Track', icon: Search },
          {
            id: 'profile' as PageRoute,
            label: user ? 'Account' : 'Sign In',
            icon: User,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active =
            currentPage === item.id || (item.id === 'profile' && currentPage === 'my-orders');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

export function Footer({
  settings,
  onNavigate,
}: {
  settings: WebsiteSettings;
  onNavigate: (page: PageRoute) => void;
}) {
  return (
    <footer className="border-t border-amber-500/20 bg-[#040508] pb-20 md:pb-8 pt-12 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="md:col-span-2 space-y-3">
          <div className="flex items-center gap-3">
            <img
              src={settings.logoUrl || '/SULOK-GAMES-HUB-/sulok-logo.svg'}
              alt="SULOK GAMES HUB logo"
              referrerPolicy="no-referrer"
              className="h-20 w-auto rounded-xl border border-amber-400/25 bg-[#04050a] object-contain"
            />
          </div>
          <p className="text-xs font-semibold tracking-wider text-amber-300">{settings.tagline}</p>
          <p className="text-sm text-slate-400 max-w-md leading-relaxed">
            Nepal&apos;s trusted gaming currency center for Free Fire Diamonds, PUBG Mobile UC,
            Mobile Legends Diamonds, and Roblox Robux with SULOK Wallet and verified eSewa payments.
          </p>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-white">Navigation</h3>
          <ul className="space-y-2 text-sm text-slate-400">
            <li>
              <button
                type="button"
                onClick={() => onNavigate('shop')}
                className="hover:text-amber-300 transition-colors inline-flex items-center gap-2"
              >
                <Package className="w-3.5 h-3.5" /> Game Shop
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate('track')}
                className="hover:text-amber-300 transition-colors inline-flex items-center gap-2"
              >
                <Search className="w-3.5 h-3.5" /> Track Order
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate('support')}
                className="hover:text-amber-300 transition-colors inline-flex items-center gap-2"
              >
                <HelpCircle className="w-3.5 h-3.5" /> Support &amp; FAQs
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="hover:text-amber-300 transition-colors inline-flex items-center gap-2"
              >
                <Shield className="w-3.5 h-3.5" /> Admin Portal
              </button>
            </li>
          </ul>
        </div>

        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-white">Contact &amp; Channels</h3>
          <p className="text-sm text-slate-400 break-all">{settings.contactEmail}</p>
          <div className="flex flex-wrap gap-3 pt-1 text-xs font-medium">
            {settings.whatsappUrl && (
              <a
                href={settings.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                WhatsApp
              </a>
            )}
            {settings.facebookUrl && (
              <a
                href={settings.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-400 hover:text-blue-300 transition-colors"
              >
                Facebook
              </a>
            )}
            {settings.tiktokUrl && (
              <a
                href={settings.tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-300 hover:text-amber-200 transition-colors"
              >
                TikTok
              </a>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-10 pt-6 border-t border-amber-500/15 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
        <span>
          &copy; {new Date().getFullYear()} {settings.siteName}. All rights reserved.
        </span>
        <span>eSewa &amp; SULOK Wallet · NPR Currency</span>
      </div>
    </footer>
  );
}
