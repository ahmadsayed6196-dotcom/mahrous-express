import React, { useEffect, useState } from 'react';
import { apiRequest, detectPortalMode, getToken, setToken } from './lib/api';
import LoginPage from './pages/LoginPage';
import PublicTrackPage from './pages/PublicTrackPage';
import CourierAppShell from './pages/CourierAppShell';
import MerchantAppShell from './pages/MerchantAppShell';
import AdminAppShell from './pages/AdminAppShell';
import { ShipmentPanel } from './pages/AdminShipments';
import ShipmentModal from './components/ShipmentModal';
import ExcelImportModal from './components/ExcelImportModal';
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
    const enter = setUser;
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

  function handleLogin(loggedUser) {
    setUser(loggedUser);
    localStorage.setItem(`aa_shipping_user_${loggedUser.role === 'courier' ? 'courier' : portalMode}`, JSON.stringify(loggedUser));
    setPublicTrackMode(false);
    if (loggedUser.role === 'courier') {
      if (portalMode !== 'courier') {
        window.history.pushState({}, '', '/courier');
        setPortalMode('courier');
      }
    } else if (loggedUser.role === 'merchant') {
      if (portalMode !== 'merchant') {
        window.history.pushState({}, '', '/merchant');
        setPortalMode('merchant');
      }
    }
  }

  async function handleLogout() {
    await unsubscribePush();
    setToken('', portalMode);
    localStorage.removeItem(`aa_shipping_user_${portalMode}`);
    setUser(null);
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
    return <LoginPage portalMode={portalMode} onLogin={handleLogin} onOpenPublicTrack={() => setPublicTrackMode(true)} />;
  }

  if (user.must_change_password) {
    return <ForcePasswordChange user={user} portalMode={portalMode} onDone={setUser} onLogout={handleLogout} />;
  }

  if (user.role === 'admin' && !user.two_factor_enabled) {
    return <TwoFactorSetup user={user} onDone={setUser} onLogout={handleLogout} />;
  }

  // 1. Standalone Courier App (/courier or courier user)
  if (portalMode === 'courier' || user.role === 'courier') {
    return <CourierAppShell user={user} onLogout={handleLogout} />;
  }

  // 2. Standalone Merchant App (/merchant or merchant user)
  if (portalMode === 'merchant' || user.role === 'merchant') {
    return <MerchantAppShell user={user} zones={zones} settings={settings} onLogout={handleLogout} onOpenPublicTrack={() => setPublicTrackMode(true)} />;
  }

  // 3. Admin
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
