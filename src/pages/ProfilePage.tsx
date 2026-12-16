import { Bell, CheckCheck, LogOut, Shield, ShoppingBag, UserCheck, Wallet } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { CustomerWalletSection } from '../components/CustomerWalletSection.tsx';
import { apiFetch, formatDateTime, setAuthToken } from '../lib/api.ts';
import {
  OCCUPATION_OPTIONS,
  type NotificationItem,
  type PageRoute,
  type UserProfile,
  type WebsiteSettings,
} from '../shared/types.ts';
import { MyOrdersPage } from './MyOrdersPage.tsx';

interface ProfilePageProps {
  user: UserProfile | null;
  settings: WebsiteSettings;
  notifications: NotificationItem[];
  initialTab?: 'wallet' | 'orders' | 'notifications';
  onMarkNotificationsRead: () => Promise<void>;
  onTrackOrder: (orderCode: string) => void;
  onAuthSuccess: (user: UserProfile, token: string) => void;
  onLogout: () => void;
  onNavigate: (page: PageRoute) => void;
  onNotify: (title: string, message: string, type: 'success' | 'error' | 'info') => void;
}

export function ProfilePage({
  user,
  settings,
  notifications,
  initialTab = 'wallet',
  onMarkNotificationsRead,
  onTrackOrder,
  onAuthSuccess,
  onLogout,
  onNavigate,
  onNotify,
}: ProfilePageProps) {
  const [accountTab, setAccountTab] = useState<'wallet' | 'orders' | 'notifications'>(initialTab);

  useEffect(() => {
    setAccountTab(initialTab);
  }, [initialTab]);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('');
  const [country, setCountry] = useState('Nepal');
  const [occupation, setOccupation] = useState<string>('Gamer');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAuthToken(res.token);
      onAuthSuccess(res.user, res.token);
      onNotify('Welcome Back', `Signed in as ${res.user.fullName}`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          password,
          age: Number(age),
          country,
          occupation,
        }),
      });
      setAuthToken(res.token);
      onAuthSuccess(res.user, res.token);
      onNotify('Account Created', 'Welcome to SULOK GAMES HUB!', 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  if (user) {
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Read-only Account Header Card (No Profile Edit / Profile Changes form) */}
        <div className="rounded-3xl border border-amber-500/25 bg-[#090b11] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.fullName}
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-2xl object-cover border border-amber-400/40"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-yellow-600 flex items-center justify-center">
                <UserCheck className="w-7 h-7 text-black" />
              </div>
            )}
            <div className="space-y-1">
              <h1 className="font-display text-2xl font-bold text-white">{user.fullName}</h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400">
                <span>{user.email}</span>
                <span aria-hidden="true">·</span>
                <span>{user.country || 'Nepal'}</span>
                <span aria-hidden="true">·</span>
                <span>{user.occupation || 'Gamer'}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-amber-200 bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25"
              >
                <Shield className="w-4 h-4" />
                <span>Admin Dashboard</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-slate-200 bg-[#06080d] border border-slate-700 hover:border-rose-500/60"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out</span>
            </button>
          </div>
        </div>

        {/* Account Section Tabs: Wallet | My Orders | Notifications */}
        <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-[#090b11] border border-amber-500/20 w-fit max-w-full">
          <button
            type="button"
            onClick={() => setAccountTab('wallet')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
              accountTab === 'wallet'
                ? 'bg-gradient-to-r from-amber-300 to-yellow-500 text-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Wallet className="w-4 h-4" />
            <span>My Wallet</span>
          </button>
          <button
            type="button"
            onClick={() => setAccountTab('orders')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
              accountTab === 'orders'
                ? 'bg-gradient-to-r from-amber-300 to-yellow-500 text-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>My Orders</span>
          </button>
          <button
            type="button"
            onClick={() => setAccountTab('notifications')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all whitespace-nowrap ${
              accountTab === 'notifications'
                ? 'bg-gradient-to-r from-amber-300 to-yellow-500 text-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Bell className="w-4 h-4" />
            <span>Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
          </button>
        </div>

        {accountTab === 'wallet' && (
          user.id > 0 ? (
            <CustomerWalletSection settings={settings} onNotify={onNotify} />
          ) : (
            <div className="rounded-2xl border border-amber-500/25 bg-[#090b11] p-6 text-sm text-slate-300">
              Sign in with your customer email account to access personal wallet balances.
            </div>
          )
        )}

        {accountTab === 'orders' && (
          <MyOrdersPage
            user={user}
            notifications={notifications}
            onMarkNotificationsRead={onMarkNotificationsRead}
            onTrackOrder={onTrackOrder}
            onNavigate={onNavigate}
            embedded
          />
        )}

        {accountTab === 'notifications' && (
          <section className="rounded-2xl border border-amber-500/20 bg-[#090b11] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Bell className="w-5 h-5 text-amber-400" />
                <h2 className="font-display text-lg font-bold text-white">Account Notifications</h2>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => void onMarkNotificationsRead()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 hover:text-amber-200"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>Mark all read</span>
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className="text-sm text-slate-400">No notifications yet.</p>
            ) : (
              <div className="divide-y divide-slate-800/80 max-h-96 overflow-y-auto">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      n.isRead ? 'opacity-65' : ''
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
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto px-4 sm:px-6 py-10">
      <div className="rounded-3xl border border-slate-800 bg-[#0d1326] p-6 sm:p-8 space-y-6">
        <div className="flex rounded-xl bg-[#060913] p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
              mode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-colors ${
              mode === 'register' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-white">
            {mode === 'login' ? 'Sign In to SULOK GAMES HUB' : 'Register Your Gaming Account'}
          </h1>
          <p className="text-xs text-slate-400">
            Track orders, view payment proofs, and receive instant top-up notifications.
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl bg-[#060913] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl bg-[#060913] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 transition-all"
            >
              {loading ? 'Signing In...' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="w-full rounded-xl bg-[#060913] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Email Address *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl bg-[#060913] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Password (8+ chars) *</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full rounded-xl bg-[#060913] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Age *</label>
                <input
                  type="number"
                  required
                  min={10}
                  max={120}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  placeholder="18"
                  className="w-full rounded-xl bg-[#060913] border border-slate-700 px-3.5 py-2.5 text-sm font-mono-tabular text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Country *</label>
                <input
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-xl bg-[#060913] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Account Type / Occupation *
              </label>
              <select
                value={occupation}
                onChange={(e) => setOccupation(e.target.value)}
                className="w-full rounded-xl bg-[#060913] border border-slate-700 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              >
                {OCCUPATION_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 transition-all"
            >
              {loading ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
