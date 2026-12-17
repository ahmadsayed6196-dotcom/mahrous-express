import React, { useEffect, useState } from 'react';
import {
  Zap,
  LayoutDashboard,
  Package,
  Store,
  Truck,
  MapPin,
  Wallet,
  Search,
  LogOut,
  Menu,
  X,
  ClipboardCheck,
  ScanBarcode,
  Smartphone,
} from 'lucide-react';
import { apiRequest, getToken, setToken, ROLE_LABELS } from './lib/api';
import LoginPage from './pages/LoginPage';
import PublicTrackPage from './pages/PublicTrackPage';
import DashboardPage from './pages/DashboardPage';
import ShipmentsPage from './pages/ShipmentsPage';
import CourierPortalPage from './pages/CourierPortalPage';
import CourierAppShell from './pages/CourierAppShell';
import MerchantsPage from './pages/MerchantsPage';
import CouriersPage from './pages/CouriersPage';
import ZonesPage from './pages/ZonesPage';
import FinancePage from './pages/FinancePage';
import BarcodeSettingsPage from './pages/BarcodeSettingsPage';
import ShipmentModal from './components/ShipmentModal';
import ExcelImportModal from './components/ExcelImportModal';
import ShipmentDrawer from './components/ShipmentDrawer';
import WaybillModal from './components/WaybillModal';

export default function App() {
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [publicTrackMode, setPublicTrackMode] = useState(
    () => window.location.pathname.startsWith('/track')
  );
  const [courierMobileMode, setCourierMobileMode] = useState(true);
  const [activePage, setActivePage] = useState('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [zones, setZones] = useState([]);
  const [merchants, setMerchants] = useState([]);
  const [couriers, setCouriers] = useState([]);
  const [settings, setSettings] = useState({});

  const [createOpen, setCreateOpen] = useState(false);
  const [excelImportOpen, setExcelImportOpen] = useState(false);
  const [selectedShipmentId, setSelectedShipmentId] = useState(null);
  const [waybillList, setWaybillList] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    apiRequest('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        if (res.user.role === 'courier') {
          setCourierMobileMode(true);
          setActivePage('courier-portal');
        }
      })
      .catch(() => setToken(''))
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (!user) return;
    apiRequest('/api/settings')
      .then((r) => setSettings(r.settings || {}))
      .catch(() => {});
    apiRequest('/api/zones')
      .then((r) => setZones(r.zones || []))
      .catch(() => {});
    if (user.role === 'admin') {
      apiRequest('/api/merchants')
        .then((r) => setMerchants(r.merchants || []))
        .catch(() => {});
      apiRequest('/api/couriers')
        .then((r) => setCouriers(r.couriers || []))
        .catch(() => {});
    }
  }, [user, refreshKey]);

  async function openWaybill(shipmentOrId) {
    if (typeof shipmentOrId === 'object' && shipmentOrId?.tracking_number) {
      setWaybillList([shipmentOrId]);
      return;
    }
    const res = await apiRequest(`/api/shipments/${shipmentOrId}`);
    setWaybillList([res.shipment]);
  }

  function handleLogin(loggedUser) {
    setUser(loggedUser);
    setPublicTrackMode(false);
    if (loggedUser.role === 'courier') {
      setCourierMobileMode(true);
      setActivePage('courier-portal');
    } else {
      setActivePage('dashboard');
    }
  }

  function handleLogout() {
    setToken('');
    setUser(null);
    setActivePage('dashboard');
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080a0f] text-slate-100">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#11151e] px-6 py-4 shadow-2xl">
          <Zap className="h-6 w-6 animate-pulse text-amber-400" />
          <span className="text-sm font-bold">جاري تشغيل نظام محروس إكسبرس...</span>
        </div>
      </div>
    );
  }

  if (publicTrackMode) {
    return (
      <PublicTrackPage
        isLoggedIn={Boolean(user)}
        onBack={() => setPublicTrackMode(false)}
      />
    );
  }

  if (!user) {
    return (
      <LoginPage
        onLogin={handleLogin}
        onOpenPublicTrack={() => setPublicTrackMode(true)}
      />
    );
  }

  if (user.role === 'courier' && courierMobileMode) {
    return (
      <CourierAppShell
        user={user}
        onLogout={handleLogout}
        onSwitchToDesktop={() => setCourierMobileMode(false)}
      />
    );
  }

  const navItems = [
    { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard, roles: ['admin', 'merchant', 'courier'] },
    { id: 'courier-portal', label: 'خط السير', icon: ClipboardCheck, roles: ['courier'] },
    { id: 'shipments', label: 'الشحنات', icon: Package, roles: ['admin', 'merchant', 'courier'] },
    { id: 'merchants', label: 'التجار', icon: Store, roles: ['admin'] },
    { id: 'couriers', label: 'المناديب', icon: Truck, roles: ['admin'] },
    { id: 'zones', label: 'المحافظات', icon: MapPin, roles: ['admin'] },
    { id: 'finance', label: 'المالية COD', icon: Wallet, roles: ['admin', 'merchant', 'courier'] },
    { id: 'barcode-settings', label: 'الباركود', icon: ScanBarcode, roles: ['admin'] },
  ].filter((item) => item.roles.includes(user.role));

  return (
    <div className="min-h-screen flex flex-col">
      {/* Full-Width Luxury Floating Glass Top Navbar (NO Sidebar) */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0b0e17]/88 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 h-16">
          {/* Right: Brand Identity */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden rounded-xl border border-white/10 bg-white/5 p-2 text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={() => setActivePage('dashboard')}
              className="flex items-center gap-2.5 text-right cursor-pointer"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-lg shadow-amber-500/20">
                <Zap className="h-5 w-5 fill-current" />
              </div>
              <div className="hidden sm:block">
                <div className="text-base font-black tracking-tight text-white leading-tight">
                  {settings.company_name || 'محروس إكسبرس'}
                </div>
                <div className="text-[10px] font-bold text-teal-400">{ROLE_LABELS[user.role]}</div>
              </div>
            </button>
          </div>

          {/* Center: Sleek Horizontal Navigation Pills */}
          <nav className="hidden lg:flex items-center gap-1 rounded-2xl border border-white/8 bg-[#121724]/90 p-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActivePage(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-gradient-to-l from-amber-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Left: Quick Actions + User Badge */}
          <div className="flex items-center gap-2 shrink-0">
            {user.role === 'courier' && (
              <button
                onClick={() => setCourierMobileMode(true)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/20 transition cursor-pointer"
              >
                <Smartphone className="h-3.5 w-3.5" />
                تطبيق الموبايل
              </button>
            )}

            <button
              onClick={() => setPublicTrackMode(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/25 bg-teal-400/10 px-3 py-2 text-xs font-bold text-teal-300 hover:bg-teal-400/20 transition cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">تتبع شحنة</span>
            </button>

            <div className="hidden md:flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-teal-400/25 to-amber-400/25 text-xs font-black text-amber-300 border border-white/10">
                {(user.role === 'merchant' ? user.store_name || user.name : user.name)?.slice(0, 1)}
              </div>
              <div className="leading-tight">
                <div className="text-xs font-bold text-white max-w-[130px] truncate">
                  {user.role === 'merchant' ? user.store_name || user.name : user.name}
                </div>
                <div className="text-[10px] text-slate-400">{ROLE_LABELS[user.role]}</div>
              </div>
            </div>

            <button
              onClick={handleLogout}
              title="تسجيل الخروج"
              className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300 transition cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden bg-black/75 backdrop-blur-xs">
          <div className="flex w-72 flex-col bg-[#0d111a] border-l border-white/10 text-white p-4">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-amber-400 fill-current" />
                <span className="font-black">{settings.company_name || 'محروس إكسبرس'}</span>
              </div>
              <button onClick={() => setMobileNavOpen(false)} className="p-1.5 text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 space-y-1.5 py-4 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActivePage(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold ${
                      activePage === item.id
                        ? 'bg-gradient-to-l from-amber-400 to-amber-500 text-slate-950'
                        : 'text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
              <button
                onClick={() => {
                  setMobileNavOpen(false);
                  setPublicTrackMode(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold text-teal-300 hover:bg-white/5"
              >
                <Search className="h-4 w-4" />
                صفحة التتبع العامة
              </button>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 py-2.5 text-xs font-bold text-rose-300"
            >
              <LogOut className="h-4 w-4" />
              تسجيل الخروج
            </button>
          </div>
          <div className="flex-1" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Full-Width Main Content Workspace */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
        {activePage === 'dashboard' && (
          <DashboardPage
            user={user}
            refreshKey={refreshKey}
            onOpenCreate={() => setCreateOpen(true)}
            onSelectShipment={(id) => setSelectedShipmentId(id)}
            onPrintWaybill={(id) => openWaybill(id)}
            onNavigate={(page) => setActivePage(page)}
          />
        )}

        {activePage === 'shipments' && (
          <ShipmentsPage
            user={user}
            zones={zones}
            couriers={couriers}
            refreshKey={refreshKey}
            onOpenCreate={() => setCreateOpen(true)}
            onOpenExcelImport={() => setExcelImportOpen(true)}
            onSelectShipment={(id) => setSelectedShipmentId(id)}
            onPrintWaybill={(id) => openWaybill(id)}
            onBulkPrintWaybills={(list) => setWaybillList(list)}
            onDataChanged={bumpRefresh}
          />
        )}

        {activePage === 'courier-portal' && (
          <CourierPortalPage
            refreshKey={refreshKey}
            onSelectShipment={(id) => setSelectedShipmentId(id)}
            onDataChanged={bumpRefresh}
          />
        )}

        {activePage === 'merchants' && user.role === 'admin' && (
          <MerchantsPage zones={zones} onDataChanged={bumpRefresh} />
        )}

        {activePage === 'couriers' && user.role === 'admin' && (
          <CouriersPage zones={zones} onDataChanged={bumpRefresh} />
        )}

        {activePage === 'zones' && user.role === 'admin' && (
          <ZonesPage onDataChanged={bumpRefresh} />
        )}

        {activePage === 'finance' && (
          <FinancePage user={user} refreshKey={refreshKey} onDataChanged={bumpRefresh} />
        )}

        {activePage === 'barcode-settings' && user.role === 'admin' && (
          <BarcodeSettingsPage
            settings={settings}
            onSaved={(newSettings) => setSettings(newSettings)}
            onSelectShipment={(id) => setSelectedShipmentId(id)}
          />
        )}
      </main>

      {/* Global Modals */}
      <ShipmentModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        user={user}
        zones={zones}
        merchants={merchants}
        couriers={couriers}
        onCreated={(newShipment) => {
          bumpRefresh();
          setWaybillList([newShipment]);
        }}
      />

      <ExcelImportModal
        open={excelImportOpen}
        onClose={() => setExcelImportOpen(false)}
        user={user}
        zones={zones}
        merchants={merchants}
        couriers={couriers}
        onImported={() => bumpRefresh()}
        onBulkPrint={(list) => setWaybillList(list)}
      />

      <ShipmentDrawer
        shipmentId={selectedShipmentId}
        onClose={() => setSelectedShipmentId(null)}
        user={user}
        couriers={couriers}
        onUpdated={bumpRefresh}
        onPrintWaybill={(s) => setWaybillList([s])}
      />

      <WaybillModal
        shipments={waybillList}
        settings={settings}
        onClose={() => setWaybillList([])}
      />
    </div>
  );
}
