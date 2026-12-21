import React, { useEffect, useState } from 'react';
import {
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
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import { apiRequest, detectPortalMode, getToken, setToken, ROLE_LABELS } from './lib/api';
import LoginPage from './pages/LoginPage';
import PublicTrackPage from './pages/PublicTrackPage';
import DashboardPage from './pages/DashboardPage';
import ShipmentsPage from './pages/ShipmentsPage';
import CourierPortalPage from './pages/CourierPortalPage';
import CourierAppShell from './pages/CourierAppShell';
import MerchantAppShell from './pages/MerchantAppShell';
import AdminAppShell from './pages/AdminAppShell';
import { ShipmentPanel } from './pages/AdminShipments';
import MerchantsPage from './pages/MerchantsPage';
import CouriersPage from './pages/CouriersPage';
import ZonesPage from './pages/ZonesPage';
import FinancePage from './pages/FinancePage';
import BarcodeSettingsPage from './pages/BarcodeSettingsPage';
import AdminsPage from './pages/AdminsPage';
import DispatchPage from './pages/DispatchPage';
import SecurityPage from './pages/SecurityPage';
import ShipmentModal from './components/ShipmentModal';
import ExcelImportModal from './components/ExcelImportModal';
import ShipmentDrawer from './components/ShipmentDrawer';
import WaybillModal from './components/WaybillModal';
import ForcePasswordChange from './components/ForcePasswordChange';
import TwoFactorSetup from './components/TwoFactorSetup';
import { unsubscribePush } from './components/NotificationsPrompt';
import BrandMark from './components/BrandMark';

export default function App() {
  const [portalMode, setPortalMode] = useState(() => {
    const m = detectPortalMode();
    return m === 'track' ? 'admin' : m;
  });
  const [publicTrackMode, setPublicTrackMode] = useState(() => detectPortalMode() === 'track');
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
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

  // Sync browser URL, page title, and PWA manifest per separate app (/courier, /merchant, /)
  useEffect(() => {
    const manifestLink = document.querySelector('link[rel="manifest"]');
    if (portalMode === 'courier') {
      document.title = 'A&A للمناديب | تطبيق مناديب الشحن';
      if (manifestLink) manifestLink.setAttribute('href', '/manifest-courier.json');
    } else if (portalMode === 'merchant') {
      document.title = 'A&A للتاجر | تطبيق التجار والمتاجر';
      if (manifestLink) manifestLink.setAttribute('href', '/manifest-merchant.json');
    } else {
      document.title = 'A&A للشحن | لوحة إدارة شركة الشحن';
      if (manifestLink) manifestLink.setAttribute('href', '/manifest.json');
    }
  }, [portalMode]);

  // Restore session isolated per portal app
  useEffect(() => {
    let alive = true;
    const token = getToken(portalMode);
    if (!token) {
      setUser(null);
      setAuthChecked(true);
      return;
    }
    const userKey = `aa_shipping_user_${portalMode}`;
    const enter = (u) => {
      setUser(u);
      if (u.role === 'courier') setActivePage('courier-portal');
    };
    apiRequest('/api/auth/me', { portal: portalMode })
      .then((res) => {
        if (!alive) return;
        localStorage.setItem(userKey, JSON.stringify(res.user));
        enter(res.user);
      })
      .catch((err) => {
        // no answer from the server (offline): keep the session and open with the last known account
        const cached = !err.status && JSON.parse(localStorage.getItem(userKey) || 'null');
        if (cached && alive) return enter(cached);
        setToken('', portalMode);
        localStorage.removeItem(userKey);
      })
      .finally(() => alive && setAuthChecked(true));
    return () => {
      alive = false;
    };
  }, [portalMode]);

  // Load reference data & barcode settings when user logs in
  useEffect(() => {
    if (!user) return;
    apiRequest('/api/settings', { portal: portalMode })
      .then((r) => setSettings(r.settings || {}))
      .catch(() => {});
    apiRequest('/api/zones', { portal: portalMode })
      .then((r) => setZones(r.zones || []))
      .catch(() => {});
    if (user.role === 'admin') {
      apiRequest('/api/merchants', { portal: portalMode })
        .then((r) => setMerchants(r.merchants || []))
        .catch(() => {});
      apiRequest('/api/couriers', { portal: portalMode })
        .then((r) => setCouriers(r.couriers || []))
        .catch(() => {});
    }
  }, [user, portalMode, refreshKey]);

  async function openWaybill(shipmentOrId) {
    if (typeof shipmentOrId === 'object' && shipmentOrId?.tracking_number) {
      setWaybillList([shipmentOrId]);
      return;
    }
    const res = await apiRequest(`/api/shipments/${shipmentOrId}`, { portal: portalMode });
    setWaybillList([res.shipment]);
  }

  function handleLogin(loggedUser) {
    setUser(loggedUser);
    localStorage.setItem(`aa_shipping_user_${loggedUser.role === 'courier' ? 'courier' : portalMode}`, JSON.stringify(loggedUser));
    setPublicTrackMode(false);
    if (loggedUser.role === 'courier') {
      if (portalMode !== 'courier') {
        window.history.pushState({}, '', '/courier');
        setPortalMode('courier');
      }
      setActivePage('courier-portal');
    } else if (loggedUser.role === 'merchant') {
      if (portalMode !== 'merchant') {
        window.history.pushState({}, '', '/merchant');
        setPortalMode('merchant');
      }
      setActivePage('dashboard');
    } else {
      setActivePage('dashboard');
    }
  }

  async function handleLogout() {
    await unsubscribePush();
    setToken('', portalMode);
    localStorage.removeItem(`aa_shipping_user_${portalMode}`);
    setUser(null);
    setActivePage('dashboard');
  }

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080a0f] text-slate-100">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#11151e] px-6 py-4 shadow-2xl">
          <BrandMark size={28} className="animate-pulse" />
          <span className="text-sm font-bold">جاري تشغيل نظام A&A للشحن...</span>
        </div>
      </div>
    );
  }

  if (publicTrackMode) {
    return (
      <PublicTrackPage
        initialTracking={new URLSearchParams(window.location.search).get('n') || ''}
        isLoggedIn={Boolean(user)}
        onBack={() => setPublicTrackMode(false)}
      />
    );
  }

  if (!user) {
    return (
      <LoginPage
        portalMode={portalMode}
        onLogin={handleLogin}
        onOpenPublicTrack={() => setPublicTrackMode(true)}
      />
    );
  }

  if (user.must_change_password) {
    return <ForcePasswordChange user={user} portalMode={portalMode} onDone={setUser} onLogout={handleLogout} />;
  }

  if (user.role === 'admin' && !user.two_factor_enabled) {
    return <TwoFactorSetup user={user} onDone={setUser} onLogout={handleLogout} />;
  }

  // 1. Standalone Courier App (/courier or courier user)
  if (portalMode === 'courier' || user.role === 'courier') {
    return (
      <CourierAppShell
        user={user}
        onLogout={handleLogout}
      />
    );
  }

  // 2. Standalone Merchant App (/merchant or merchant user)
  if (portalMode === 'merchant' || user.role === 'merchant') {
    return (
      <MerchantAppShell
        user={user}
        zones={zones}
        settings={settings}
        onLogout={handleLogout}
        onOpenPublicTrack={() => setPublicTrackMode(true)}
      />
    );
  }

  // 3. New admin (preview with /?v2 until every screen is moved over)
  if (new URLSearchParams(window.location.search).has('v2')) {
    return (
      <AdminAppShell
        user={user}
        zones={zones}
        couriers={couriers}
        merchants={merchants}
        settings={settings}
        setSettings={setSettings}
        refreshKey={refreshKey}
        onDataChanged={bumpRefresh}
        openShipment={setSelectedShipmentId}
        openNew={() => setCreateOpen(true)}
        openImport={() => setExcelImportOpen(true)}
        printList={setWaybillList}
        onLogout={handleLogout}
        onOpenPublicTrack={() => setPublicTrackMode(true)}
      >
        <div className="cx-legacy">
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
            onImported={bumpRefresh}
            onBulkPrint={setWaybillList}
          />
        </div>
        {selectedShipmentId && (
          <ShipmentPanel
            key={selectedShipmentId}
            id={selectedShipmentId}
            onClose={() => setSelectedShipmentId(null)}
            user={user}
            couriers={couriers}
            zones={zones}
            onUpdated={bumpRefresh}
            print={(s) => setWaybillList([s])}
          />
        )}
        <WaybillModal cx shipments={waybillList} settings={settings} onClose={() => setWaybillList([])} />
      </AdminAppShell>
    );
  }

  // 4. Admin Management System (/)
  const navItems = [
    { id: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard, roles: ['admin'] },
    { id: 'shipments', label: 'الشحنات', icon: Package, roles: ['admin'] },
    { id: 'merchants', label: 'التجار', icon: Store, roles: ['admin'] },
    { id: 'couriers', label: 'المناديب', icon: Truck, roles: ['admin'] },
    { id: 'dispatch', label: 'التسجيل', icon: ScanBarcode, roles: ['admin'] },
    { id: 'zones', label: 'المحافظات', icon: MapPin, roles: ['admin'] },
    { id: 'finance', label: 'المالية COD', icon: Wallet, roles: ['admin'] },
    { id: 'barcode-settings', label: 'الباركود', icon: ScanBarcode, roles: ['admin'] },
    { id: 'admins', label: 'الحسابات', icon: ShieldCheck, roles: ['admin'] },
    { id: 'security', label: 'الأمان', icon: ShieldAlert, roles: ['admin'] },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0b0e17]/88 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 h-16">
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="xl:hidden rounded-xl border border-white/10 bg-white/5 p-2 text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={() => setActivePage('dashboard')}
              className="flex items-center gap-2.5 text-right cursor-pointer"
            >
              <BrandMark size={40} className="shrink-0 drop-shadow-[0_6px_14px_rgba(245,166,35,0.25)]" />
              <div className="hidden sm:block">
                <div className="text-base font-black tracking-tight text-white leading-tight">
                  {settings.company_name || 'A&A للشحن'}
                </div>
                <div className="text-[10px] font-bold text-teal-400">{ROLE_LABELS[user.role]}</div>
              </div>
            </button>
          </div>

          <nav className="hidden xl:flex items-center gap-1 rounded-2xl border border-white/8 bg-[#121724]/90 p-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activePage === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActivePage(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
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

          <div className="flex items-center gap-2 shrink-0">
            <a
              href="/merchant"
              target="_blank"
              rel="noreferrer"
              className="hidden 2xl:inline-flex items-center gap-1.5 rounded-xl border border-teal-400/25 bg-teal-400/10 px-2.5 py-2 text-[11px] font-bold text-teal-300 hover:bg-teal-400/20"
            >
              <Store className="h-3.5 w-3.5" />
              تطبيق التاجر
            </a>
            <a
              href="/courier"
              target="_blank"
              rel="noreferrer"
              className="hidden 2xl:inline-flex items-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-400/10 px-2.5 py-2 text-[11px] font-bold text-amber-300 hover:bg-amber-400/20"
            >
              <Smartphone className="h-3.5 w-3.5" />
              تطبيق المندوب
            </a>

            <button
              onClick={() => setPublicTrackMode(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 transition cursor-pointer"
            >
              <Search className="h-3.5 w-3.5 text-teal-300" />
              <span className="hidden sm:inline">تتبع شحنة</span>
            </button>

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

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex xl:hidden bg-black/75 backdrop-blur-xs">
          <div className="flex w-72 flex-col bg-[#0d111a] border-l border-white/10 text-white p-4">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div className="flex items-center gap-2">
                <BrandMark size={24} />
                <span className="font-black">{settings.company_name || 'A&A للشحن'}</span>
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
              <a href="/merchant" target="_blank" rel="noreferrer" className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold text-teal-300 hover:bg-white/5">
                <Store className="h-4 w-4" />
                تطبيق التاجر (/merchant)
              </a>
              <a href="/courier" target="_blank" rel="noreferrer" className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold text-amber-300 hover:bg-white/5">
                <Smartphone className="h-4 w-4" />
                تطبيق المندوب (/courier)
              </a>
              <button
                onClick={() => {
                  setMobileNavOpen(false);
                  setPublicTrackMode(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-300 hover:bg-white/5"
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

        {activePage === 'merchants' && (
          <MerchantsPage zones={zones} onDataChanged={bumpRefresh} />
        )}

        {activePage === 'dispatch' && (
          <DispatchPage couriers={couriers} companyName={settings.company_name} refreshKey={refreshKey} onSelectShipment={setSelectedShipmentId} onDataChanged={bumpRefresh} />
        )}

        {activePage === 'couriers' && (
          <CouriersPage zones={zones} onDataChanged={bumpRefresh} companyName={settings.company_name} refreshKey={refreshKey} onSelectShipment={setSelectedShipmentId} />
        )}

        {activePage === 'zones' && (
          <ZonesPage onDataChanged={bumpRefresh} />
        )}

        {activePage === 'finance' && (
          <FinancePage user={user} refreshKey={refreshKey} onDataChanged={bumpRefresh} />
        )}

        {activePage === 'barcode-settings' && (
          <BarcodeSettingsPage
            settings={settings}
            onSaved={(newSettings) => setSettings(newSettings)}
            onSelectShipment={(id) => setSelectedShipmentId(id)}
          />
        )}

        {activePage === 'admins' && <AdminsPage currentUser={user} />}
        {activePage === 'security' && <SecurityPage />}
      </main>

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
