export const OCCUPATION_OPTIONS = [
  'Student',
  'Business Owner',
  'Businessman / Businesswoman',
  'Teacher',
  'Government Employee',
  'Private Employee',
  'Freelancer',
  'Gamer',
  'Content Creator',
  'Other',
] as const;

export type Occupation = (typeof OCCUPATION_OPTIONS)[number];

export type OrderStatus = 'Pending' | 'Verified' | 'Processing' | 'Completed' | 'Rejected';

export type PaymentMethod = 'eSewa' | 'Wallet';

export type DepositStatus = 'Pending' | 'Approved' | 'Rejected';

export type WalletTransactionType =
  | 'Deposit'
  | 'Purchase'
  | 'Refund'
  | 'Admin Credit'
  | 'Admin Debit';

export type WalletTransactionStatus = 'Completed' | 'Pending' | 'Rejected';

export type ProductAvailability = 'in_stock' | 'out_of_stock' | 'limited';

export type AdminRole = 'super_admin' | 'staff_admin';

export type PageRoute =
  | 'home'
  | 'shop'
  | 'my-orders'
  | 'track'
  | 'profile'
  | 'support'
  | 'admin';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  age: number | null;
  country: string;
  phone: string;
  occupation: string;
  role: 'customer' | 'admin';
  adminRole?: AdminRole;
  status?: 'active' | 'suspended';
  avatarUrl: string | null;
  profileComplete: boolean;
  createdAt: string;
}

export interface GameCategory {
  id: number;
  slug: string;
  name: string;
  currencyName: string;
  tagline: string;
  bannerUrl: string;
  requiresServer: boolean;
  requiresPlayerName: boolean;
  uidLabel: string;
  active: boolean;
  sortOrder: number;
}

export interface Product {
  id: number;
  categorySlug: string;
  name: string;
  amountLabel: string;
  description: string;
  imageUrl: string;
  availability: ProductAvailability;
  priceNpr: number;
  badge: string | null;
  discountEligible: boolean;
  active: boolean;
  sortOrder: number;
}

export interface WebsiteSettings {
  siteName: string;
  tagline: string;
  logoUrl: string;
  heroBannerUrl: string;
  announcement: string;
  esewaQrUrl: string;
  esewaEnabled: boolean;
  paymentInstructions: string;
  contactEmail: string;
  whatsappNumber: string;
  whatsappUrl: string;
  facebookUrl: string;
  tiktokUrl: string;
  supportInfo: string;
  maintenanceMode: boolean;
  maintenanceMessage: string;
}

export interface DiscountSettings {
  enabled: boolean;
  minAmount: number;
  maxAmount: number;
}

export interface OrderRecord {
  id: number;
  orderCode: string;
  userId: number | null;
  categorySlug: string;
  gameName: string;
  productId: number;
  packageName: string;
  playerUid: string;
  playerName: string | null;
  serverRegion: string | null;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  originalAmount: number;
  discountAmount: number;
  payableAmount: number;
  paymentMethod: PaymentMethod;
  refunded: boolean;
  status: OrderStatus;
  archived: boolean;
  adminNotes: string;
  transactionRef: string;
  screenshotUrl: string;
  paymentStatus: string;
  rejectionReason: string;
  verifiedBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicRecentOrder {
  maskedOrderCode: string;
  gameName: string;
  packageName: string;
  status: OrderStatus;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  orderCode: string | null;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  isRead: boolean;
  createdAt: string;
}

export interface AdminNotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  orderCode: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface CustomerWallet {
  id: number;
  userId: number;
  availableBalance: number;
  totalDeposits: number;
  totalSpending: number;
  pendingDepositsAmount: number;
  pendingDepositsCount: number;
  updatedAt: string;
}

export interface DepositRequest {
  id: number;
  depositCode: string;
  userId: number;
  userName: string;
  userEmail: string;
  amountNpr: number;
  transactionRef: string;
  screenshotUrl: string;
  status: DepositStatus;
  rejectionReason: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTransaction {
  id: number;
  txCode: string;
  walletId: number;
  userId: number;
  userName?: string;
  userEmail?: string;
  type: WalletTransactionType;
  amountNpr: number;
  previousBalance: number;
  newBalance: number;
  status: WalletTransactionStatus;
  referenceId: string;
  reason: string;
  adminEmail: string | null;
  createdAt: string;
}

export interface RefundRecord {
  id: number;
  refundCode: string;
  orderId: number;
  orderCode: string;
  userId: number;
  amountNpr: number;
  reason: string;
  adminEmail: string;
  walletTxCode: string;
  createdAt: string;
}

export interface AdminWalletSummary {
  totalLiabilityNpr: number;
  totalDepositsApprovedNpr: number;
  pendingDepositsCount: number;
  pendingDepositsNpr: number;
  totalRefundsNpr: number;
  activeWalletsCount: number;
}

export interface AdminWalletCustomerRow {
  userId: number;
  fullName: string;
  email: string;
  accountStatus: 'active' | 'suspended';
  availableBalance: number;
  totalDeposits: number;
  totalSpending: number;
  pendingDepositsCount: number;
  updatedAt: string;
}

export interface DiscountLog {
  id: number;
  orderCode: string;
  productName: string;
  originalPrice: number;
  discountAmount: number;
  finalPrice: number;
  customerEmail: string;
  createdAt: string;
}

export interface EmailLog {
  id: number;
  orderCode: string;
  recipient: string;
  subject: string;
  eventType: string;
  status: 'sent' | 'logged_unconfigured' | 'failed';
  errorMessage: string | null;
  createdAt: string;
}

export interface AdminOverview {
  totalRevenueNpr: number;
  todayRevenueNpr: number;
  monthlyRevenueNpr: number;
  totalOrders: number;
  pendingOrders: number;
  verifiedOrders: number;
  processingOrders: number;
  completedOrders: number;
  rejectedOrders: number;
  totalCustomers: number;
  newCustomersCount: number;
  totalProducts: number;
  activeProducts: number;
  totalSalesNpr: number;
  totalDiscountsNpr: number;
  discountedOrdersCount: number;
  unreadAdminNotifications: number;
  pendingDeposits?: number;
  totalWalletLiabilityNpr?: number;
  smtpConfigured: boolean;
}

export interface AnalyticsSummary {
  totalRevenueNpr: number;
  dailyRevenueNpr: number;
  weeklyRevenueNpr: number;
  monthlyRevenueNpr: number;
  yearlyRevenueNpr: number;
  completedOrderRevenueNpr: number;
  pendingPaymentAmountNpr: number;
  totalDiscountsNpr: number;
  mostPopularGame: string;
  mostPurchasedPackage: string;
  averageOrderValueNpr: number;
  completedCount: number;
  salesSeries: Array<{
    date: string;
    revenue: number;
    orders: number;
  }>;
  gameBreakdown: Array<{
    gameName: string;
    revenue: number;
    orders: number;
  }>;
}

export interface CustomerSummary extends UserProfile {
  status: 'active' | 'suspended';
  orderCount: number;
  totalSpent: number;
  latestOrderCode: string | null;
  latestOrderAt: string | null;
}

export interface AdminAccountSummary {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
  active: boolean;
  hasPasscode: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminLoginLog {
  id: number;
  adminEmail: string;
  adminRole: string;
  method: string;
  ipAddress: string;
  status: string;
  createdAt: string;
}

export interface AdminActivityLog {
  id: number;
  adminEmail: string;
  adminRole: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}
