import { useCallback, useEffect, useState } from 'react';
import { Footer, Navbar } from './components/Navbar.tsx';
import { OrderDrawer } from './components/OrderDrawer.tsx';
import { ToastContainer, type ToastMessage } from './components/Toast.tsx';
import { apiFetch, setAuthToken } from './lib/api.ts';
import { AdminPage } from './pages/AdminPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { OrderTrackingPage } from './pages/OrderTrackingPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { ShopPage } from './pages/ShopPage.tsx';
import { SupportPage } from './pages/SupportPage.tsx';
import type {
  CustomerWallet,
  DiscountSettings,
  GameCategory,
  NotificationItem,
  PageRoute,
  Product,
  PublicRecentOrder,
  UserProfile,
  WebsiteSettings,
} from './shared/types.ts';

const DEFAULT_SETTINGS: WebsiteSettings = {
  siteName: 'SULOK GAMES HUB',
  tagline: 'YOUR GAME. YOUR POWER. YOUR HUB.',
  logoUrl: '',
  heroBannerUrl: '/src/assets/images/hero_gaming_arena_1797393666924.jpg',
  announcement: '',
  esewaQrUrl: '',
  esewaEnabled: true,
  paymentInstructions: '',
  contactEmail: 'sulokpokhrel12@gmail.com',
  whatsappNumber: '+977 9800000000',
  whatsappUrl: '',
  facebookUrl: '',
  tiktokUrl: '',
  supportInfo: 'Verified top-up support is available daily from 8:00 AM to 11:00 PM NPT.',
  maintenanceMode: false,
  maintenanceMessage: 'Scheduled maintenance is underway. Top-ups will resume shortly.',
};

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageRoute>('home');
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>('free-fire');
  const [trackingOrderCode, setTrackingOrderCode] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<GameCategory[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<WebsiteSettings>(DEFAULT_SETTINGS);
  const [discountSettings, setDiscountSettings] = useState<DiscountSettings>({
    enabled: true,
    minAmount: 5,
    maxAmount: 10,
  });
  const [recentOrders, setRecentOrders] = useState<PublicRecentOrder[]>([]);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutCatSlug, setCheckoutCatSlug] = useState<string | undefined>(undefined);
  const [checkoutProductId, setCheckoutProductId] = useState<number | undefined>(undefined);

  const pushToast = useCallback(
    (title: string, message = '', type: 'success' | 'error' | 'info' = 'info') => {
      const id = crypto.randomUUID();
      setToasts((prev) => [...prev, { id, title, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  const loadStorefront = useCallback(async () => {
    try {
      const [sf, rec] = await Promise.all([
        apiFetch<{
          categories: GameCategory[];
          products: Product[];
          settings: WebsiteSettings;
          discountSettings: DiscountSettings;
        }>('/api/storefront'),
        apiFetch<{ orders: PublicRecentOrder[] }>('/api/orders/recent'),
      ]);
      setCategories(sf.categories);
      setProducts(sf.products);
      setSettings(sf.settings);
      setDiscountSettings(sf.discountSettings);
      setRecentOrders(rec.orders);

      if (sf.categories.length > 0) {
        setSelectedCategorySlug((prev) =>
          sf.categories.some((c) => c.slug === prev) ? prev : sf.categories[0].slug
        );
      }
    } catch (err) {
      pushToast(
        'Storefront Error',
        err instanceof Error ? err.message : 'Unable to load store catalog.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const loadNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setWalletBalance(null);
      return;
    }
    try {
      const [notifRes, walletRes] = await Promise.all([
        apiFetch<{ notifications: NotificationItem[] }>('/api/my/notifications'),
        user.id > 0
          ? apiFetch<{ wallet: CustomerWallet }>('/api/wallet').catch(() => null)
          : Promise.resolve(null),
      ]);
      setNotifications(notifRes.notifications);
      setWalletBalance(walletRes ? walletRes.wallet.availableBalance : null);
    } catch {
      // ignore transient notification load failure
    }
  }, [user]);

  useEffect(() => {
    void loadStorefront();
  }, [loadStorefront]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleNavigate = (page: PageRoute) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectCategoryFromHome = (slug: string) => {
    setSelectedCategorySlug(slug);
    handleNavigate('shop');
  };

  const handleOpenOrderDrawer = (catSlug: string, prodId: number) => {
    if (settings.maintenanceMode) {
      pushToast(
        'Maintenance Mode',
        settings.maintenanceMessage || 'Orders are temporarily paused for maintenance.',
        'info'
      );
      return;
    }
    if (!user) {
      pushToast(
        'Sign In Required',
        'Please sign in or create an account before placing a top-up order.',
        'info'
      );
      handleNavigate('profile');
      return;
    }
    const targetProd = products.find((p) => p.id === prodId);
    if (targetProd && targetProd.availability === 'out_of_stock') {
      pushToast('Out of Stock', `${targetProd.name} is currently unavailable.`, 'error');
      return;
    }
    setCheckoutCatSlug(catSlug);
    setCheckoutProductId(prodId);
    setCheckoutOpen(true);
  };

  const handleOrderCreated = (orderCode: string) => {
    setTrackingOrderCode(orderCode);
    void loadStorefront();
    void loadNotifications();
  };

  const handleMarkNotificationsRead = async () => {
    await apiFetch('/api/my/notifications/read', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setWalletBalance(null);
    setNotifications([]);
    setCheckoutOpen(false);
    pushToast('Signed Out', 'You have been logged out securely.', 'info');
    if (currentPage === 'admin') {
      handleNavigate('home');
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen flex flex-col bg-[#05060a] text-slate-100">
      <Navbar
        currentPage={currentPage}
        onNavigate={handleNavigate}
        user={user}
        walletBalance={walletBalance}
        settings={settings}
        unreadNotifications={unreadCount}
      />

      {settings.maintenanceMode && currentPage !== 'admin' && (
        <div className="border-b border-amber-500/35 bg-amber-500/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 text-center text-xs font-medium text-amber-200">
            Maintenance Mode Active: {settings.maintenanceMessage || 'New top-up orders are temporarily paused.'}
          </div>
        </div>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      <main className="flex-1">
        {loading ? (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-24 flex flex-col items-center justify-center gap-4">
            <div className="w-10 h-10 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
            <p className="text-sm text-slate-400">Loading SULOK GAMES HUB...</p>
          </div>
        ) : (
          <>
            {currentPage === 'home' && (
              <HomePage
                settings={settings}
                categories={categories}
                products={products}
                recentOrders={recentOrders}
                onSelectCategory={handleSelectCategoryFromHome}
                onNavigate={handleNavigate}
              />
            )}

            {currentPage === 'shop' && (
              <ShopPage
                categories={categories}
                products={products}
                selectedCategorySlug={selectedCategorySlug}
                user={user}
                settings={settings}
                discountSettings={discountSettings}
                onSelectCategory={setSelectedCategorySlug}
                onOrderProduct={handleOpenOrderDrawer}
                onNavigate={handleNavigate}
              />
            )}

            {currentPage === 'track' && (
              <OrderTrackingPage initialOrderCode={trackingOrderCode} />
            )}

            {(currentPage === 'profile' || currentPage === 'my-orders') && (
              <ProfilePage
                user={user}
                settings={settings}
                notifications={notifications}
                initialTab={currentPage === 'my-orders' ? 'orders' : 'wallet'}
                onMarkNotificationsRead={handleMarkNotificationsRead}
                onTrackOrder={(code) => {
                  setTrackingOrderCode(code);
                  handleNavigate('track');
                }}
                onAuthSuccess={(loggedUser, token) => {
                  setAuthToken(token);
                  setUser(loggedUser);
                }}
                onLogout={handleLogout}
                onNavigate={handleNavigate}
                onNotify={pushToast}
              />
            )}

            {currentPage === 'support' && <SupportPage settings={settings} />}

            {currentPage === 'admin' && (
              <AdminPage
                user={user}
                settings={settings}
                discountSettings={discountSettings}
                onAdminAuthSuccess={(adminUser, token) => {
                  setAuthToken(token);
                  setUser(adminUser);
                }}
                onLogout={handleLogout}
                onStorefrontRefresh={loadStorefront}
                onNotify={pushToast}
              />
            )}
          </>
        )}
      </main>

      <Footer settings={settings} onNavigate={handleNavigate} />

      <OrderDrawer
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        categories={categories}
        products={products}
        initialCategorySlug={checkoutCatSlug}
        initialProductId={checkoutProductId}
        user={user}
        settings={settings}
        discountSettings={discountSettings}
        onOrderCreated={handleOrderCreated}
        onNavigateToSignIn={() => {
          setCheckoutOpen(false);
          handleNavigate('profile');
        }}
        onNavigateToWallet={() => {
          setCheckoutOpen(false);
          handleNavigate('profile');
        }}
        onNotify={pushToast}
      />
    </div>
  );
}
