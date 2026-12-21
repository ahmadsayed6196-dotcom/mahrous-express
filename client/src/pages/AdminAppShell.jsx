import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Home,
  Package,
  Truck,
  Store,
  Settings,
  Search,
  RefreshCw,
  WifiOff,
  AlertTriangle,
  ChevronLeft,
  Plus,
  Upload,
  LogOut,
  MapPin,
  ShieldCheck,
  ScanBarcode,
  ShieldAlert,
  User,
  Smartphone,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest, formatCurrency } from '../lib/api';
import { TopBar } from '../components/cx';
import InstallAppButton from '../components/InstallAppButton';
import ShipmentsPage from './ShipmentsPage';
import CouriersPage from './CouriersPage';
import DispatchPage from './DispatchPage';
import MerchantsPage from './MerchantsPage';
import FinancePage from './FinancePage';
import ZonesPage from './ZonesPage';
import AdminsPage from './AdminsPage';
import BarcodeSettingsPage from './BarcodeSettingsPage';
import SecurityPage from './SecurityPage';

// Admin dashboard: the office staff's work list first ("what needs doing today"), money only for the owner.
const num = (n) => Number(n || 0).toLocaleString('ar-EG');
const ago = (ts) => {
  if (!ts) return '';
  const d = Math.floor((Date.now() - Date.parse(String(ts).replace(' ', 'T'))) / 86400000);
  return d <= 0 ? 'من النهارده' : d === 1 ? 'من امبارح' : d === 2 ? 'من يومين' : `من ${num(d)} ${d <= 10 ? 'أيام' : 'يوم'}`;
};

function ErrorBox({ text, onRetry }) {
  return (
    <div className="cx-banner cx-banner--bad" role="alert">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="flex-1">{text}</div>
      {onRetry && (
        <button onClick={onRetry} className="cx-btn cx-btn--line !min-h-10 shrink-0 !px-3 text-sm">
          حاول تاني
        </button>
      )}
    </div>
  );
}

// Box that finds a shipment: typed (number, phone, name) or scanned (the scanner types the number and presses Enter)
function SearchBox({ onFind, inputRef, className = '' }) {
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const id = useId();
  async function submit(e) {
    e.preventDefault();
    if (!q.trim() || busy) return;
    setBusy(true);
    setMsg('');
    try {
      const found = await onFind(q.trim());
      if (found === 0) setMsg(`مفيش شحنة بـ «${q.trim()}»`);
      else setQ('');
    } catch {
      setMsg('مقدرناش ندوّر — اتأكد من النت');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form role="search" onSubmit={submit} className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">
        دوّر على شحنة
      </label>
      <Search className="pointer-events-none absolute top-1/2 right-3 h-5 w-5 -translate-y-1/2 t-3" aria-hidden />
      <input
        id={id}
        ref={inputRef}
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setMsg('');
        }}
        placeholder="دوّر أو امسح بوليصة — رقم · موبايل · اسم"
        className="cx-input !min-h-11 !pr-10"
        aria-describedby={msg ? `${id}-msg` : undefined}
        onBlur={() => setMsg('')}
        autoComplete="off"
      />
      {msg && (
        <div id={`${id}-msg`} role="status" className="cx-field-error absolute">
          {msg}
        </div>
      )}
    </form>
  );
}

function Task({ n, title, sub, action, onClick }) {
  return (
    <li>
      <button onClick={onClick} className="cx-card flex items-center gap-3 p-3 sm:p-4">
        <span className="t-money min-w-[3ch] text-center text-[28px] leading-none">{num(n)}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-extrabold">{title}</span>
          {sub && <span className="block text-[14px] t-2">{sub}</span>}
        </span>
        <span className="cx-btn cx-btn--line !min-h-10 shrink-0 !px-3 text-[15px]" aria-hidden>
          {action} <ChevronLeft className="h-4 w-4" />
        </span>
      </button>
    </li>
  );
}

function HomeTab({ user, data, onRetry, go, openNew, openImport }) {
  if (data.phase === 'loading')
    return (
      <div className="space-y-3" aria-busy="true" aria-label="بيحمّل">
        {[0, 1, 2].map((i) => (
          <div key={i} className="cx-card flex items-center gap-3 p-4">
            <div className="cx-skel h-8 w-10" />
            <div className="flex-1 space-y-2">
              <div className="cx-skel h-5 w-2/5" />
              <div className="cx-skel h-4 w-3/5" />
            </div>
          </div>
        ))}
      </div>
    );
  if (data.phase === 'failed') return <ErrorBox text="مقدرناش نجيب شغل النهارده. اتأكد من النت وجرّب تاني." onRetry={onRetry} />;
  const t = data.today;
  const owing = t.couriers.filter((c) => c.cash > 0 || c.returns_with_him > 0);
  const cash = owing.reduce((a, c) => a + c.cash, 0);
  const rets = owing.reduce((a, c) => a + c.returns_with_him, 0);
  const tasks = [
    t.unassigned > 0 && {
      key: 'assign',
      n: t.unassigned,
      title: t.unassigned === 1 ? 'شحنة مستنية تتسجّل على مندوب' : 'شحنات مستنية تتسجّل على مندوب',
      sub: 'في المكتب ومحدش خدها',
      action: 'سجّل',
      onClick: () => go('couriers'),
    },
    owing.length > 0 && {
      key: 'handover',
      n: owing.length,
      title: owing.length === 1 ? 'مندوب لسه ما سلّمش حسابه' : 'مناديب لسه ما سلّموش حسابهم',
      sub: [cash > 0 && `معاهم ${formatCurrency(cash)}`, rets > 0 && (rets === 1 ? 'مرتجع واحد' : rets === 2 ? 'مرتجعين' : `${num(rets)} مرتجعات`)]
        .filter(Boolean)
        .join(' و'),
      action: 'استلم',
      onClick: () => go('couriers'),
    },
    t.returns_at_office.n > 0 && {
      key: 'returns',
      n: t.returns_at_office.n,
      title: 'مرتجعات في المكتب لازم ترجع للتجار',
      sub: `أقدمها ${ago(t.returns_at_office.oldest)}`,
      action: 'عرض',
      onClick: () => go('shipments', 'returned'),
    },
    t.merchants_due.n > 0 && {
      key: 'payout',
      n: t.merchants_due.n,
      title: `${t.merchants_due.n === 1 ? 'تاجر ليه' : 'تجار ليهم'} فلوس — ${formatCurrency(t.merchants_due.total)}`,
      sub: `أقدمهم مستني ${ago(t.merchants_due.oldest)}`,
      action: user.staff ? 'عرض' : 'حوّل',
      onClick: () => go('merchants'),
    },
    t.counts.postponed > 0 && {
      key: 'postponed',
      n: t.counts.postponed,
      title: t.counts.postponed === 1 ? 'شحنة متأجلة' : 'شحنات متأجلة',
      sub: 'العميل طلب ميعاد تاني',
      action: 'عرض',
      onClick: () => go('shipments', 'postponed'),
    },
  ].filter(Boolean);
  const c = t.counts;
  return (
    <div className="space-y-5">
      <section aria-labelledby="ad-todo">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 id="ad-todo" className="text-[19px] font-extrabold">
            المطلوب النهارده
          </h2>
          <div className="flex gap-2">
            <button onClick={openNew} className="cx-btn cx-btn--primary !min-h-11 !px-3">
              <Plus className="h-5 w-5" aria-hidden /> شحنة
            </button>
            <button onClick={openImport} className="cx-btn cx-btn--line !min-h-11 !px-3">
              <Upload className="h-5 w-5" aria-hidden /> إكسل
            </button>
          </div>
        </div>
        {tasks.length ? (
          <ul className="space-y-2">
            {tasks.map(({ key, ...task }) => (
              <Task key={key} {...task} />
            ))}
          </ul>
        ) : (
          <div className="cx-card flex items-center gap-3 p-4" role="status">
            <CheckCircle2 className="h-8 w-8 shrink-0" style={{ color: 'var(--ok)' }} aria-hidden />
            <div>
              <div className="text-[17px] font-extrabold">كله تمام — مفيش حاجة مستنياك</div>
              <div className="text-[14px] t-2">مفيش شحنات من غير مندوب، ولا حسابات ولا مرتجعات ولا تحويلات متأخرة.</div>
            </div>
          </div>
        )}
      </section>

      {t.money && (
        <section aria-labelledby="ad-money" className="cx-card p-4">
          <h2 id="ad-money" className="mb-3 text-[17px] font-extrabold">
            فلوس الشركة <span className="text-[13px] font-bold t-2">(ظاهرة ليك بس)</span>
          </h2>
          <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ['مكسب النهارده', t.money.profit_today],
              ['مكسب الشهر ده', t.money.profit_month],
              ['فلوس مع المناديب', t.money.courier_cash],
              ['للتجار', t.money.merchant_dues],
            ].map(([label, v]) => (
              <div key={label}>
                <dt className="text-[14px] font-bold t-2">{label}</dt>
                <dd className="t-money text-[22px]">{formatCurrency(v)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[13px] t-2">المكسب = مصاريف الشحن والمرتجعات بعد عمولة المناديب.</p>
        </section>
      )}

      <section aria-labelledby="ad-day">
        <h2 id="ad-day" className="mb-2 text-[17px] font-extrabold">
          النهارده
        </h2>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {[
            [c.created_today, 'اتضافت', () => go('shipments', 'today')],
            [c.out_for_delivery, 'مع المناديب', () => go('shipments', 'out_for_delivery')],
            [c.delivered_today, 'اتسلّمت', () => go('shipments', 'delivered')],
            [c.postponed, 'متأجلة', () => go('shipments', 'postponed')],
          ].map(([v, label, onClick]) => (
            <button key={label} onClick={onClick} className="cx-card p-3 text-start">
              <div className="t-money text-[24px] leading-tight">{num(v)}</div>
              <div className="text-[14px] font-bold t-2">{label}</div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

const SETTINGS = [
  { id: 'zones', label: 'المحافظات والأسعار', Icon: MapPin, owner: true },
  { id: 'admins', label: 'الحسابات (مديرين وموظفين)', Icon: ShieldCheck, owner: true },
  { id: 'barcode', label: 'الباركود والبوليصة', Icon: ScanBarcode, owner: true },
  { id: 'security', label: 'الأمان والنسخ الاحتياطي', Icon: ShieldAlert, owner: true },
  { id: 'me', label: 'حسابي', Icon: User },
];

function SettingsTab({ user, page, setPage, theme, setTheme, settings, setSettings, openShipment, onDataChanged, onLogout, onOpenPublicTrack }) {
  if (page === 'zones')
    return (
      <div className="cx-legacy">
        <ZonesPage onDataChanged={onDataChanged} />
      </div>
    );
  if (page === 'barcode')
    return (
      <div className="cx-legacy">
        <BarcodeSettingsPage settings={settings} onSaved={setSettings} onSelectShipment={openShipment} />
      </div>
    );
  if (page === 'security')
    return (
      <div className="cx-legacy">
        <SecurityPage />
      </div>
    );
  if (page === 'admins')
    return (
      <div className="cx-legacy">
        <AdminsPage currentUser={user} />
      </div>
    );
  if (page === 'me')
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="cx-card p-4">
          <div className="text-[19px] font-extrabold">{user.name}</div>
          <div className="text-[15px] t-2">
            {user.staff ? 'موظف' : 'مدير'} · <bdi dir="ltr">{user.email}</bdi>
          </div>
        </div>
        <div className="cx-card space-y-2 p-4">
          <div className="text-[15px] font-bold" id="ad-theme">
            المظهر
          </div>
          <div className="cx-seg" role="radiogroup" aria-labelledby="ad-theme">
            <button role="radio" aria-checked={theme === 'light'} onClick={() => setTheme('light')}>
              فاتح
            </button>
            <button role="radio" aria-checked={theme === 'dark'} onClick={() => setTheme('dark')}>
              غامق
            </button>
          </div>
        </div>
        {/* password and backup codes: the same form the owner uses, without the accounts list for staff */}
        <div className="cx-legacy">
          <AdminsPage currentUser={{ ...user, staff: 1 }} />
        </div>
        <InstallAppButton />
        <div className="grid gap-2 sm:grid-cols-3">
          <a href="/merchant" target="_blank" rel="noreferrer" className="cx-btn cx-btn--line">
            <Store className="h-5 w-5" aria-hidden /> تطبيق التاجر
          </a>
          <a href="/courier" target="_blank" rel="noreferrer" className="cx-btn cx-btn--line">
            <Smartphone className="h-5 w-5" aria-hidden /> تطبيق المندوب
          </a>
          <button onClick={onOpenPublicTrack} className="cx-btn cx-btn--line">
            <Search className="h-5 w-5" aria-hidden /> صفحة التتبع للعملاء
          </button>
        </div>
        <button onClick={onLogout} className="cx-btn cx-btn--line w-full" style={{ color: 'var(--bad-text)' }}>
          <LogOut className="h-5 w-5" aria-hidden /> تسجيل الخروج
        </button>
      </div>
    );
  const items = SETTINGS.filter((s) => !s.owner || !user.staff);
  return (
    <div className="mx-auto max-w-3xl space-y-2">
      {user.staff && (
        <div className="cx-banner cx-banner--info" role="note">
          الأسعار والحسابات والأمان بيغيّرها المدير بس.
        </div>
      )}
      <ul className="space-y-2">
        {items.map(({ id, label, Icon }) => (
          <li key={id}>
            <button onClick={() => setPage(id)} className="cx-card flex min-h-14 items-center gap-3 px-4 py-3 text-[16px] font-extrabold">
              <Icon className="h-5 w-5 t-2" aria-hidden />
              <span className="flex-1">{label}</span>
              <ChevronLeft className="h-5 w-5 t-3" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminAppShell({
  user,
  zones,
  couriers,
  settings,
  setSettings,
  refreshKey,
  onDataChanged,
  openShipment,
  openNew,
  openImport,
  printList,
  printOne,
  onLogout,
  onOpenPublicTrack,
  children,
}) {
  const [theme, setTheme] = useState(() => localStorage.getItem('cx_theme') || 'light');
  const [tab, setTab] = useState('home');
  const [sub, setSub] = useState(null);
  const [filter, setFilter] = useState('all');
  const [online, setOnline] = useState(navigator.onLine);
  const [home, setHome] = useState({ phase: 'loading' });
  const searchRef = useRef(null);

  useEffect(() => localStorage.setItem('cx_theme', theme), [theme]);

  async function loadHome() {
    setHome((h) => (h.phase === 'ready' ? h : { phase: 'loading' }));
    try {
      setHome({ phase: 'ready', today: await apiRequest('/api/admin/today') });
    } catch {
      setHome((h) => (h.phase === 'ready' ? h : { phase: 'failed' }));
    }
  }
  useEffect(() => {
    loadHome();
  }, [refreshKey]);

  useEffect(() => {
    const on = () => {
      setOnline(true);
      onDataChanged();
    };
    const off = () => setOnline(false);
    // "/" jumps to the search box from anywhere but a text field
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // after a tab change, screen readers start at the new title (not on first load: no ring on a fresh page)
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) firstRender.current = false;
    else document.querySelector('.cx [data-focus-title]')?.focus();
  }, [tab, sub]);

  const go = (t, f) => {
    if (f) setFilter(f);
    setSub(null);
    setTab(t);
  };
  // one match opens it (a scanned waybill); more go to the list with the search
  async function find(q) {
    const r = await apiRequest(`/api/shipments?search=${encodeURIComponent(q)}&limit=2`);
    const exact = r.shipments?.find((s) => s.tracking_number === q);
    if (exact || r.shipments?.length === 1) openShipment((exact || r.shipments[0]).id);
    else if (r.shipments?.length) go('shipments');
    return r.shipments?.length || 0;
  }

  const tabs = [
    { id: 'home', label: 'الرئيسية', Icon: Home },
    { id: 'shipments', label: 'الشحنات', Icon: Package },
    { id: 'couriers', label: 'المناديب', Icon: Truck },
    { id: 'merchants', label: 'التجار', Icon: Store },
    { id: 'settings', label: 'الإعدادات', short: 'المزيد', Icon: Settings },
  ];
  const subPage = tab === 'settings' && SETTINGS.find((s) => s.id === sub);
  const title = subPage ? subPage.label : tab === 'home' ? settings.company_name || 'A&A للشحن' : tabs.find((t) => t.id === tab).label;

  return (
    <div className="cx min-h-screen" data-theme={theme} dir="rtl">
      {!online && (
        <div className="cx-banner cx-banner--warn !rounded-none justify-center" role="status">
          <WifiOff className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> من غير نت — اللي ظاهر هو آخر حاجة اتحمّلت، ومحدش يقدر يسجّل أو يستلم لحد ما يرجع
        </div>
      )}
      <TopBar title={title} onBack={subPage ? () => setSub(null) : undefined}>
        <nav className="cx-tabs hidden gap-1 lg:flex" aria-label="اللوحة">
          {tabs.map(({ id, label }) => (
            <button key={id} onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined}>
              {label}
            </button>
          ))}
        </nav>
        <SearchBox onFind={find} inputRef={searchRef} className="hidden w-80 md:block" />
        <span className="hidden text-[14px] font-bold t-2 xl:inline">
          {user.name} · {user.staff ? 'موظف' : 'مدير'}
        </span>
        <button onClick={onDataChanged} aria-label="تحديث" className="cx-btn cx-btn--quiet !px-2">
          <RefreshCw className="h-5 w-5" aria-hidden />
        </button>
      </TopBar>
      <main className="mx-auto max-w-6xl px-4 pt-3 pb-28 lg:pb-10">
        {tab === 'home' && <SearchBox onFind={find} className="mb-8 md:hidden" />}
        {tab === 'home' && <HomeTab user={user} data={home} onRetry={loadHome} go={go} openNew={openNew} openImport={openImport} />}
        {tab === 'shipments' && (
          <div className="cx-legacy">
            <ShipmentsPage
              key={filter}
              initialStatus={filter}
              user={user}
              zones={zones}
              couriers={couriers}
              refreshKey={refreshKey}
              onOpenCreate={openNew}
              onOpenExcelImport={openImport}
              onSelectShipment={openShipment}
              onPrintWaybill={printOne}
              onBulkPrintWaybills={printList}
              onDataChanged={onDataChanged}
            />
          </div>
        )}
        {tab === 'couriers' && (
          <div className="cx-legacy space-y-6">
            <DispatchPage
              couriers={couriers}
              companyName={settings.company_name}
              refreshKey={refreshKey}
              onSelectShipment={openShipment}
              onDataChanged={onDataChanged}
            />
            <CouriersPage
              zones={zones}
              onDataChanged={onDataChanged}
              companyName={settings.company_name}
              refreshKey={refreshKey}
              onSelectShipment={openShipment}
            />
          </div>
        )}
        {tab === 'merchants' && (
          <div className="cx-legacy space-y-6">
            <FinancePage user={user} refreshKey={refreshKey} onDataChanged={onDataChanged} />
            <MerchantsPage zones={zones} onDataChanged={onDataChanged} />
          </div>
        )}
        {tab === 'settings' && (
          <SettingsTab
            user={user}
            page={sub}
            setPage={setSub}
            theme={theme}
            setTheme={setTheme}
            settings={settings}
            setSettings={setSettings}
            openShipment={openShipment}
            onDataChanged={onDataChanged}
            onLogout={onLogout}
            onOpenPublicTrack={onOpenPublicTrack}
          />
        )}
      </main>
      <nav className="cx-nav fixed inset-x-0 bottom-0 z-30 px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] lg:hidden" aria-label="اللوحة">
        <div className="grid grid-cols-5">
          {tabs.map(({ id, label, short, Icon }) => (
            <button
              key={id}
              onClick={() => go(id)}
              aria-current={tab === id ? 'page' : undefined}
              className="flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent text-[13px] font-bold"
            >
              <span className="cx-nav-ico flex h-8 w-12 items-center justify-center rounded-full">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              {short || label}
            </button>
          ))}
        </div>
      </nav>
      {children}
    </div>
  );
}
