import React, { useEffect, useState } from 'react';
import {
  Store,
  LayoutDashboard,
  Package,
  Wallet,
  User,
  Plus,
  FileSpreadsheet,
  Search,
  LogOut,
  Smartphone,
  Zap,
} from 'lucide-react';
import { apiRequest, formatCurrency } from '../lib/api';
import DashboardPage from './DashboardPage';
import ShipmentsPage from './ShipmentsPage';
import FinancePage from './FinancePage';
import ShipmentModal from '../components/ShipmentModal';
import ExcelImportModal from '../components/ExcelImportModal';
import ShipmentDrawer from '../components/ShipmentDrawer';
import WaybillModal from '../components/WaybillModal';

export default function MerchantAppShell({
  user,
  zones = [],
  settings = {},
  onLogout,
  onOpenPublicTrack,
}) {
  const [tab, setTab] = useState('dashboard'); // dashboard | shipments | finance | profile
  const [financeStats, setFinanceStats] = useState({});
  const [createOpen, setCreateOpen] = useState(false);
  const [excelImportOpen, setExcelImportOpen] = useState(false);
  const [selectedShipmentId, setSelectedShipmentId] = useState(null);
  const [waybillList, setWaybillList] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [installPrompt, setInstallPrompt] = useState(null);

  const bumpRefresh = () => setRefreshKey((k) => k + 1);

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    apiRequest('/api/finance/summary')
      .then((res) => setFinanceStats(res.stats || {}))
      .catch(() => {});
  }, [refreshKey]);

  async function openWaybill(shipmentOrId) {
    if (typeof shipmentOrId === 'object' && shipmentOrId?.tracking_number) {
      setWaybillList([shipmentOrId]);
      return;
    }
    const res = await apiRequest(`/api/shipments/${shipmentOrId}`);
    setWaybillList([res.shipment]);
  }

  const navTabs = [
    { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
    { id: 'shipments', label: 'شحناتي', icon: Package },
    { id: 'finance', label: 'المحفظة', icon: Wallet },
    { id: 'profile', label: 'المتجر', icon: User },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#080a0f]">
      {/* Dedicated Merchant App Top Header */}
      <header className="sticky top-0 z-30 border-b border-teal-400/15 bg-[#0b1018]/92 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 h-16">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-400 to-teal-500 text-slate-950 shadow-lg shadow-teal-500/20">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-black text-white truncate">
                {user.store_name || user.name}
              </div>
              <div className="text-[10px] font-bold text-teal-400">
                تطبيق التاجر — {settings.company_name || 'A&A للشحن'}
              </div>
            </div>
          </div>

          {/* Desktop Center Nav */}
          <nav className="hidden md:flex items-center gap-1 rounded-2xl border border-white/8 bg-[#121826] p-1">
            {navTabs.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                    active
                      ? 'bg-gradient-to-l from-teal-400 to-teal-500 text-slate-950 shadow-md shadow-teal-500/20'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Quick Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setTab('finance')}
              className="hidden sm:block rounded-xl border border-amber-400/25 bg-amber-400/10 px-3 py-1.5 text-left cursor-pointer"
            >
              <div className="text-[9px] font-bold text-amber-300">رصيدك المعلق</div>
              <div className="text-xs font-black text-white tabular-nums">
                {formatCurrency(financeStats.pending_payout || 0)}
              </div>
            </button>

            <button
              onClick={() => setExcelImportOpen(true)}
              title="استيراد إكسل"
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-400/15 px-3 py-2 text-xs font-extrabold text-teal-300 hover:bg-teal-400/25 cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span className="hidden sm:inline">إكسل</span>
            </button>

            <button
              onClick={() => setCreateOpen(true)}
              className="lux-btn-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden sm:inline">شحنة جديدة</span>
            </button>

            <button
              onClick={onLogout}
              title="تسجيل الخروج"
              className="hidden md:inline-flex rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 hover:border-rose-500/40 hover:text-rose-300 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 pb-24 md:pb-8">
        {tab === 'dashboard' && (
          <DashboardPage
            user={user}
            refreshKey={refreshKey}
            onOpenCreate={() => setCreateOpen(true)}
            onSelectShipment={(id) => setSelectedShipmentId(id)}
            onPrintWaybill={(id) => openWaybill(id)}
            onNavigate={(p) => setTab(p)}
          />
        )}

        {tab === 'shipments' && (
          <ShipmentsPage
            user={user}
            zones={zones}
            couriers={[]}
            refreshKey={refreshKey}
            onOpenCreate={() => setCreateOpen(true)}
            onOpenExcelImport={() => setExcelImportOpen(true)}
            onSelectShipment={(id) => setSelectedShipmentId(id)}
            onPrintWaybill={(id) => openWaybill(id)}
            onBulkPrintWaybills={(list) => setWaybillList(list)}
            onDataChanged={bumpRefresh}
          />
        )}

        {tab === 'finance' && (
          <FinancePage user={user} refreshKey={refreshKey} onDataChanged={bumpRefresh} />
        )}

        {tab === 'profile' && (
          <div className="mx-auto max-w-xl space-y-4">
            <div className="lux-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-teal-400/30 bg-teal-400/15 text-teal-300">
                  <Store className="h-7 w-7" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-white">{user.store_name || user.name}</h2>
                  <div className="text-xs text-slate-400">{user.name} • {user.email}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/8 bg-white/[0.03] p-4 text-xs">
                <div>
                  <div className="text-slate-400">الرصيد قيد التحويل</div>
                  <div className="mt-1 text-base font-black text-amber-300 tabular-nums">
                    {formatCurrency(financeStats.pending_payout || 0)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">إجمالي ما تم تحويله</div>
                  <div className="mt-1 text-base font-black text-teal-300 tabular-nums">
                    {formatCurrency(financeStats.settled_payout || 0)}
                  </div>
                </div>
              </div>
            </div>

            <div className="lux-card rounded-2xl border-teal-400/25 p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-extrabold text-teal-300">
                <Smartphone className="h-5 w-5" />
                تثبيت تطبيق A&A للتاجر على الهاتف / الكمبيوتر
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                يمكنك تثبيت تطبيق التاجر المستقل مباشرة من المتصفح:
                <br />• على <strong>أندرويد / Chrome</strong>: القائمة ⋮ ← "تثبيت التطبيق".
                <br />• على <strong>آيفون (Safari)</strong>: زر المشاركة ← "إضافة إلى الشاشة الرئيسية".
              </p>
              {installPrompt && (
                <button
                  onClick={async () => {
                    installPrompt.prompt();
                    await installPrompt.userChoice;
                    setInstallPrompt(null);
                  }}
                  className="lux-btn-teal w-full rounded-xl py-2.5 text-xs cursor-pointer"
                >
                  تثبيت تطبيق التاجر الآن
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={onOpenPublicTrack}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/5 py-3 text-xs font-bold text-slate-200 cursor-pointer"
              >
                <Search className="h-4 w-4 text-teal-400" />
                صفحة التتبع العامة
              </button>
              <button
                onClick={onLogout}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 py-3 text-xs font-extrabold text-rose-300 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                تسجيل الخروج
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom App Nav */}
      <nav className="fixed bottom-0 inset-x-0 z-30 md:hidden border-t border-white/10 bg-[#0b1018]/95 backdrop-blur-xl px-2 py-2">
        <div className="grid grid-cols-4 gap-1">
          {navTabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition cursor-pointer ${
                  active ? 'bg-gradient-to-br from-teal-400 to-teal-500 text-slate-950' : 'text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Merchant Modals */}
      <ShipmentModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        user={user}
        zones={zones}
        merchants={[]}
        couriers={[]}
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
        merchants={[]}
        couriers={[]}
        onImported={() => bumpRefresh()}
        onBulkPrint={(list) => setWaybillList(list)}
      />

      <ShipmentDrawer
        shipmentId={selectedShipmentId}
        onClose={() => setSelectedShipmentId(null)}
        user={user}
        couriers={[]}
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
