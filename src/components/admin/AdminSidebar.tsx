import {
  Activity,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Gift,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { AdminRole } from '../../shared/types.ts';

export type SuperAdminTab =
  | 'dashboard'
  | 'orders'
  | 'payments'
  | 'wallet'
  | 'customers'
  | 'products'
  | 'discounts'
  | 'analytics'
  | 'live'
  | 'notifications'
  | 'reports'
  | 'settings'
  | 'security';

interface AdminSidebarProps {
  activeTab: SuperAdminTab;
  onSelectTab: (tab: SuperAdminTab) => void;
  onLogout: () => void;
  unreadNotifications: number;
  pendingVerifications: number;
  pendingDeposits: number;
  adminRole: AdminRole;
  adminEmail: string;
}

export function AdminSidebar({
  activeTab,
  onSelectTab,
  onLogout,
  unreadNotifications,
  pendingVerifications,
  pendingDeposits,
  adminRole,
  adminEmail,
}: AdminSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const items: Array<{
    id: SuperAdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'orders', label: 'Orders', icon: ShoppingCart },
    { id: 'payments', label: 'Payment Verification', icon: ShieldCheck, badge: pendingVerifications },
    { id: 'wallet', label: 'Wallet Management', icon: Wallet, badge: pendingDeposits },
    { id: 'customers', label: 'Customers', icon: Users },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'discounts', label: 'Discounts', icon: Gift },
    { id: 'analytics', label: 'Revenue & Analytics', icon: BarChart3 },
    { id: 'live', label: 'Live Activity', icon: Activity },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
    { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
    { id: 'settings', label: 'Website Settings', icon: Settings },
    { id: 'security', label: 'Admin Security', icon: ShieldAlert },
  ];

  const handleSelect = (tab: SuperAdminTab) => {
    onSelectTab(tab);
    setMobileOpen(false);
  };

  const navContent = (
    <div className="flex flex-col h-full justify-between py-4 px-3">
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2 px-2">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/sulok-mark.svg"
                alt="SULOK Admin"
                className="w-8 h-8 rounded-lg border border-amber-400/40 bg-black shrink-0"
              />
              <div className="min-w-0">
                <p className="font-display text-xs font-bold text-amber-300 truncate">
                  SUPER ADMIN
                </p>
                <p className="text-[11px] text-slate-400 truncate">{adminEmail}</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-lg border border-amber-500/25 text-amber-300 hover:bg-amber-500/10"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="space-y-1">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-amber-500/25 via-amber-500/15 to-transparent border border-amber-400/50 text-amber-200 shadow-sm'
                    : 'text-slate-400 hover:text-amber-100 hover:bg-white/[0.03] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-300' : 'text-slate-400'}`} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!collapsed && item.badge !== undefined && item.badge > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-black font-mono-tabular text-[10px] font-bold">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="pt-4 border-t border-amber-500/20 space-y-2">
        {!collapsed && (
          <div className="px-3 py-1.5 text-[11px] text-slate-400">
            Role:{' '}
            <span className="text-amber-300 font-semibold">
              {adminRole === 'super_admin' ? 'Super Admin' : 'Staff Admin'}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-rose-300 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/30 transition-all"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Sidebar Bar */}
      <div className="lg:hidden flex items-center justify-between px-4 py-3 rounded-2xl bg-[#0a0c13] border border-amber-500/25 mb-4">
        <div className="flex items-center gap-2.5">
          <img
            src="/sulok-mark.svg"
            alt="SULOK Admin"
            className="w-7 h-7 rounded-md border border-amber-400/40 bg-black"
          />
          <span className="font-display text-sm font-bold text-amber-300">
            {items.find((i) => i.id === activeTab)?.label || 'Admin'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-xs font-semibold text-amber-200"
        >
          <Menu className="w-4 h-4" />
          <span>Menu</span>
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex">
          <div className="w-72 bg-[#090b11] border-r border-amber-500/25 h-full overflow-y-auto relative">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 p-1.5 rounded-lg text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            {navContent}
          </div>
          <div className="flex-1" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 rounded-2xl bg-[#090b11] border border-amber-500/25 transition-all duration-200 self-start sticky top-20 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {navContent}
      </aside>
    </>
  );
}
