import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Factory,
  FileText,
  LayoutDashboard,
  LogOut,
  Search,
  Settings,
  ShoppingBag,
  Users,
  UserCog,
} from 'lucide-react';
import type { Order } from '@mms/shared-types';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ToastProvider } from '@/contexts/ToastContext';
import { isFirebaseConfigured } from '@/lib/firebase';
import { useRealtimeData } from '@/hooks/useRealtimeData';
import { Button, Input, Label, Skeleton } from '@/components/ui/primitives';
import { AdminDashboardView } from '@/components/admin/AdminDashboardView';
import { AdminOrdersView, type OrderTabKey } from '@/components/admin/AdminOrdersView';
import { AdminCustomersView } from '@/components/admin/AdminCustomersView';
import { AdminProductsView } from '@/components/admin/AdminProductsView';
import { AdminDigitalCatalogueView } from '@/components/admin/AdminDigitalCatalogueView';
import { AdminWorkersView } from '@/components/admin/AdminWorkersView';
import { AdminProductionView } from '@/components/admin/AdminProductionView';
import { AdminInventoryView } from '@/components/admin/AdminInventoryView';
import { AdminAnalyticsExportsView } from '@/components/admin/AdminAnalyticsExportsView';
import { WorkerDashboardView } from '@/components/worker/WorkerDashboardView';
import { CreateOrderModal } from '@/components/orders/CreateOrderModal';
import { OrderDetailPanel } from '@/components/orders/OrderDetailPanel';
import { StandalonePublicCataloguePage } from '@/components/catalogue/PublicCataloguePage';

type AdminModule =
  | 'dashboard'
  | 'all_orders'
  | 'customers'
  | 'products'
  | 'digital_catalogue'
  | 'workers'
  | 'production'
  | 'inventory'
  | 'analytics_reports'
  | 'documents'
  | 'settings';

class ModuleErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          <p className="font-bold">Module Render Error</p>
          <p className="mt-1 text-xs">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-3 rounded bg-red-700 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#2454D6] text-xs font-bold tracking-tight text-white shadow-sm">
        EM
      </div>
      {!compact && (
        <div className="min-w-0">
          <p className="truncate text-xs font-bold tracking-wider text-[#172554]">
            EXCELLENT CREATION
          </p>
          <p className="truncate text-[10px] font-medium text-slate-500">
            Manufacturing &amp; Wholesale
          </p>
        </div>
      )}
    </div>
  );
}

function LoginScreen() {
  const { login, error } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    try {
      await login(email, password);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 space-y-3">
          <BrandMark />
          <div>
            <h1 className="text-xl font-bold text-slate-900">Sign in to EXCELLENT CREATION</h1>
            <p className="mt-1 text-xs text-slate-500">
              Role-based access automatically loads Admin Mode or Factory Worker Mode.
            </p>
          </div>
        </div>

        {!isFirebaseConfigured && import.meta.env.VITE_USE_FIREBASE_EMULATORS !== 'true' && (
          <div className="mb-5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Firebase Configuration Required:</strong> Add your project keys to{' '}
            <code className="font-mono">apps/desktop/.env</code>.
          </div>
        )}

        {(error || localError) && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error || localError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label>Work Email</Label>
            <Input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@excellent.com"
            />
          </div>
          <div>
            <Label>Password</Label>
            <Input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
          <Button type="submit" className="w-full" size="lg" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </Button>
        </form>
      </div>
    </div>
  );
}

function DesktopShell() {
  const { profile, loading: authLoading, logout } = useAuth();
  const data = useRealtimeData(profile);
  const [activeModule, setActiveModule] = useState<AdminModule>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('em_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [productionDeptFilter, setProductionDeptFilter] = useState<string>('ALL');
  const [ordersInitialTab, setOrdersInitialTab] = useState<OrderTabKey>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [notifOpen, setNotifOpen] = useState(false);

  const unreadNotifications = useMemo(
    () => data.notifications.filter((n) => !n.read),
    [data.notifications]
  );

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('em_sidebar_collapsed', String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return null;
    return {
      orders: data.orders
        .filter((o) =>
          `${o.orderNumber} ${o.customerName} ${o.customerBusinessName || ''}`
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 4),
      customers: data.customers
        .filter((c) =>
          `${c.name} ${c.businessName || ''} ${c.phone}`.toLowerCase().includes(q)
        )
        .slice(0, 4),
      products: data.products
        .filter((p) => `${p.name} ${p.sku} ${p.categoryName}`.toLowerCase().includes(q))
        .slice(0, 4),
      workers: data.workers
        .filter((w) =>
          `${w.displayName || ''} ${w.email || ''} ${w.departmentName || ''}`
            .toLowerCase()
            .includes(q)
        )
        .slice(0, 4),
    };
  }, [globalSearch, data.orders, data.customers, data.products, data.workers]);

  const isPublicCatalogueRoute =
    typeof window !== 'undefined' &&
    (window.location.search.includes('catalogue=1') ||
      window.location.hash.includes('catalogue'));

  if (isPublicCatalogueRoute) {
    return <StandalonePublicCataloguePage />;
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC]">
        <div className="w-72 space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <BrandMark />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (!profile) {
    return <LoginScreen />;
  }

  // Worker Mode: strict separation from Admin Mode
  if (profile.role === 'worker') {
    return (
      <WorkerDashboardView
        profile={profile}
        orders={data.orders}
        departments={data.departments}
        productionHistory={data.productionHistory}
        onLogout={logout}
      />
    );
  }

  const sidebarGroups: {
    group: string;
    items: {
      id: AdminModule;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    }[];
  }[] = [
    {
      group: 'MAIN',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'all_orders', label: 'Orders', icon: ShoppingBag },
        { id: 'customers', label: 'Customers', icon: Users },
        { id: 'products', label: 'Products', icon: ClipboardList },
      ],
    },
    {
      group: 'MANUFACTURING',
      items: [
        { id: 'production', label: 'Production Management', icon: Factory },
        { id: 'workers', label: 'Workers', icon: UserCog },
        { id: 'inventory', label: 'Inventory', icon: Boxes },
      ],
    },
    {
      group: 'BUSINESS',
      items: [
        { id: 'digital_catalogue', label: 'Digital Catalogue', icon: BookOpen },
        { id: 'analytics_reports', label: 'Analytics & Reports', icon: BarChart3 },
        { id: 'documents', label: 'Receipt & Document Centre', icon: FileText },
      ],
    },
    {
      group: 'CONFIGURATION',
      items: [{ id: 'settings', label: 'Settings', icon: Settings }],
    },
  ];

  const liveSelectedOrder = selectedOrder
    ? data.orders.find((o) => o.id === selectedOrder.id) ?? selectedOrder
    : null;

  return (
    <div className="flex h-screen overflow-hidden bg-[#F5F7FB]">
      {/* Collapsible Left Sidebar */}
      <aside
        className={`no-print flex h-screen shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-150 ${
          sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2.5">
          <BrandMark compact={sidebarCollapsed} />
          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 px-2 py-1.5 space-y-1.5 overflow-hidden">
          {sidebarGroups.map((grp) => {
            const isGroupCollapsed = Boolean(collapsedGroups[grp.group]);
            return (
              <div key={grp.group} className="space-y-0.5">
                {!sidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [grp.group]: !prev[grp.group],
                      }))
                    }
                    className="flex w-full items-center justify-between px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600"
                  >
                    <span>{grp.group}</span>
                    <span>{isGroupCollapsed ? '+' : '−'}</span>
                  </button>
                )}
                {(!isGroupCollapsed || sidebarCollapsed) &&
                  grp.items.map((item) => {
                    const Icon = item.icon;
                    const active = activeModule === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={item.label}
                        onClick={() => {
                          setActiveModule(item.id);
                          setSelectedOrder(null);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-[#EFF4FF] text-[#2454D6] border-l-2 border-[#2454D6]'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        } ${sidebarCollapsed ? 'justify-center px-0 py-1.5' : ''}`}
                      >
                        <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#2454D6]' : ''}`} />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </button>
                    );
                  })}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-2 space-y-1.5">
          {!sidebarCollapsed && (
            <div className="px-1.5">
              <p className="truncate text-xs font-semibold text-[#172554]">{profile.displayName}</p>
              <p className="text-[11px] capitalize text-slate-500">{profile.role} Mode</p>
            </div>
          )}
          <Button
            variant="outline"
            size="sm"
            className="w-full border-red-200 text-[#DC2626] hover:bg-red-50 hover:text-[#B91C1C]"
            onClick={logout}
            title="Sign Out"
          >
            <LogOut className="h-3.5 w-3.5 text-[#DC2626]" />
            {!sidebarCollapsed && 'Sign Out'}
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Top Categorized Search & Action Bar */}
        <header className="no-print relative flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-2.5">
          <div className="relative w-full max-w-lg">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search orders, customers, products, workers..."
              value={globalSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setGlobalSearch(e.target.value)}
            />

            {searchFocused && searchResults && (
              <div className="absolute left-0 right-0 top-11 z-40 max-h-96 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-xl text-xs">
                {searchResults.orders.length === 0 &&
                searchResults.customers.length === 0 &&
                searchResults.products.length === 0 &&
                searchResults.workers.length === 0 ? (
                  <p className="p-3 text-center text-slate-400">No matching records</p>
                ) : (
                  <div className="space-y-2">
                    {searchResults.orders.length > 0 && (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">
                          Orders
                        </p>
                        {searchResults.orders.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onMouseDown={() => {
                              setSelectedOrder(o);
                              setGlobalSearch('');
                            }}
                            className="flex w-full justify-between rounded px-2 py-1.5 text-left hover:bg-slate-50"
                          >
                            <span className="font-semibold text-blue-700">{o.orderNumber}</span>
                            <span className="text-slate-600">{o.customerName}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.customers.length > 0 && (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">
                          Customers
                        </p>
                        {searchResults.customers.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={() => setActiveModule('customers')}
                            className="flex w-full justify-between rounded px-2 py-1.5 text-left hover:bg-slate-50"
                          >
                            <span className="font-medium text-slate-900">
                              {c.businessName || c.name}
                            </span>
                            <span className="text-slate-500">{c.phone}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.products.length > 0 && (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">
                          Products
                        </p>
                        {searchResults.products.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onMouseDown={() => setActiveModule('products')}
                            className="flex w-full justify-between rounded px-2 py-1.5 text-left hover:bg-slate-50"
                          >
                            <span className="font-medium text-slate-900">{p.name}</span>
                            <span className="text-slate-500">{p.sku}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.workers.length > 0 && (
                      <div>
                        <p className="px-2 py-1 text-[10px] font-bold uppercase text-slate-400">
                          Workers
                        </p>
                        {searchResults.workers.map((w) => (
                          <button
                            key={w.uid}
                            type="button"
                            onMouseDown={() => setActiveModule('workers')}
                            className="flex w-full justify-between rounded px-2 py-1.5 text-left hover:bg-slate-50"
                          >
                            <span className="font-medium text-slate-900">{w.displayName}</span>
                            <span className="text-slate-500">{w.departmentName || w.role}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="relative flex items-center gap-3">
            <button
              type="button"
              onClick={() => setNotifOpen((p) => !p)}
              className="relative rounded-md border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
              title="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifications.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[9px] font-bold text-white">
                  {unreadNotifications.length}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-11 z-40 w-80 rounded-lg border border-slate-200 bg-white p-3 shadow-xl text-xs">
                <p className="font-semibold text-slate-900">
                  Notifications ({data.notifications.length})
                </p>
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                  {data.notifications.length === 0 ? (
                    <p className="py-4 text-center text-slate-400">No notifications</p>
                  ) : (
                    data.notifications.slice(0, 8).map((n) => (
                      <div key={n.id} className="rounded bg-slate-50 p-2">
                        <p className="font-semibold text-slate-800">{n.title}</p>
                        <p className="text-slate-600">{n.body}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="hidden sm:flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs">
              <span className="font-semibold text-[#172554]">{profile.displayName}</span>
              <span className="text-[10px] uppercase text-[#2454D6] font-bold">{profile.role}</span>
            </div>

            <Button size="sm" onClick={() => setCreateOrderOpen(true)}>
              + New Order
            </Button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-6">
          <ModuleErrorBoundary key={activeModule}>
            {activeModule === 'dashboard' && (
              <AdminDashboardView
                orders={data.orders}
                departments={data.departments}
                payments={data.payments}
                expenses={data.expenses}
                settings={data.settings}
                onSelectOrder={setSelectedOrder}
                onOpenDepartmentProduction={(deptId) => {
                  setProductionDeptFilter(deptId);
                  setActiveModule('production');
                }}
                onOpenAllOrders={(tabKey = 'all') => {
                  setOrdersInitialTab(tabKey);
                  setActiveModule('all_orders');
                }}
              />
            )}

            {activeModule === 'all_orders' && (
              <AdminOrdersView
                orders={data.orders}
                departments={data.departments}
                workers={data.workers}
                settings={data.settings}
                globalSearch={globalSearch}
                initialTab={ordersInitialTab}
                onSelectOrder={setSelectedOrder}
                onOpenCreate={() => setCreateOrderOpen(true)}
              />
            )}

            {activeModule === 'customers' && (
              <AdminCustomersView
                customers={data.customers}
                orders={data.orders}
                settings={data.settings}
                globalSearch={globalSearch}
              />
            )}

            {activeModule === 'products' && (
              <AdminProductsView
                products={data.products}
                categories={data.categories}
                settings={data.settings}
                globalSearch={globalSearch}
              />
            )}

            {activeModule === 'digital_catalogue' && (
              <AdminDigitalCatalogueView
                products={data.products}
                categories={data.categories}
                enquiries={data.enquiries}
                settings={data.settings}
                globalSearch={globalSearch}
              />
            )}

            {activeModule === 'workers' && (
              <AdminWorkersView
                workers={data.workers}
                departments={data.departments}
                orders={data.orders}
              />
            )}

            {activeModule === 'production' && (
              <AdminProductionView
                orders={data.orders}
                departments={data.departments}
                workers={data.workers}
                productionHistory={data.productionHistory}
                initialDepartmentFilter={productionDeptFilter}
                onSelectOrder={setSelectedOrder}
              />
            )}

            {activeModule === 'inventory' && (
              <AdminInventoryView
                inventory={data.inventory}
                transactions={data.inventoryTransactions}
                suppliers={data.suppliers}
                settings={data.settings}
              />
            )}

            {(activeModule === 'analytics_reports' ||
              activeModule === 'documents' ||
              activeModule === 'settings') && (
              <AdminAnalyticsExportsView
                mode={activeModule}
                orders={data.orders}
                customers={data.customers}
                payments={data.payments}
                expenses={data.expenses}
                workers={data.workers}
                departments={data.departments}
                inventory={data.inventory}
                inventoryTransactions={data.inventoryTransactions}
                productionHistory={data.productionHistory}
                receipts={data.receipts}
                settings={data.settings}
                onSelectOrder={setSelectedOrder}
              />
            )}
          </ModuleErrorBoundary>
        </main>
      </div>

      <CreateOrderModal
        open={createOrderOpen}
        onClose={() => setCreateOrderOpen(false)}
        customers={data.customers}
        products={data.products}
        departments={data.departments}
        workers={data.workers}
        settings={data.settings}
      />

      {/* Responsive Right-Side Order Detail Drawer */}
      {liveSelectedOrder && (
        <div className="no-print fixed inset-0 z-50 flex justify-end bg-slate-900/40">
          <div className="h-full w-full max-w-4xl overflow-y-auto border-l border-slate-200 bg-white p-6 shadow-2xl">
            <OrderDetailPanel
              order={liveSelectedOrder}
              history={data.productionHistory}
              payments={data.payments}
              departments={data.departments}
              workers={data.workers}
              settings={data.settings}
              onClose={() => setSelectedOrder(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <DesktopShell />
      </AuthProvider>
    </ToastProvider>
  );
}
