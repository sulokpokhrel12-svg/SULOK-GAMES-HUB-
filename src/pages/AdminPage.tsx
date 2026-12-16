import {
  Activity,
  Bell,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { GameBreakdownChart, RevenueGrowthChart } from '../components/admin/AdminCharts.tsx';
import { AdminOrderModal } from '../components/admin/AdminOrderModal.tsx';
import { AdminSidebar, type SuperAdminTab } from '../components/admin/AdminSidebar.tsx';
import { AdminWalletPanel } from '../components/admin/AdminWalletPanel.tsx';
import { ConfirmDialog } from '../components/admin/ConfirmDialog.tsx';
import { StatusBadge } from '../components/StatusBadge.tsx';
import {
  apiFetch,
  fetchProtectedImageUrl,
  formatDateTime,
  formatNpr,
  getAuthToken,
  setAuthToken,
} from '../lib/api.ts';
import type {
  AdminAccountSummary,
  AdminActivityLog,
  AdminLoginLog,
  AdminNotificationItem,
  AdminOverview,
  AdminRole,
  AnalyticsSummary,
  CustomerSummary,
  DiscountLog,
  DiscountSettings,
  EmailLog,
  GameCategory,
  OrderRecord,
  OrderStatus,
  Product,
  ProductAvailability,
  UserProfile,
  WebsiteSettings,
} from '../shared/types.ts';

interface AdminPageProps {
  user: UserProfile | null;
  settings: WebsiteSettings;
  discountSettings: DiscountSettings;
  onAdminAuthSuccess: (user: UserProfile, token: string) => void;
  onLogout: () => void;
  onStorefrontRefresh: () => Promise<void>;
  onNotify: (title: string, message: string, type: 'success' | 'error' | 'info') => void;
}

interface LiveFeedData {
  latestOrders: OrderRecord[];
  recentPayments: OrderRecord[];
  verifiedOrders: OrderRecord[];
  completedOrders: OrderRecord[];
  rejectedOrders: OrderRecord[];
  newCustomers: UserProfile[];
  timestamp: string;
}

export function AdminPage({
  user,
  settings,
  discountSettings,
  onAdminAuthSuccess,
  onLogout,
  onStorefrontRefresh,
  onNotify,
}: AdminPageProps) {
  const [adminEmailInput, setAdminEmailInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [tab, setTab] = useState<SuperAdminTab>('dashboard');
  const [loadingData, setLoadingData] = useState(false);

  // Core data stores
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [discountLogs, setDiscountLogs] = useState<DiscountLog[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLog[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerSummary[]>([]);
  const [adminCategories, setAdminCategories] = useState<GameCategory[]>([]);
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [adminNotifs, setAdminNotifs] = useState<AdminNotificationItem[]>([]);
  const [liveFeed, setLiveFeed] = useState<LiveFeedData | null>(null);
  const [liveAutoRefresh, setLiveAutoRefresh] = useState(true);
  const [securityData, setSecurityData] = useState<{
    currentAdminEmail: string;
    currentAdminRole: AdminRole;
    sessionExpiresAt: string;
    envPasscodeOverride: boolean;
    admins: AdminAccountSummary[];
    loginLogs: AdminLoginLog[];
    activityLogs: AdminActivityLog[];
  } | null>(null);

  // Orders & Payment Verification Filters
  const [orderSearch, setOrderSearch] = useState('');
  const [filterGame, setFilterGame] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [archiveView, setArchiveView] = useState<'0' | '1' | 'all'>('0');
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [updatingOrder, setUpdatingOrder] = useState(false);

  // Customers modal & filter
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerStatusFilter, setCustomerStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [inspectedCustomer, setInspectedCustomer] = useState<CustomerSummary | null>(null);
  const [customerOrders, setCustomerOrders] = useState<OrderRecord[]>([]);
  const [loadingCustomerOrders, setLoadingCustomerOrders] = useState(false);

  // Analytics & Reports filters
  const [analyticsFrom, setAnalyticsFrom] = useState('');
  const [analyticsTo, setAnalyticsTo] = useState('');
  const [reportType, setReportType] = useState('daily_sales');
  const [reportPreview, setReportPreview] = useState<{
    headers: string[];
    rows: Array<Array<string | number>>;
  } | null>(null);

  // Products & Categories
  const [newProdCat, setNewProdCat] = useState('free-fire');
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdBadge, setNewProdBadge] = useState('');
  const [newProdDesc, setNewProdDesc] = useState('');
  const [newProdAvail, setNewProdAvail] = useState<ProductAvailability>('in_stock');
  const [newProdImageUrl, setNewProdImageUrl] = useState('');
  const [newProdEligible, setNewProdEligible] = useState(true);
  const [editingProdMap, setEditingProdMap] = useState<
    Record<
      number,
      {
        name: string;
        description: string;
        priceNpr: string;
        availability: ProductAvailability;
        badge: string;
        imageUrl: string;
      }
    >
  >({});

  const [newCatName, setNewCatName] = useState('');
  const [newCatCurrency, setNewCatCurrency] = useState('');
  const [newCatTagline, setNewCatTagline] = useState('');
  const [newCatUidLabel, setNewCatUidLabel] = useState('Player UID');
  const [newCatRequiresServer, setNewCatRequiresServer] = useState(false);

  // Discounts
  const [discEnabled, setDiscEnabled] = useState(discountSettings.enabled);
  const [discMin, setDiscMin] = useState(String(discountSettings.minAmount));
  const [discMax, setDiscMax] = useState(String(discountSettings.maxAmount));

  // Website & eSewa Settings
  const [siteForm, setSiteForm] = useState<WebsiteSettings>(settings);
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);

  // Security forms
  const [currPassInput, setCurrPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<AdminRole>('staff_admin');
  const [staffPasscode, setStaffPasscode] = useState('');

  // Email filter
  const [emailStatusFilter, setEmailStatusFilter] = useState<'all' | 'sent' | 'failed' | 'logged_unconfigured'>('all');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  // Confirmation modal
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    danger: boolean;
    action: (() => Promise<void>) | null;
  }>({
    open: false,
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    danger: false,
    action: null,
  });
  const [confirmBusy, setConfirmBusy] = useState(false);

  const currentAdminRole: AdminRole =
    securityData?.currentAdminRole || user?.adminRole || 'super_admin';

  useEffect(() => {
    setDiscEnabled(discountSettings.enabled);
    setDiscMin(String(discountSettings.minAmount));
    setDiscMax(String(discountSettings.maxAmount));
  }, [discountSettings]);

  useEffect(() => {
    setSiteForm(settings);
  }, [settings]);

  const loadAnalytics = useCallback(async (from = analyticsFrom, to = analyticsTo) => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const res = await apiFetch<{ analytics: AnalyticsSummary }>(
      `/api/admin/analytics?${params.toString()}`
    );
    setAnalytics(res.analytics);
  }, [analyticsFrom, analyticsTo]);

  const loadLiveFeed = useCallback(async () => {
    if (user?.role !== 'admin') return;
    try {
      const res = await apiFetch<LiveFeedData>('/api/admin/live');
      setLiveFeed(res);
    } catch {
      // ignore transient polling errors
    }
  }, [user]);

  const loadAdminWorkspace = useCallback(async () => {
    if (user?.role !== 'admin') return;
    setLoadingData(true);
    try {
      const [ovRes, ordRes, custRes, prodRes, notifRes, secRes, anRes, liveRes] =
        await Promise.all([
          apiFetch<{
            overview: AdminOverview;
            discountLogs: DiscountLog[];
            emailLogs: EmailLog[];
          }>('/api/admin/overview'),
          apiFetch<{ orders: OrderRecord[] }>(`/api/admin/orders?archived=${archiveView}`),
          apiFetch<{ customers: CustomerSummary[] }>('/api/admin/customers'),
          apiFetch<{ categories: GameCategory[]; products: Product[] }>('/api/admin/products'),
          apiFetch<{ notifications: AdminNotificationItem[] }>('/api/admin/notifications'),
          apiFetch<{
            currentAdminEmail: string;
            currentAdminRole: AdminRole;
            sessionExpiresAt: string;
            envPasscodeOverride: boolean;
            admins: AdminAccountSummary[];
            loginLogs: AdminLoginLog[];
            activityLogs: AdminActivityLog[];
          }>('/api/admin/security'),
          apiFetch<{ analytics: AnalyticsSummary }>(
            `/api/admin/analytics?from=${encodeURIComponent(analyticsFrom)}&to=${encodeURIComponent(analyticsTo)}`
          ),
          apiFetch<LiveFeedData>('/api/admin/live'),
        ]);

      setOverview(ovRes.overview);
      setDiscountLogs(ovRes.discountLogs);
      setEmailLogs(ovRes.emailLogs);
      setOrders(ordRes.orders);
      setCustomers(custRes.customers);
      setAdminCategories(prodRes.categories);
      setAdminProducts(prodRes.products);
      setAdminNotifs(notifRes.notifications);
      setSecurityData(secRes);
      setAnalytics(anRes.analytics);
      setLiveFeed(liveRes);

      const editMap: typeof editingProdMap = {};
      prodRes.products.forEach((p) => {
        editMap[p.id] = {
          name: p.name,
          description: p.description || '',
          priceNpr: String(p.priceNpr),
          availability: p.availability || 'in_stock',
          badge: p.badge || '',
          imageUrl: p.imageUrl || '',
        };
      });
      setEditingProdMap(editMap);
      if (prodRes.categories.length > 0 && !prodRes.categories.some((c) => c.slug === newProdCat)) {
        setNewProdCat(prodRes.categories[0].slug);
      }
    } catch (err) {
      onNotify(
        'Admin Load Failed',
        err instanceof Error ? err.message : 'Unable to load admin workspace.',
        'error'
      );
    } finally {
      setLoadingData(false);
    }
  }, [user, archiveView, analyticsFrom, analyticsTo, newProdCat, onNotify]);

  useEffect(() => {
    if (user?.role === 'admin') {
      void loadAdminWorkspace();
    }
  }, [user, loadAdminWorkspace]);

  // Auto-refresh Live Activity every 10 seconds without page reload
  useEffect(() => {
    if (user?.role !== 'admin' || !liveAutoRefresh || (tab !== 'live' && tab !== 'dashboard')) {
      return;
    }
    const timer = setInterval(() => {
      void loadLiveFeed();
    }, 10000);
    return () => clearInterval(timer);
  }, [user, liveAutoRefresh, tab, loadLiveFeed]);

  useEffect(() => {
    return () => {
      if (proofUrl) URL.revokeObjectURL(proofUrl);
    };
  }, [proofUrl]);

  const askConfirm = (
    title: string,
    message: string,
    confirmLabel: string,
    danger: boolean,
    action: () => Promise<void>
  ) => {
    setConfirmState({ open: true, title, message, confirmLabel, danger, action });
  };

  const executeConfirmed = async () => {
    if (!confirmState.action) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState((prev) => ({ ...prev, open: false, action: null }));
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleVerifyAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!adminEmailInput.trim() || !passcodeInput) {
      setAuthError('Please enter both your admin username and passcode.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/admin/verify-passcode', {
        method: 'POST',
        body: JSON.stringify({
          username: adminEmailInput.trim(),
          passcode: passcodeInput,
        }),
      });
      setAuthToken(res.token);
      onAdminAuthSuccess(res.user, res.token);
      onNotify('Admin Authenticated', 'Signed in to Super Admin Dashboard.', 'success');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid admin username or passcode.');
    } finally {
      setAuthLoading(false);
    }
  };

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return orders.filter((o) => {
      if (filterGame !== 'all' && o.categorySlug !== filterGame) return false;
      if (filterStatus !== 'all' && o.status !== filterStatus) return false;
      const dateStr = o.createdAt.slice(0, 10);
      if (filterDateFrom && dateStr < filterDateFrom) return false;
      if (filterDateTo && dateStr > filterDateTo) return false;
      if (!q) return true;
      return (
        o.orderCode.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q) ||
        o.playerUid.toLowerCase().includes(q) ||
        o.transactionRef.toLowerCase().includes(q)
      );
    });
  }, [orders, orderSearch, filterGame, filterStatus, filterDateFrom, filterDateTo]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (customerStatusFilter !== 'all' && c.status !== customerStatusFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.occupation.toLowerCase().includes(q)
      );
    });
  }, [customers, customerSearch, customerStatusFilter]);

  const openOrderInspector = async (ord: OrderRecord) => {
    setSelectedOrder(ord);
    if (proofUrl) {
      URL.revokeObjectURL(proofUrl);
      setProofUrl(null);
    }
    if (ord.screenshotUrl) {
      try {
        const blobUrl = await fetchProtectedImageUrl(ord.screenshotUrl);
        setProofUrl(blobUrl);
      } catch {
        setProofUrl(null);
      }
    }
  };

  const handleUpdateOrderStatus = async (
    status: OrderStatus,
    notes: string,
    rejectionReason: string
  ) => {
    if (!selectedOrder) return;
    setUpdatingOrder(true);
    try {
      const res = await apiFetch<{ order: OrderRecord }>(
        `/api/admin/orders/${selectedOrder.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status, adminNotes: notes, rejectionReason }),
        }
      );
      setSelectedOrder(res.order);
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
      onNotify('Order Updated', `${res.order.orderCode} marked as ${status}.`, 'success');
      void loadAdminWorkspace();
    } catch (err) {
      onNotify('Update Failed', err instanceof Error ? err.message : 'Unable to update order.', 'error');
    } finally {
      setUpdatingOrder(false);
    }
  };

  const handleSaveOrderNotes = async (notes: string) => {
    if (!selectedOrder) return;
    setUpdatingOrder(true);
    try {
      await apiFetch(`/api/admin/orders/${selectedOrder.id}/notes`, {
        method: 'PATCH',
        body: JSON.stringify({ adminNotes: notes }),
      });
      onNotify('Note Saved', 'Private admin note updated.', 'success');
      void loadAdminWorkspace();
    } catch (err) {
      onNotify('Error', err instanceof Error ? err.message : 'Failed to save note.', 'error');
    } finally {
      setUpdatingOrder(false);
    }
  };

  const handleToggleArchiveOrder = async (archived: boolean) => {
    if (!selectedOrder) return;
    setUpdatingOrder(true);
    try {
      await apiFetch(`/api/admin/orders/${selectedOrder.id}/archive`, {
        method: 'PATCH',
        body: JSON.stringify({ archived }),
      });
      setSelectedOrder(null);
      onNotify(archived ? 'Order Archived' : 'Order Restored', 'Order list updated.', 'info');
      void loadAdminWorkspace();
    } catch (err) {
      onNotify('Error', err instanceof Error ? err.message : 'Archive action failed.', 'error');
    } finally {
      setUpdatingOrder(false);
    }
  };

  const handleRequestDeleteOrder = (ord: OrderRecord) => {
    askConfirm(
      `Delete Order ${ord.orderCode}?`,
      'This will permanently remove the order record and payment screenshot from the server. This cannot be undone.',
      'Delete Permanently',
      true,
      async () => {
        await apiFetch(`/api/admin/orders/${ord.id}`, { method: 'DELETE' });
        setSelectedOrder(null);
        onNotify('Order Deleted', `${ord.orderCode} permanently removed.`, 'info');
        await loadAdminWorkspace();
      }
    );
  };

  const handleRefundOrderToWallet = async (ord: OrderRecord, reason: string) => {
    askConfirm(
      `Refund ${formatNpr(ord.payableAmount)} to Wallet?`,
      `Order ${ord.orderCode} will be marked Rejected and ${formatNpr(ord.payableAmount)} will be credited once to ${ord.customerName}'s SULOK Wallet.`,
      'Confirm Wallet Refund',
      false,
      async () => {
        setUpdatingOrder(true);
        try {
          const res = await apiFetch<{ refundCode: string; newBalance: number }>(
            `/api/admin/orders/${ord.id}/refund`,
            {
              method: 'POST',
              body: JSON.stringify({ reason }),
            }
          );
          const updated: OrderRecord = {
            ...ord,
            status: 'Rejected',
            refunded: true,
            adminNotes: reason,
          };
          setSelectedOrder(updated);
          setOrders((prev) => prev.map((o) => (o.id === ord.id ? updated : o)));
          onNotify(
            'Refunded to Wallet',
            `${formatNpr(ord.payableAmount)} returned (${res.refundCode}).`,
            'success'
          );
          await loadAdminWorkspace();
        } finally {
          setUpdatingOrder(false);
        }
      }
    );
  };

  const openCustomerProfile = async (cust: CustomerSummary) => {
    setInspectedCustomer(cust);
    setLoadingCustomerOrders(true);
    try {
      const res = await apiFetch<{ orders: OrderRecord[] }>(`/api/admin/customers/${cust.id}/orders`);
      setCustomerOrders(res.orders);
    } catch {
      setCustomerOrders([]);
    } finally {
      setLoadingCustomerOrders(false);
    }
  };

  const handleToggleCustomerStatus = (cust: CustomerSummary) => {
    const nextStatus = cust.status === 'suspended' ? 'active' : 'suspended';
    askConfirm(
      nextStatus === 'suspended' ? `Suspend ${cust.fullName}?` : `Reactivate ${cust.fullName}?`,
      nextStatus === 'suspended'
        ? 'Suspended customers cannot sign in or submit new top-up orders.'
        : 'Reactivating allows this customer to sign in and place orders again.',
      nextStatus === 'suspended' ? 'Suspend Account' : 'Reactivate Account',
      nextStatus === 'suspended',
      async () => {
        await apiFetch(`/api/admin/customers/${cust.id}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        });
        onNotify('Customer Updated', `${cust.email} is now ${nextStatus}.`, 'success');
        if (inspectedCustomer?.id === cust.id) {
          setInspectedCustomer({ ...cust, status: nextStatus });
        }
        await loadAdminWorkspace();
      }
    );
  };

  const downloadReport = async (type: string, format: 'csv' | 'excel') => {
    try {
      const params = new URLSearchParams({ type, format });
      if (analyticsFrom) params.set('from', analyticsFrom);
      if (analyticsTo) params.set('to', analyticsTo);
      const token = getAuthToken();
      const res = await fetch(`/api/admin/reports?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Report download failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sulok_${type}_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('Report Exported', `${type.replace('_', ' ')} downloaded cleanly.`, 'success');
    } catch (err) {
      onNotify('Export Failed', err instanceof Error ? err.message : 'Unable to export.', 'error');
    }
  };

  const loadReportPreview = async (type = reportType) => {
    try {
      const params = new URLSearchParams({ type, format: 'json' });
      if (analyticsFrom) params.set('from', analyticsFrom);
      if (analyticsTo) params.set('to', analyticsTo);
      const res = await apiFetch<{ headers: string[]; rows: Array<Array<string | number>> }>(
        `/api/admin/reports?${params.toString()}`
      );
      setReportPreview(res);
    } catch (err) {
      onNotify('Report Error', err instanceof Error ? err.message : 'Unable to preview report.', 'error');
    }
  };

  const handleSaveProductFull = async (prod: Product) => {
    const draft = editingProdMap[prod.id];
    if (!draft) return;
    const price = Number(draft.priceNpr);
    if (!draft.name.trim() || !Number.isInteger(price) || price <= 0) {
      onNotify('Invalid Package', 'Name and positive NPR price are required.', 'error');
      return;
    }
    try {
      await apiFetch(`/api/admin/products/${prod.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: draft.name.trim(),
          amountLabel: draft.name.trim(),
          description: draft.description.trim(),
          priceNpr: price,
          availability: draft.availability,
          badge: draft.badge.trim() || null,
          imageUrl: draft.imageUrl.trim(),
        }),
      });
      onNotify('Package Saved', `${draft.name} updated across live storefront.`, 'success');
      await Promise.all([loadAdminWorkspace(), onStorefrontRefresh()]);
    } catch (err) {
      onNotify('Error', err instanceof Error ? err.message : 'Failed to update product.', 'error');
    }
  };

  const handleUploadProductImage = async (e: ChangeEvent<HTMLInputElement>, prodId: number | 'new') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAsset(`prod_${prodId}`);
    try {
      const fd = new FormData();
      fd.append('purpose', 'product');
      fd.append('image', file);
      const res = await apiFetch<{ url: string }>('/api/admin/upload-asset', {
        method: 'POST',
        body: fd,
      });
      if (prodId === 'new') {
        setNewProdImageUrl(res.url);
      } else {
        setEditingProdMap((prev) => ({
          ...prev,
          [prodId]: { ...prev[prodId], imageUrl: res.url },
        }));
      }
      onNotify('Product Image Uploaded', 'Click Save on the package to publish.', 'success');
    } catch (err) {
      onNotify('Upload Failed', err instanceof Error ? err.message : 'Image upload error.', 'error');
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleToggleProductField = async (prod: Product, field: 'active' | 'discountEligible') => {
    try {
      await apiFetch(`/api/admin/products/${prod.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ [field]: !prod[field] }),
      });
      await Promise.all([loadAdminWorkspace(), onStorefrontRefresh()]);
    } catch (err) {
      onNotify('Error', err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleDeleteProduct = (prod: Product) => {
    askConfirm(
      `Delete Package "${prod.name}"?`,
      'This removes the package from the live shop immediately.',
      'Delete Package',
      true,
      async () => {
        await apiFetch(`/api/admin/products/${prod.id}`, { method: 'DELETE' });
        onNotify('Product Deleted', `${prod.name} removed.`, 'info');
        await Promise.all([loadAdminWorkspace(), onStorefrontRefresh()]);
      }
    );
  };

  const handleAddProduct = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          categorySlug: newProdCat,
          name: newProdName,
          amountLabel: newProdName,
          description: newProdDesc,
          imageUrl: newProdImageUrl,
          availability: newProdAvail,
          priceNpr: Number(newProdPrice),
          badge: newProdBadge || null,
          discountEligible: newProdEligible,
        }),
      });
      setNewProdName('');
      setNewProdPrice('');
      setNewProdBadge('');
      setNewProdDesc('');
      setNewProdImageUrl('');
      onNotify('Package Added', 'New package is live in Customer Shop.', 'success');
      await Promise.all([loadAdminWorkspace(), onStorefrontRefresh()]);
    } catch (err) {
      onNotify('Error', err instanceof Error ? err.message : 'Failed to add package.', 'error');
    }
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: newCatName,
          currencyName: newCatCurrency,
          tagline: newCatTagline,
          uidLabel: newCatUidLabel,
          requiresServer: newCatRequiresServer,
        }),
      });
      setNewCatName('');
      setNewCatCurrency('');
      setNewCatTagline('');
      onNotify('Category Added', 'New game category is live.', 'success');
      await Promise.all([loadAdminWorkspace(), onStorefrontRefresh()]);
    } catch (err) {
      onNotify('Error', err instanceof Error ? err.message : 'Failed to add category.', 'error');
    }
  };

  const handleSaveDiscountSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/discounts', {
        method: 'PATCH',
        body: JSON.stringify({
          enabled: discEnabled,
          minAmount: Number(discMin),
          maxAmount: Number(discMax),
        }),
      });
      onNotify('Discounts Saved', 'Surprise discount rules updated.', 'success');
      await onStorefrontRefresh();
    } catch (err) {
      onNotify('Error', err instanceof Error ? err.message : 'Failed to update discounts.', 'error');
    }
  };

  const handleAssetUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    field: 'esewaQrUrl' | 'logoUrl' | 'heroBannerUrl'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAsset(field);
    try {
      const fd = new FormData();
      fd.append('purpose', field);
      fd.append('image', file);
      const res = await apiFetch<{ url: string }>('/api/admin/upload-asset', {
        method: 'POST',
        body: fd,
      });
      const updated = { ...siteForm, [field]: res.url };
      setSiteForm(updated);
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ [field]: res.url }),
      });
      onNotify('Asset Uploaded', 'Image updated and saved to live storefront.', 'success');
      await onStorefrontRefresh();
    } catch (err) {
      onNotify('Upload Failed', err instanceof Error ? err.message : 'Image upload error.', 'error');
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    const saveAction = async () => {
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify(siteForm),
      });
      onNotify('Settings Saved', 'Website, eSewa & maintenance settings updated.', 'success');
      await onStorefrontRefresh();
    };

    if (siteForm.maintenanceMode && !settings.maintenanceMode) {
      askConfirm(
        'Enable Maintenance Mode?',
        'Customers will see the maintenance notice and will not be able to place orders while Maintenance Mode is active.',
        'Enable Maintenance Mode',
        false,
        saveAction
      );
    } else {
      try {
        await saveAction();
      } catch (err) {
        onNotify('Error', err instanceof Error ? err.message : 'Failed to save settings.', 'error');
      }
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const res = await apiFetch<{ status: string; errorMessage: string | null }>(
        '/api/admin/test-email',
        { method: 'POST' }
      );
      if (res.status === 'sent') {
        onNotify('Test Email Sent', 'Notification delivered to sulokpokhrel12@gmail.com.', 'success');
      } else {
        onNotify(
          'SMTP Not Active',
          res.errorMessage || 'Check GMAIL_USER & GMAIL_APP_PASSWORD in Secrets.',
          'info'
        );
      }
      await loadAdminWorkspace();
    } catch (err) {
      onNotify('Test Failed', err instanceof Error ? err.message : 'Email test failed.', 'error');
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleMarkAdminNotifsRead = async (id?: number) => {
    await apiFetch('/api/admin/notifications/read', {
      method: 'POST',
      body: JSON.stringify(id ? { id } : {}),
    });
    setAdminNotifs((prev) =>
      prev.map((n) => (id === undefined || n.id === id ? { ...n, isRead: true } : n))
    );
    await loadAdminWorkspace();
  };

  const handleChangeAdminPassword = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/security/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPasscode: currPassInput,
          newPasscode: newPassInput,
        }),
      });
      setCurrPassInput('');
      setNewPassInput('');
      onNotify('Passcode Updated', 'Your administrator passcode has been changed.', 'success');
      await loadAdminWorkspace();
    } catch (err) {
      onNotify('Update Failed', err instanceof Error ? err.message : 'Failed to change passcode.', 'error');
    }
  };

  const handleAddStaffAdmin = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/security/staff', {
        method: 'POST',
        body: JSON.stringify({
          email: staffEmail,
          name: staffName,
          role: staffRole,
          passcode: staffPasscode,
        }),
      });
      setStaffEmail('');
      setStaffName('');
      setStaffPasscode('');
      onNotify('Admin Added', 'Administrator account saved cleanly.', 'success');
      await loadAdminWorkspace();
    } catch (err) {
      onNotify('Error', err instanceof Error ? err.message : 'Failed to add admin.', 'error');
    }
  };

  // --- PROTECTED ADMIN GATE ---
  if (user?.role !== 'admin') {
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="rounded-3xl border border-amber-500/35 bg-[#0a0c13] p-7 space-y-5 shadow-2xl shadow-black/70">
          <div className="flex items-center gap-3">
            <img
              src="/sulok-mark.svg"
              alt="SULOK Admin"
              className="w-12 h-12 rounded-2xl border border-amber-400/40 bg-black p-1"
            />
            <div>
              <h1 className="font-display text-2xl font-bold text-white">Super Admin Portal</h1>
              <p className="text-xs text-amber-300">SULOK GAMES HUB Command Center</p>
            </div>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Enter your administrator username and passcode to access the Super Admin Dashboard.
          </p>

          {authError && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
              {authError}
            </div>
          )}

          <form onSubmit={handleVerifyAdmin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">
                Admin Username / Email
              </label>
              <input
                type="email"
                required
                autoComplete="username"
                value={adminEmailInput}
                onChange={(e) => setAdminEmailInput(e.target.value)}
                placeholder="Enter admin username or email"
                className="w-full rounded-xl bg-[#05060a] border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Admin Passcode</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter admin passcode"
                className="w-full rounded-xl bg-[#05060a] border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 rounded-xl text-sm font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 disabled:opacity-60"
            >
              {authLoading ? 'Verifying...' : 'Unlock Super Admin Console'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const pendingPaymentsList = orders.filter((o) => o.status === 'Pending' && !o.archived);
  const filteredEmailLogs =
    emailStatusFilter === 'all'
      ? emailLogs
      : emailLogs.filter((l) => l.status === emailStatusFilter);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <AdminSidebar
          activeTab={tab}
          onSelectTab={setTab}
          onLogout={onLogout}
          unreadNotifications={overview?.unreadAdminNotifications || 0}
          pendingVerifications={pendingPaymentsList.length}
          pendingDeposits={overview?.pendingDeposits || 0}
          adminRole={currentAdminRole}
          adminEmail={user.email}
        />

        <div className="flex-1 min-w-0 w-full space-y-6">
          {/* Top Context Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-[#0a0c13] border border-amber-500/25 px-5 py-4">
            <div>
              <p className="text-[11px] font-semibold text-amber-400 tracking-wide">
                SULOK GAMES HUB · {currentAdminRole === 'super_admin' ? 'Super Admin' : 'Staff Admin'}
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-white capitalize">
                {tab === 'analytics'
                  ? 'Revenue & Analytics'
                  : tab === 'payments'
                  ? 'Payment Verification Center'
                  : tab === 'wallet'
                  ? 'Wallet & Deposit Management'
                  : tab === 'live'
                  ? 'Live Order Monitoring'
                  : tab === 'settings'
                  ? 'Website & eSewa Settings'
                  : tab === 'security'
                  ? 'Admin Account & Security'
                  : tab}
              </h1>
            </div>
            <div className="flex items-center gap-2.5">
              {settings.maintenanceMode && (
                <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs font-semibold text-amber-300">
                  Maintenance Mode Active
                </span>
              )}
              <button
                type="button"
                onClick={() => void loadAdminWorkspace()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#121521] border border-amber-500/30 text-xs font-semibold text-amber-200 hover:border-amber-400"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {/* 1. DASHBOARD OVERVIEW */}
          {tab === 'dashboard' && overview && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3.5">
                {[
                  { label: 'Total Revenue (Completed)', value: formatNpr(overview.totalRevenueNpr), gold: true },
                  { label: "Today's Revenue", value: formatNpr(overview.todayRevenueNpr), gold: true },
                  { label: 'Monthly Revenue', value: formatNpr(overview.monthlyRevenueNpr), gold: true },
                  { label: 'Total Orders', value: overview.totalOrders },
                  { label: 'Pending Orders', value: overview.pendingOrders },
                  { label: 'Verified Orders', value: overview.verifiedOrders },
                  { label: 'Processing Orders', value: overview.processingOrders },
                  { label: 'Completed Orders', value: overview.completedOrders },
                  { label: 'Rejected Orders', value: overview.rejectedOrders },
                  { label: 'Total Customers', value: overview.totalCustomers },
                  { label: 'New Customers (Month)', value: overview.newCustomersCount },
                  { label: 'Total Products', value: overview.totalProducts },
                  { label: 'Active Products', value: overview.activeProducts },
                  { label: 'Wallet Liability', value: formatNpr(overview.totalWalletLiabilityNpr || 0), gold: true },
                  { label: 'Pending Deposits', value: overview.pendingDeposits || 0 },
                  { label: 'Discounts Given', value: formatNpr(overview.totalDiscountsNpr) },
                  { label: 'Unread Alerts', value: overview.unreadAdminNotifications },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className={`rounded-2xl border p-4 space-y-1 ${
                      kpi.gold
                        ? 'bg-gradient-to-br from-[#12100a] to-[#0a0c13] border-amber-500/35'
                        : 'bg-[#0a0c13] border-slate-800/90'
                    }`}
                  >
                    <p className="text-[11px] text-slate-400">{kpi.label}</p>
                    <p
                      className={`font-mono-tabular text-lg font-bold ${
                        kpi.gold ? 'text-amber-300' : 'text-white'
                      }`}
                    >
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              {analytics && (
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                  <div className="xl:col-span-7 rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                    <h2 className="font-display text-base font-bold text-white">
                      Completed Sales Trend
                    </h2>
                    <RevenueGrowthChart data={analytics.salesSeries} />
                  </div>
                  <div className="xl:col-span-5 rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                    <h2 className="font-display text-base font-bold text-white">
                      Revenue by Game
                    </h2>
                    <GameBreakdownChart data={analytics.gameBreakdown} />
                  </div>
                </div>
              )}

              {/* Recent Activity */}
              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white">Recent Orders</h2>
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className="text-xs font-semibold text-amber-300 hover:text-amber-200"
                  >
                    Manage All Orders &rarr;
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-slate-400">
                      <tr>
                        <th className="py-2.5 pr-4">Order ID</th>
                        <th className="py-2.5 pr-4">Customer</th>
                        <th className="py-2.5 pr-4">Package</th>
                        <th className="py-2.5 pr-4">Payable</th>
                        <th className="py-2.5 pr-4">Status</th>
                        <th className="py-2.5">Inspect</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {orders.slice(0, 8).map((ord) => (
                        <tr key={ord.id} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 pr-4 font-mono-tabular text-amber-300 font-semibold">
                            {ord.orderCode}
                          </td>
                          <td className="py-2.5 pr-4 text-white">{ord.customerName}</td>
                          <td className="py-2.5 pr-4 text-slate-300">
                            {ord.gameName} · {ord.packageName}
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-white">
                            {formatNpr(ord.payableAmount)}
                          </td>
                          <td className="py-2.5 pr-4">
                            <StatusBadge status={ord.status} compact />
                          </td>
                          <td className="py-2.5">
                            <button
                              type="button"
                              onClick={() => void openOrderInspector(ord)}
                              className="text-amber-300 hover:text-amber-200 font-semibold"
                            >
                              Open
                            </button>
                          </td>
                        </tr>
                      ))}
                      {orders.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-6 text-center text-slate-400">
                            No orders placed yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 2. COMPLETE ORDER MANAGEMENT */}
          {tab === 'orders' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                <div className="relative lg:col-span-2">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Order ID, customer, email, UID, ref..."
                    className="w-full rounded-xl bg-[#0a0c13] border border-slate-700 pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <select
                  value={filterGame}
                  onChange={(e) => setFilterGame(e.target.value)}
                  className="rounded-xl bg-[#0a0c13] border border-slate-700 px-3 py-2 text-xs text-white"
                >
                  <option value="all">All Games</option>
                  {adminCategories.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="rounded-xl bg-[#0a0c13] border border-slate-700 px-3 py-2 text-xs text-white"
                >
                  <option value="all">All Statuses</option>
                  <option value="Pending">Pending</option>
                  <option value="Verified">Verified</option>
                  <option value="Processing">Processing</option>
                  <option value="Completed">Completed</option>
                  <option value="Rejected">Rejected</option>
                </select>
                <input
                  type="date"
                  value={filterDateFrom}
                  onChange={(e) => setFilterDateFrom(e.target.value)}
                  aria-label="Filter orders from date"
                  className="rounded-xl bg-[#0a0c13] border border-slate-700 px-3 py-2 text-xs text-white"
                />
                <select
                  value={archiveView}
                  onChange={(e) => setArchiveView(e.target.value as '0' | '1' | 'all')}
                  className="rounded-xl bg-[#0a0c13] border border-slate-700 px-3 py-2 text-xs text-white"
                >
                  <option value="0">Active Orders</option>
                  <option value="1">Archived Orders</option>
                  <option value="all">Active + Archived</option>
                </select>
              </div>

              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-[#06080d] text-slate-400">
                      <tr>
                        <th className="py-3 px-4">Order ID</th>
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Package &amp; UID</th>
                        <th className="py-3 px-4">eSewa Ref &amp; Amount</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredOrders.map((ord) => (
                        <tr key={ord.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-4">
                            <p className="font-mono-tabular font-bold text-amber-300">
                              {ord.orderCode}
                            </p>
                            <p className="text-[11px] font-mono-tabular text-slate-400">
                              {formatDateTime(ord.createdAt)}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-white">{ord.customerName}</p>
                            <p className="text-slate-400">{ord.customerEmail}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="text-white font-medium">
                              {ord.gameName} · {ord.packageName}
                            </p>
                            <p className="font-mono-tabular text-slate-400">
                              UID: {ord.playerUid}
                              {ord.serverRegion ? ` · Zone ${ord.serverRegion}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-mono-tabular font-bold text-white">
                              {formatNpr(ord.payableAmount)}
                            </p>
                            <p className="font-mono-tabular text-slate-400">
                              Ref: {ord.transactionRef}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            <StatusBadge status={ord.status} compact />
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => void openOrderInspector(ord)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200 font-semibold hover:bg-amber-500/25"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Manage</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredOrders.length === 0 && (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            No orders match your current filters.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 3. PAYMENT VERIFICATION CENTER */}
          {tab === 'payments' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-amber-500/30 bg-[#0a0c13] p-4">
                  <p className="text-xs text-slate-400">Pending Payment Verification</p>
                  <p className="font-mono-tabular text-2xl font-bold text-amber-300 mt-1">
                    {pendingPaymentsList.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0a0c13] p-4">
                  <p className="text-xs text-slate-400">Verified / Completed Submissions</p>
                  <p className="font-mono-tabular text-2xl font-bold text-emerald-400 mt-1">
                    {orders.filter((o) => o.paymentStatus === 'Verified').length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0a0c13] p-4">
                  <p className="text-xs text-slate-400">Rejected Submissions</p>
                  <p className="font-mono-tabular text-2xl font-bold text-rose-400 mt-1">
                    {orders.filter((o) => o.paymentStatus === 'Rejected').length}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4">
                <h2 className="font-display text-base font-bold text-white">
                  Manual eSewa Verification Queue &amp; History
                </h2>
                <p className="text-xs text-slate-400">
                  Every uploaded screenshot stays Pending until manually verified or rejected by an
                  administrator.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-slate-400">
                      <tr>
                        <th className="py-2.5 pr-4">Order ID</th>
                        <th className="py-2.5 pr-4">Customer</th>
                        <th className="py-2.5 pr-4">eSewa Ref</th>
                        <th className="py-2.5 pr-4">Amount</th>
                        <th className="py-2.5 pr-4">Verification</th>
                        <th className="py-2.5 pr-4">Verified By / Reason</th>
                        <th className="py-2.5">Inspect Proof</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {orders.map((ord) => (
                        <tr key={ord.id} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 pr-4 font-mono-tabular text-amber-300 font-semibold">
                            {ord.orderCode}
                          </td>
                          <td className="py-2.5 pr-4">
                            <p className="text-white font-medium">{ord.customerName}</p>
                            <p className="text-slate-400">{ord.customerEmail}</p>
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-white">
                            {ord.transactionRef}
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular font-bold text-white">
                            {formatNpr(ord.payableAmount)}
                          </td>
                          <td className="py-2.5 pr-4">
                            <span
                              className={`font-semibold ${
                                ord.paymentStatus === 'Verified'
                                  ? 'text-emerald-400'
                                  : ord.paymentStatus === 'Rejected'
                                  ? 'text-rose-400'
                                  : 'text-amber-300'
                              }`}
                            >
                              {ord.paymentStatus}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 text-slate-400">
                            {ord.rejectionReason
                              ? `Rejected: ${ord.rejectionReason}`
                              : ord.verifiedBy || 'Awaiting review'}
                          </td>
                          <td className="py-2.5">
                            <button
                              type="button"
                              onClick={() => void openOrderInspector(ord)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200 font-semibold hover:bg-amber-500/25"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Verify / Review</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                      {orders.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            No payment submissions yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 3B. WALLET & DEPOSIT MANAGEMENT */}
          {tab === 'wallet' && (
            <AdminWalletPanel onWorkspaceRefresh={loadAdminWorkspace} onNotify={onNotify} />
          )}

          {/* 4. CUSTOMER MANAGEMENT */}
          {tab === 'customers' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 flex-1">
                  <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Search name, email, country, occupation..."
                      className="w-full rounded-xl bg-[#0a0c13] border border-slate-700 pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <select
                    value={customerStatusFilter}
                    onChange={(e) =>
                      setCustomerStatusFilter(e.target.value as 'all' | 'active' | 'suspended')
                    }
                    className="rounded-xl bg-[#0a0c13] border border-slate-700 px-3 py-2 text-xs text-white"
                  >
                    <option value="all">All Accounts</option>
                    <option value="active">Active Only</option>
                    <option value="suspended">Suspended Only</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => void downloadReport('customers', 'csv')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 self-start"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Customers CSV</span>
                </button>
              </div>

              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-[#06080d] text-slate-400">
                      <tr>
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Details</th>
                        <th className="py-3 px-4">Registered</th>
                        <th className="py-3 px-4">Orders &amp; Spending</th>
                        <th className="py-3 px-4">Latest Order</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredCustomers.map((c) => (
                        <tr key={c.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              {c.avatarUrl ? (
                                <img
                                  src={c.avatarUrl}
                                  alt={c.fullName}
                                  referrerPolicy="no-referrer"
                                  className="w-8 h-8 rounded-lg object-cover border border-slate-700"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-300 font-bold">
                                  {c.fullName.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <p className="font-semibold text-white">{c.fullName}</p>
                                <p className="text-slate-400">{c.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-300">
                            {c.country} · {c.age ? `${c.age} yrs` : '—'} · {c.occupation}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-400">
                            {formatDateTime(c.createdAt)}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular">
                            <span className="text-white font-semibold">{c.orderCount}</span> ·{' '}
                            <span className="text-amber-300 font-bold">
                              {formatNpr(c.totalSpent)}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-slate-300">
                            {c.latestOrderCode || '—'}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-semibold ${
                                c.status === 'suspended' ? 'text-rose-400' : 'text-emerald-400'
                              }`}
                            >
                              {c.status === 'suspended' ? 'Suspended' : 'Active'}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void openCustomerProfile(c)}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                              >
                                Profile
                              </button>
                              {c.role !== 'admin' && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleCustomerStatus(c)}
                                  className={`p-1.5 rounded-lg border ${
                                    c.status === 'suspended'
                                      ? 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10'
                                      : 'border-rose-500/40 text-rose-300 hover:bg-rose-500/10'
                                  }`}
                                  title={
                                    c.status === 'suspended'
                                      ? 'Reactivate customer'
                                      : 'Suspend customer'
                                  }
                                >
                                  {c.status === 'suspended' ? (
                                    <UserCheck className="w-3.5 h-3.5" />
                                  ) : (
                                    <UserX className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredCustomers.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            No customer records match your search.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 5. PRODUCT & PRICE MANAGEMENT */}
          {tab === 'products' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <form
                  onSubmit={handleAddProduct}
                  className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4"
                >
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Plus className="w-4 h-4 text-amber-300" />
                    <span>Add New Package</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={newProdCat}
                      onChange={(e) => setNewProdCat(e.target.value)}
                      className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white"
                    >
                      {adminCategories.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      value={newProdName}
                      onChange={(e) => setNewProdName(e.target.value)}
                      placeholder="Package name (e.g. 2000 Diamonds)"
                      className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="number"
                      required
                      min={1}
                      value={newProdPrice}
                      onChange={(e) => setNewProdPrice(e.target.value)}
                      placeholder="Price (NPR)"
                      className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs font-mono-tabular text-white"
                    />
                    <select
                      value={newProdAvail}
                      onChange={(e) => setNewProdAvail(e.target.value as ProductAvailability)}
                      className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white"
                    >
                      <option value="in_stock">In Stock</option>
                      <option value="limited">Limited Stock</option>
                      <option value="out_of_stock">Out of Stock</option>
                    </select>
                    <input
                      type="text"
                      value={newProdBadge}
                      onChange={(e) => setNewProdBadge(e.target.value)}
                      placeholder="Tag (optional, e.g. Popular)"
                      className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <label className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-slate-200 cursor-pointer hover:border-amber-400">
                      <Upload className="w-3.5 h-3.5 text-amber-300" />
                      <span>
                        {uploadingAsset === 'prod_new'
                          ? 'Uploading...'
                          : newProdImageUrl
                          ? 'Image Ready'
                          : 'Upload Package Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleUploadProductImage(e, 'new')}
                        className="sr-only"
                      />
                    </label>
                    <input
                      type="text"
                      value={newProdDesc}
                      onChange={(e) => setNewProdDesc(e.target.value)}
                      placeholder="Short product description"
                      className="sm:col-span-2 rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={newProdEligible}
                        onChange={(e) => setNewProdEligible(e.target.checked)}
                      />
                      <span>Eligible for Surprise Reward</span>
                    </label>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500"
                    >
                      Add Package
                    </button>
                  </div>
                </form>

                <form
                  onSubmit={handleAddCategory}
                  className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4"
                >
                  <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                    <Plus className="w-4 h-4 text-amber-300" />
                    <span>Add New Game Category</span>
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Game Name (e.g. VALORANT)"
                      className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      required
                      value={newCatCurrency}
                      onChange={(e) => setNewCatCurrency(e.target.value)}
                      placeholder="Currency (e.g. VP)"
                      className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={newCatUidLabel}
                      onChange={(e) => setNewCatUidLabel(e.target.value)}
                      placeholder="UID Field Label"
                      className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      value={newCatTagline}
                      onChange={(e) => setNewCatTagline(e.target.value)}
                      placeholder="Category tagline"
                      className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        checked={newCatRequiresServer}
                        onChange={(e) => setNewCatRequiresServer(e.target.checked)}
                      />
                      <span>Requires Server / Zone ID</span>
                    </label>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500"
                    >
                      Create Category
                    </button>
                  </div>
                </form>
              </div>

              {/* Editable Product Catalog */}
              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 bg-[#06080d] text-slate-400">
                      <tr>
                        <th className="py-3 px-4">Game</th>
                        <th className="py-3 px-4">Package Name &amp; Description</th>
                        <th className="py-3 px-4">Price (NPR)</th>
                        <th className="py-3 px-4">Availability</th>
                        <th className="py-3 px-4">Image / Status</th>
                        <th className="py-3 px-4">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {adminProducts.map((p) => {
                        const draft = editingProdMap[p.id];
                        if (!draft) return null;
                        return (
                          <tr key={p.id}>
                            <td className="py-3 px-4 font-semibold text-amber-300 uppercase whitespace-nowrap">
                              {p.categorySlug.replace('-', ' ')}
                            </td>
                            <td className="py-3 px-4 space-y-1.5 min-w-[240px]">
                              <input
                                type="text"
                                value={draft.name}
                                onChange={(e) =>
                                  setEditingProdMap((prev) => ({
                                    ...prev,
                                    [p.id]: { ...prev[p.id], name: e.target.value },
                                  }))
                                }
                                className="w-full rounded-lg bg-[#06080d] border border-slate-700 px-2.5 py-1 text-white font-semibold"
                              />
                              <input
                                type="text"
                                value={draft.description}
                                placeholder="Description..."
                                onChange={(e) =>
                                  setEditingProdMap((prev) => ({
                                    ...prev,
                                    [p.id]: { ...prev[p.id], description: e.target.value },
                                  }))
                                }
                                className="w-full rounded-lg bg-[#06080d] border border-slate-800 px-2.5 py-1 text-slate-300"
                              />
                            </td>
                            <td className="py-3 px-4">
                              <input
                                type="number"
                                min={1}
                                value={draft.priceNpr}
                                onChange={(e) =>
                                  setEditingProdMap((prev) => ({
                                    ...prev,
                                    [p.id]: { ...prev[p.id], priceNpr: e.target.value },
                                  }))
                                }
                                className="w-24 rounded-lg bg-[#06080d] border border-slate-700 px-2.5 py-1.5 font-mono-tabular text-white"
                              />
                            </td>
                            <td className="py-3 px-4">
                              <select
                                value={draft.availability}
                                onChange={(e) =>
                                  setEditingProdMap((prev) => ({
                                    ...prev,
                                    [p.id]: {
                                      ...prev[p.id],
                                      availability: e.target.value as ProductAvailability,
                                    },
                                  }))
                                }
                                className="rounded-lg bg-[#06080d] border border-slate-700 px-2.5 py-1.5 text-white"
                              >
                                <option value="in_stock">In Stock</option>
                                <option value="limited">Limited</option>
                                <option value="out_of_stock">Out of Stock</option>
                              </select>
                            </td>
                            <td className="py-3 px-4 space-y-1.5">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleProductField(p, 'active')}
                                  className={`px-2 py-1 rounded-md font-semibold border ${
                                    p.active
                                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                      : 'bg-slate-800 border-slate-700 text-slate-400'
                                  }`}
                                >
                                  {p.active ? 'Enabled' : 'Disabled'}
                                </button>
                                <label className="px-2 py-1 rounded-md bg-[#06080d] border border-slate-700 text-slate-300 cursor-pointer hover:border-amber-400">
                                  {uploadingAsset === `prod_${p.id}` ? '...' : 'Img'}
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    onChange={(e) => void handleUploadProductImage(e, p.id)}
                                    className="sr-only"
                                  />
                                </label>
                              </div>
                              {draft.imageUrl && (
                                <p className="text-[10px] text-amber-300 truncate max-w-[120px]">
                                  Custom image set
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveProductFull(p)}
                                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 font-semibold hover:bg-amber-500/30"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteProduct(p)}
                                  className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/10"
                                  aria-label={`Delete ${p.name}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 6. DISCOUNT MANAGEMENT */}
          {tab === 'discounts' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-amber-500/30 bg-[#0a0c13] p-4">
                  <p className="text-xs text-slate-400">Total Discount Expenses</p>
                  <p className="font-mono-tabular text-2xl font-bold text-amber-300 mt-1">
                    {formatNpr(overview?.totalDiscountsNpr || 0)}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0a0c13] p-4">
                  <p className="text-xs text-slate-400">Discounted Orders</p>
                  <p className="font-mono-tabular text-2xl font-bold text-white mt-1">
                    {overview?.discountedOrdersCount || 0}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-800 bg-[#0a0c13] p-4">
                  <p className="text-xs text-slate-400">Eligible Store Packages</p>
                  <p className="font-mono-tabular text-2xl font-bold text-emerald-400 mt-1">
                    {adminProducts.filter((p) => p.discountEligible).length} / {adminProducts.length}
                  </p>
                </div>
              </div>

              <form
                onSubmit={handleSaveDiscountSettings}
                className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4"
              >
                <h2 className="font-display text-base font-bold text-white">
                  Surprise Reward Configuration
                </h2>
                <div className="flex flex-wrap items-center gap-6 text-xs">
                  <label className="inline-flex items-center gap-2 text-slate-200">
                    <input
                      type="checkbox"
                      checked={discEnabled}
                      onChange={(e) => setDiscEnabled(e.target.checked)}
                    />
                    <span>Enable Surprise Reward Animation at Checkout</span>
                  </label>
                  <div className="flex items-center gap-2 text-slate-300">
                    <span>Min Rs.</span>
                    <input
                      type="number"
                      min={1}
                      value={discMin}
                      onChange={(e) => setDiscMin(e.target.value)}
                      className="w-20 rounded-lg bg-[#06080d] border border-slate-700 px-2.5 py-1.5 font-mono-tabular text-white"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <span>Max Rs.</span>
                    <input
                      type="number"
                      min={1}
                      value={discMax}
                      onChange={(e) => setDiscMax(e.target.value)}
                      className="w-20 rounded-lg bg-[#06080d] border border-slate-700 px-2.5 py-1.5 font-mono-tabular text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500"
                  >
                    Save Discount Rules
                  </button>
                </div>
              </form>

              {/* Toggle Eligibility Directly */}
              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-white">
                  Package Eligibility Controls (Exclude Small Packages)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {adminProducts.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#06080d] border border-slate-800 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">{p.name}</p>
                        <p className="text-[11px] text-slate-400">
                          {p.categorySlug.replace('-', ' ')} · {formatNpr(p.priceNpr)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleToggleProductField(p, 'discountEligible')}
                        className={`px-2.5 py-1 rounded-lg font-semibold border shrink-0 ${
                          p.discountEligible
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                        }`}
                      >
                        {p.discountEligible ? 'Eligible' : 'Excluded'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Discount History */}
              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-white">
                  Customers Who Received Discounts
                </h3>
                {discountLogs.length === 0 ? (
                  <p className="text-xs text-slate-400">No surprise discounts redeemed yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 text-slate-400">
                        <tr>
                          <th className="py-2 pr-4">Order ID</th>
                          <th className="py-2 pr-4">Customer</th>
                          <th className="py-2 pr-4">Package</th>
                          <th className="py-2 pr-4">Original</th>
                          <th className="py-2 pr-4">Discount</th>
                          <th className="py-2 pr-4">Final</th>
                          <th className="py-2">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {discountLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 pr-4 font-mono-tabular text-amber-300">
                              {log.orderCode}
                            </td>
                            <td className="py-2.5 pr-4 text-slate-300">{log.customerEmail}</td>
                            <td className="py-2.5 pr-4 text-white">{log.productName}</td>
                            <td className="py-2.5 pr-4 font-mono-tabular text-slate-400">
                              {formatNpr(log.originalPrice)}
                            </td>
                            <td className="py-2.5 pr-4 font-mono-tabular text-emerald-400">
                              - {formatNpr(log.discountAmount)}
                            </td>
                            <td className="py-2.5 pr-4 font-mono-tabular font-bold text-white">
                              {formatNpr(log.finalPrice)}
                            </td>
                            <td className="py-2.5 font-mono-tabular text-slate-400">
                              {formatDateTime(log.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 7. REVENUE & ANALYTICS */}
          {tab === 'analytics' && analytics && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-4 text-xs">
                <span className="font-semibold text-amber-300">Date Filter:</span>
                <input
                  type="date"
                  value={analyticsFrom}
                  onChange={(e) => setAnalyticsFrom(e.target.value)}
                  className="rounded-lg bg-[#06080d] border border-slate-700 px-3 py-1.5 text-white"
                />
                <span className="text-slate-400">to</span>
                <input
                  type="date"
                  value={analyticsTo}
                  onChange={(e) => setAnalyticsTo(e.target.value)}
                  className="rounded-lg bg-[#06080d] border border-slate-700 px-3 py-1.5 text-white"
                />
                <button
                  type="button"
                  onClick={() => void loadAnalytics(analyticsFrom, analyticsTo)}
                  className="px-4 py-1.5 rounded-lg font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500"
                >
                  Apply Filter
                </button>
                {(analyticsFrom || analyticsTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAnalyticsFrom('');
                      setAnalyticsTo('');
                      void loadAnalytics('', '');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
                {[
                  { label: 'Completed Revenue', value: formatNpr(analytics.completedOrderRevenueNpr), gold: true },
                  { label: 'Daily Revenue', value: formatNpr(analytics.dailyRevenueNpr) },
                  { label: 'Weekly Revenue', value: formatNpr(analytics.weeklyRevenueNpr) },
                  { label: 'Monthly Revenue', value: formatNpr(analytics.monthlyRevenueNpr) },
                  { label: 'Yearly Revenue', value: formatNpr(analytics.yearlyRevenueNpr) },
                  { label: 'Pending Payment Value', value: formatNpr(analytics.pendingPaymentAmountNpr) },
                  { label: 'Total Discounts Given', value: formatNpr(analytics.totalDiscountsNpr) },
                  { label: 'Avg Order Value', value: formatNpr(analytics.averageOrderValueNpr) },
                  { label: 'Most Popular Game', value: analytics.mostPopularGame },
                  { label: 'Top Package', value: analytics.mostPurchasedPackage },
                ].map((card) => (
                  <div
                    key={card.label}
                    className={`rounded-2xl border p-4 space-y-1 ${
                      card.gold
                        ? 'bg-gradient-to-br from-[#12100a] to-[#0a0c13] border-amber-500/40'
                        : 'bg-[#0a0c13] border-slate-800'
                    }`}
                  >
                    <p className="text-[11px] text-slate-400">{card.label}</p>
                    <p className="font-mono-tabular text-sm sm:text-base font-bold text-white truncate">
                      {card.value}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                <div className="xl:col-span-7 rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                  <h2 className="font-display text-base font-bold text-white">
                    Sales Growth Chart (Completed Sales Only)
                  </h2>
                  <RevenueGrowthChart data={analytics.salesSeries} />
                </div>
                <div className="xl:col-span-5 rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                  <h2 className="font-display text-base font-bold text-white">
                    Game Revenue Breakdown
                  </h2>
                  <GameBreakdownChart data={analytics.gameBreakdown} />
                </div>
              </div>
            </div>
          )}

          {/* 8. LIVE ORDER MONITORING */}
          {tab === 'live' && liveFeed && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-4 text-xs">
                <div className="flex items-center gap-2 text-slate-300">
                  <Activity className="w-4 h-4 text-amber-300" />
                  <span>
                    Last synced: <strong className="font-mono-tabular text-white">{formatDateTime(liveFeed.timestamp)}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-2 text-slate-300">
                    <input
                      type="checkbox"
                      checked={liveAutoRefresh}
                      onChange={(e) => setLiveAutoRefresh(e.target.checked)}
                    />
                    <span>Auto-refresh every 10s</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => void loadLiveFeed()}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-200 font-semibold"
                  >
                    Sync Now
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {[
                  { title: 'Latest Orders', list: liveFeed.latestOrders },
                  { title: 'Recent Payment Submissions', list: liveFeed.recentPayments },
                  { title: 'Recently Verified Payments', list: liveFeed.verifiedOrders },
                  { title: 'Recently Completed Orders', list: liveFeed.completedOrders },
                  { title: 'Recent Rejected Orders', list: liveFeed.rejectedOrders },
                ].map((col) => (
                  <div
                    key={col.title}
                    className="rounded-2xl border border-slate-800 bg-[#0a0c13] p-4 space-y-3"
                  >
                    <h3 className="font-display text-sm font-bold text-amber-300">{col.title}</h3>
                    {col.list.length === 0 ? (
                      <p className="text-xs text-slate-500">No entries yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {col.list.slice(0, 5).map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => void openOrderInspector(o)}
                            className="w-full text-left rounded-xl bg-[#06080d] border border-slate-800 hover:border-amber-500/40 p-3 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-mono-tabular font-bold text-white truncate">
                                {o.orderCode} · {formatNpr(o.payableAmount)}
                              </p>
                              <p className="text-slate-400 truncate">
                                {o.customerName} · {o.packageName}
                              </p>
                            </div>
                            <StatusBadge status={o.status} compact />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                <div className="rounded-2xl border border-slate-800 bg-[#0a0c13] p-4 space-y-3">
                  <h3 className="font-display text-sm font-bold text-amber-300">
                    New Customer Registrations
                  </h3>
                  {liveFeed.newCustomers.length === 0 ? (
                    <p className="text-xs text-slate-500">No registered customers yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {liveFeed.newCustomers.slice(0, 5).map((u) => (
                        <div
                          key={u.id}
                          className="rounded-xl bg-[#06080d] border border-slate-800 p-3 text-xs"
                        >
                          <p className="font-semibold text-white">{u.fullName}</p>
                          <p className="text-slate-400 truncate">
                            {u.email} · {u.country}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 9. ADMIN NOTIFICATIONS & GMAIL SMTP CENTER */}
          {tab === 'notifications' && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Bell className="w-5 h-5 text-amber-300" />
                    <h2 className="font-display text-base font-bold text-white">
                      Admin Notification Center
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleMarkAdminNotifsRead()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs font-semibold text-amber-200"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Mark All Read</span>
                  </button>
                </div>

                {adminNotifs.length === 0 ? (
                  <p className="text-xs text-slate-400">No admin notifications logged yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {adminNotifs.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 text-xs ${
                          n.isRead
                            ? 'bg-[#06080d] border-slate-800'
                            : 'bg-amber-500/[0.06] border-amber-500/35'
                        }`}
                      >
                        <div className="space-y-1">
                          <p className="font-semibold text-white">
                            {n.title}{' '}
                            <span className="text-[11px] font-mono-tabular text-slate-400">
                              · {formatDateTime(n.createdAt)}
                            </span>
                          </p>
                          <p className="text-slate-300">{n.message}</p>
                        </div>
                        {!n.isRead && (
                          <button
                            type="button"
                            onClick={() => void handleMarkAdminNotifsRead(n.id)}
                            className="text-amber-300 hover:text-amber-200 font-semibold shrink-0"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Gmail Notification Management */}
              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Mail className="w-5 h-5 text-amber-300" />
                      <h2 className="font-display text-base font-bold text-white">
                        Gmail Notification Dispatch (sulokpokhrel12@gmail.com)
                      </h2>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      {overview?.smtpConfigured
                        ? 'Gmail SMTP Credentials Active (GMAIL_USER & GMAIL_APP_PASSWORD configured).'
                        : 'Configure GMAIL_USER and GMAIL_APP_PASSWORD in Secrets to enable live SMTP delivery.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={emailStatusFilter}
                      onChange={(e) =>
                        setEmailStatusFilter(
                          e.target.value as 'all' | 'sent' | 'failed' | 'logged_unconfigured'
                        )
                      }
                      className="rounded-lg bg-[#06080d] border border-slate-700 px-3 py-1.5 text-xs text-white"
                    >
                      <option value="all">All Logs</option>
                      <option value="sent">Sent Only</option>
                      <option value="failed">Failed Only</option>
                      <option value="logged_unconfigured">Unconfigured</option>
                    </select>
                    <button
                      type="button"
                      disabled={sendingTestEmail}
                      onClick={() => void handleSendTestEmail()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500 disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{sendingTestEmail ? 'Testing...' : 'Send Test Email'}</span>
                    </button>
                  </div>
                </div>

                {filteredEmailLogs.length === 0 ? (
                  <p className="text-xs text-slate-400">No email logs matching this filter.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 text-slate-400">
                        <tr>
                          <th className="py-2 pr-4">Order / Ref</th>
                          <th className="py-2 pr-4">Event</th>
                          <th className="py-2 pr-4">Recipient</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2 pr-4">Notes</th>
                          <th className="py-2">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {filteredEmailLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="py-2.5 pr-4 font-mono-tabular text-amber-300">
                              {log.orderCode}
                            </td>
                            <td className="py-2.5 pr-4 text-white">{log.eventType}</td>
                            <td className="py-2.5 pr-4 text-slate-400">{log.recipient}</td>
                            <td className="py-2.5 pr-4">
                              <span
                                className={
                                  log.status === 'sent'
                                    ? 'text-emerald-400 font-semibold'
                                    : log.status === 'failed'
                                    ? 'text-rose-400 font-semibold'
                                    : 'text-amber-300'
                                }
                              >
                                {log.status}
                              </span>
                            </td>
                            <td className="py-2.5 pr-4 text-slate-400 max-w-xs truncate">
                              {log.errorMessage || 'Delivered'}
                            </td>
                            <td className="py-2.5 font-mono-tabular text-slate-400">
                              {formatDateTime(log.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 10. REPORTS & EXPORTS */}
          {tab === 'reports' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { id: 'daily_sales', label: 'Daily Sales Report' },
                  { id: 'monthly_sales', label: 'Monthly Sales Report' },
                  { id: 'yearly_sales', label: 'Yearly Sales Report' },
                  { id: 'orders', label: 'Order Report' },
                  { id: 'customers', label: 'Customer Report' },
                  { id: 'payments', label: 'Payment Report' },
                  { id: 'discounts', label: 'Discount Report' },
                ].map((r) => (
                  <div
                    key={r.id}
                    className={`rounded-2xl border p-4 space-y-3 ${
                      reportType === r.id
                        ? 'bg-[#12100a] border-amber-500/45'
                        : 'bg-[#0a0c13] border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet className="w-4 h-4 text-amber-300" />
                      <h3 className="font-display text-sm font-bold text-white">{r.label}</h3>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setReportType(r.id);
                          void loadReportPreview(r.id);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadReport(r.id, 'csv')}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-200 font-semibold"
                      >
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={() => void downloadReport(r.id, 'excel')}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-semibold"
                      >
                        Excel
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {reportPreview && (
                <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-white capitalize">
                      {reportType.replace('_', ' ')} Preview ({reportPreview.rows.length} rows)
                    </h3>
                    <button
                      type="button"
                      onClick={() => void downloadReport(reportType, 'csv')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-200 text-xs font-semibold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download CSV</span>
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 text-slate-400">
                        <tr>
                          {reportPreview.headers.map((h) => (
                            <th key={h} className="py-2 pr-4 whitespace-nowrap">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {reportPreview.rows.slice(0, 50).map((row, idx) => (
                          <tr key={idx}>
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="py-2 pr-4 font-mono-tabular text-slate-200 whitespace-nowrap"
                              >
                                {String(cell)}
                              </td>
                            ))}
                          </tr>
                        ))}
                        {reportPreview.rows.length === 0 && (
                          <tr>
                            <td
                              colSpan={reportPreview.headers.length}
                              className="py-6 text-center text-slate-400"
                            >
                              No records in this report yet.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 11. WEBSITE & ESEWA SETTINGS */}
          {tab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="space-y-6">
              {currentAdminRole !== 'super_admin' && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                  Staff Admins can view Website &amp; eSewa settings. Only Super Admins can save
                  changes here.
                </div>
              )}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* eSewa Payment Settings */}
                <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-5 h-5 text-emerald-400" />
                      <h2 className="font-display text-base font-bold text-white">
                        eSewa Payment Settings
                      </h2>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-200">
                      <input
                        type="checkbox"
                        checked={siteForm.esewaEnabled}
                        onChange={(e) =>
                          setSiteForm({ ...siteForm, esewaEnabled: e.target.checked })
                        }
                      />
                      <span>eSewa Enabled</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-5">
                    {siteForm.esewaQrUrl ? (
                      <img
                        src={siteForm.esewaQrUrl}
                        alt="Current eSewa QR"
                        referrerPolicy="no-referrer"
                        className="w-28 h-28 rounded-xl bg-white p-1.5 object-contain border border-slate-700"
                      />
                    ) : (
                      <div className="w-28 h-28 rounded-xl bg-[#06080d] border border-dashed border-slate-700 flex items-center justify-center text-[11px] text-slate-500 text-center p-2">
                        No QR Uploaded
                      </div>
                    )}

                    <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-xs font-semibold text-emerald-200 cursor-pointer hover:bg-emerald-600/30">
                      <Upload className="w-4 h-4" />
                      <span>
                        {uploadingAsset === 'esewaQrUrl'
                          ? 'Uploading...'
                          : 'Upload / Replace eSewa QR'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleAssetUpload(e, 'esewaQrUrl')}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-300">
                      Payment Instructions
                    </label>
                    <textarea
                      rows={5}
                      value={siteForm.paymentInstructions}
                      onChange={(e) =>
                        setSiteForm({ ...siteForm, paymentInstructions: e.target.value })
                      }
                      className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* Website Customization & Maintenance Mode */}
                <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-6 space-y-4">
                  <h2 className="font-display text-base font-bold text-white">
                    Website Customization &amp; Support
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1">
                      <label className="block text-slate-400">Website Name</label>
                      <input
                        type="text"
                        value={siteForm.siteName}
                        onChange={(e) => setSiteForm({ ...siteForm, siteName: e.target.value })}
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-400">Tagline</label>
                      <input
                        type="text"
                        value={siteForm.tagline}
                        onChange={(e) => setSiteForm({ ...siteForm, tagline: e.target.value })}
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="block text-slate-400">Announcement Banner</label>
                      <input
                        type="text"
                        value={siteForm.announcement}
                        onChange={(e) =>
                          setSiteForm({ ...siteForm, announcement: e.target.value })
                        }
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-400">Contact Email</label>
                      <input
                        type="email"
                        value={siteForm.contactEmail}
                        onChange={(e) =>
                          setSiteForm({ ...siteForm, contactEmail: e.target.value })
                        }
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-400">WhatsApp Number</label>
                      <input
                        type="text"
                        value={siteForm.whatsappNumber}
                        onChange={(e) =>
                          setSiteForm({ ...siteForm, whatsappNumber: e.target.value })
                        }
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-400">WhatsApp Link</label>
                      <input
                        type="url"
                        value={siteForm.whatsappUrl}
                        onChange={(e) => setSiteForm({ ...siteForm, whatsappUrl: e.target.value })}
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-400">Facebook Link</label>
                      <input
                        type="url"
                        value={siteForm.facebookUrl}
                        onChange={(e) => setSiteForm({ ...siteForm, facebookUrl: e.target.value })}
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-slate-400">TikTok Link</label>
                      <input
                        type="url"
                        value={siteForm.tiktokUrl}
                        onChange={(e) => setSiteForm({ ...siteForm, tiktokUrl: e.target.value })}
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <label className="block text-slate-400">Support Information</label>
                      <textarea
                        rows={2}
                        value={siteForm.supportInfo}
                        onChange={(e) => setSiteForm({ ...siteForm, supportInfo: e.target.value })}
                        className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                  </div>

                  {/* Branding Images */}
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <img
                      src={siteForm.logoUrl || '/sulok-logo.svg'}
                      alt="Active logo preview"
                      referrerPolicy="no-referrer"
                      className="h-12 w-auto rounded-lg border border-amber-400/30 bg-black object-contain p-1"
                    />
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#06080d] border border-slate-700 text-xs text-slate-200 cursor-pointer hover:border-amber-400">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingAsset === 'logoUrl' ? 'Uploading...' : 'Change Logo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleAssetUpload(e, 'logoUrl')}
                        className="sr-only"
                      />
                    </label>
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#06080d] border border-slate-700 text-xs text-slate-200 cursor-pointer hover:border-amber-400">
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {uploadingAsset === 'heroBannerUrl' ? 'Uploading...' : 'Upload Hero Banner'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handleAssetUpload(e, 'heroBannerUrl')}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  {/* Maintenance Mode */}
                  <div className="pt-3 border-t border-slate-800 space-y-2.5 text-xs">
                    <label className="inline-flex items-center gap-2 font-semibold text-amber-300">
                      <input
                        type="checkbox"
                        checked={siteForm.maintenanceMode}
                        onChange={(e) =>
                          setSiteForm({ ...siteForm, maintenanceMode: e.target.checked })
                        }
                      />
                      <span>Enable Maintenance Mode (pauses customer checkout)</span>
                    </label>
                    <input
                      type="text"
                      value={siteForm.maintenanceMessage}
                      onChange={(e) =>
                        setSiteForm({ ...siteForm, maintenanceMessage: e.target.value })
                      }
                      placeholder="Maintenance notice displayed to visitors..."
                      className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                    />
                  </div>
                </div>
              </div>

              {currentAdminRole === 'super_admin' && (
                <button
                  type="submit"
                  className="px-6 py-3 rounded-xl text-sm font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400"
                >
                  Save Website &amp; Payment Settings
                </button>
              )}
            </form>
          )}

          {/* 12. ADMIN SECURITY & AUDIT LOGS */}
          {tab === 'security' && securityData && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-amber-500/25 bg-[#0a0c13] p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="space-y-1">
                  <p className="text-amber-300 font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Active Authenticated Session</span>
                  </p>
                  <p className="text-slate-300">
                    Account: <strong className="text-white">{securityData.currentAdminEmail}</strong> ·
                    Role:{' '}
                    <strong className="text-amber-300">
                      {securityData.currentAdminRole === 'super_admin'
                        ? 'Super Admin'
                        : 'Staff Admin'}
                    </strong>
                  </p>
                </div>
                <p className="font-mono-tabular text-slate-400">
                  Session Expires: {formatDateTime(securityData.sessionExpiresAt)}
                </p>
              </div>

              {currentAdminRole === 'super_admin' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Change Admin Password */}
                  <form
                    onSubmit={handleChangeAdminPassword}
                    className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3"
                  >
                    <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-amber-300" />
                      <span>Change Admin Passcode</span>
                    </h2>
                    {securityData.envPasscodeOverride && (
                      <p className="text-xs text-amber-300">
                        Note: ADMIN_PASSCODE is currently set in Secrets and takes precedence over
                        stored passcodes.
                      </p>
                    )}
                    <input
                      type="password"
                      value={currPassInput}
                      onChange={(e) => setCurrPassInput(e.target.value)}
                      placeholder="Current passcode (if previously set)"
                      className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3.5 py-2 text-xs text-white"
                    />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={newPassInput}
                      onChange={(e) => setNewPassInput(e.target.value)}
                      placeholder="New passcode (min 6 chars)"
                      className="w-full rounded-xl bg-[#06080d] border border-slate-700 px-3.5 py-2 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500"
                    >
                      Update Passcode
                    </button>
                  </form>

                  {/* Add / Manage Staff Admins */}
                  <form
                    onSubmit={handleAddStaffAdmin}
                    className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3"
                  >
                    <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-300" />
                      <span>Add Super Admin / Staff Admin</span>
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <input
                        type="email"
                        required
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        placeholder="Admin Gmail / Email"
                        className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                      <input
                        type="text"
                        required
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        placeholder="Display Name"
                        className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                      <select
                        value={staffRole}
                        onChange={(e) => setStaffRole(e.target.value as AdminRole)}
                        className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      >
                        <option value="staff_admin">Staff Admin (Orders &amp; Products)</option>
                        <option value="super_admin">Super Admin (Full Control)</option>
                      </select>
                      <input
                        type="password"
                        required
                        value={staffPasscode}
                        onChange={(e) => setStaffPasscode(e.target.value)}
                        placeholder="Admin Passcode (min 6 chars)"
                        className="rounded-xl bg-[#06080d] border border-slate-700 px-3 py-2 text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl text-xs font-bold text-black bg-gradient-to-r from-amber-400 to-yellow-500"
                    >
                      Save Admin Account
                    </button>
                  </form>
                </div>
              )}

              {/* Admin Role Directory */}
              <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-white">
                  Authorized Administrators
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-800 text-slate-400">
                      <tr>
                        <th className="py-2 pr-4">Email</th>
                        <th className="py-2 pr-4">Name</th>
                        <th className="py-2 pr-4">Role</th>
                        <th className="py-2 pr-4">Status</th>
                        <th className="py-2 pr-4">Last Login</th>
                        {currentAdminRole === 'super_admin' && <th className="py-2">Control</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {securityData.admins.map((adm) => (
                        <tr key={adm.id}>
                          <td className="py-2.5 pr-4 text-white font-semibold">{adm.email}</td>
                          <td className="py-2.5 pr-4 text-slate-300">{adm.name}</td>
                          <td className="py-2.5 pr-4 text-amber-300 font-semibold">
                            {adm.role === 'super_admin' ? 'Super Admin' : 'Staff Admin'}
                          </td>
                          <td className="py-2.5 pr-4">
                            <span className={adm.active ? 'text-emerald-400' : 'text-rose-400'}>
                              {adm.active ? 'Active' : 'Disabled'}
                            </span>
                          </td>
                          <td className="py-2.5 pr-4 font-mono-tabular text-slate-400">
                            {adm.lastLoginAt ? formatDateTime(adm.lastLoginAt) : '—'}
                          </td>
                          {currentAdminRole === 'super_admin' && (
                            <td className="py-2.5">
                              {adm.email.toLowerCase() !==
                                securityData.currentAdminEmail.toLowerCase() && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    askConfirm(
                                      adm.active
                                        ? `Disable Admin ${adm.email}?`
                                        : `Enable Admin ${adm.email}?`,
                                      'Changes take effect immediately on all protected admin routes.',
                                      adm.active ? 'Disable' : 'Enable',
                                      adm.active,
                                      async () => {
                                        await apiFetch(`/api/admin/security/staff/${adm.id}`, {
                                          method: 'PATCH',
                                          body: JSON.stringify({ active: !adm.active }),
                                        });
                                        await loadAdminWorkspace();
                                      }
                                    );
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                                >
                                  {adm.active ? 'Disable' : 'Enable'}
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Admin Login History & Activity Logs */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-white">Admin Login History</h3>
                  <div className="overflow-x-auto max-h-80">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 text-slate-400">
                        <tr>
                          <th className="py-2 pr-3">Email</th>
                          <th className="py-2 pr-3">Method</th>
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {securityData.loginLogs.map((l) => (
                          <tr key={l.id}>
                            <td className="py-2 pr-3 text-white">{l.adminEmail}</td>
                            <td className="py-2 pr-3 text-slate-400">{l.method}</td>
                            <td className="py-2 pr-3">
                              <span
                                className={
                                  l.status === 'success' ? 'text-emerald-400' : 'text-rose-400'
                                }
                              >
                                {l.status}
                              </span>
                            </td>
                            <td className="py-2 font-mono-tabular text-slate-400">
                              {formatDateTime(l.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-2xl border border-amber-500/20 bg-[#0a0c13] p-5 space-y-3">
                  <h3 className="font-display text-base font-bold text-white">
                    Admin Activity Audit Logs
                  </h3>
                  <div className="overflow-x-auto max-h-80">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 text-slate-400">
                        <tr>
                          <th className="py-2 pr-3">Admin</th>
                          <th className="py-2 pr-3">Action</th>
                          <th className="py-2 pr-3">Details</th>
                          <th className="py-2">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {securityData.activityLogs.map((a) => (
                          <tr key={a.id}>
                            <td className="py-2 pr-3 text-amber-300">{a.adminEmail}</td>
                            <td className="py-2 pr-3 font-mono-tabular text-white">{a.action}</td>
                            <td className="py-2 pr-3 text-slate-300 max-w-xs truncate">
                              {a.details}
                            </td>
                            <td className="py-2 font-mono-tabular text-slate-400">
                              {formatDateTime(a.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ORDER INSPECTOR MODAL */}
      <AdminOrderModal
        order={selectedOrder}
        proofUrl={proofUrl}
        adminRole={currentAdminRole}
        updating={updatingOrder}
        onClose={() => {
          if (proofUrl) URL.revokeObjectURL(proofUrl);
          setProofUrl(null);
          setSelectedOrder(null);
        }}
        onUpdateStatus={handleUpdateOrderStatus}
        onSaveNotes={handleSaveOrderNotes}
        onToggleArchive={handleToggleArchiveOrder}
        onRefundOrder={handleRefundOrderToWallet}
        onRequestDelete={handleRequestDeleteOrder}
      />

      {/* CUSTOMER PROFILE & HISTORY MODAL */}
      {inspectedCustomer && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-3xl bg-[#0a0c13] border border-amber-500/35 p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  {inspectedCustomer.fullName}
                </h3>
                <p className="text-xs text-slate-400">
                  {inspectedCustomer.email} · {inspectedCustomer.country} ·{' '}
                  {inspectedCustomer.occupation}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedCustomer(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-[#06080d] border border-slate-800 p-3">
                <p className="text-slate-400">Total Orders</p>
                <p className="font-mono-tabular text-base font-bold text-white">
                  {inspectedCustomer.orderCount}
                </p>
              </div>
              <div className="rounded-xl bg-[#06080d] border border-slate-800 p-3">
                <p className="text-slate-400">Completed Spend</p>
                <p className="font-mono-tabular text-base font-bold text-amber-300">
                  {formatNpr(inspectedCustomer.totalSpent)}
                </p>
              </div>
              <div className="rounded-xl bg-[#06080d] border border-slate-800 p-3">
                <p className="text-slate-400">Account Status</p>
                <p
                  className={`text-base font-bold ${
                    inspectedCustomer.status === 'suspended'
                      ? 'text-rose-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {inspectedCustomer.status === 'suspended' ? 'Suspended' : 'Active'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-amber-300">Order History</h4>
              {loadingCustomerOrders ? (
                <p className="text-xs text-slate-400">Loading order history...</p>
              ) : customerOrders.length === 0 ? (
                <p className="text-xs text-slate-400">This customer has not placed any orders yet.</p>
              ) : (
                <div className="space-y-2">
                  {customerOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="rounded-xl bg-[#06080d] border border-slate-800 p-3 flex items-center justify-between text-xs"
                    >
                      <div>
                        <p className="font-mono-tabular font-bold text-white">
                          {ord.orderCode} · {ord.gameName} ({ord.packageName})
                        </p>
                        <p className="text-slate-400">
                          UID: {ord.playerUid} · {formatDateTime(ord.createdAt)}
                        </p>
                      </div>
                      <div className="text-right space-y-1">
                        <p className="font-mono-tabular font-bold text-amber-300">
                          {formatNpr(ord.payableAmount)}
                        </p>
                        <StatusBadge status={ord.status} compact />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REUSABLE CONFIRMATION DIALOG */}
      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        danger={confirmState.danger}
        busy={confirmBusy}
        onConfirm={() => void executeConfirmed()}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false, action: null }))}
      />
    </div>
  );
}
