import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Upload,
  Plus,
  Search,
  Home,
  Package,
  Wallet,
  User,
  Printer,
  MessageCircle,
  Copy,
  AlertTriangle,
  WifiOff,
  RefreshCw,
  Check,
  LogOut,
  Download,
  FileSpreadsheet,
  ChevronLeft,
} from 'lucide-react';
import { apiRequest, formatCurrency, formatDateTime, displayStatus } from '../lib/api';
import { TopBar, BottomBar, Empty } from '../components/cx';
import { mapRawRow, matchZone, rowIssues, downloadTemplate, cleanPhone } from '../components/ExcelImportModal';
import WaybillModal from '../components/WaybillModal';
import InstallAppButton from '../components/InstallAppButton';
import NotificationsPrompt from '../components/NotificationsPrompt';

// Merchant app: answers "where is my money / my shipment / why did it come back" without a phone call,
// and makes the 50-a-day path (Excel sheet -> print all waybills) the main one.
const PAGE = 50;
const STATUS_TEXT = {
  pending: ['مستنية المندوب', ''],
  picked_up: ['مع المندوب', ''],
  in_hub: ['في المخزن', ''],
  out_for_delivery: ['خرجت للتوصيل', ''],
  postponed: ['متأجلة', 'warn'],
  delivered: ['اتسلّمت', 'ok'],
  returned: ['رجعت', 'bad'],
  returned_to_merchant: ['المرتجع وصلك', ''],
  cancelled: ['ملغية', ''],
};
const REASONS = {
  evaded: ['تهرب', 'العميل مكانش بيرد أو مش موجود في العنوان'],
  refused: ['رفض', 'العميل رفض يستلم الشحنة'],
  paid_shipping: ['دفع شحن', 'العميل رفض الشحنة بس دفع مصاريف الشحن'],
};
// the server starts event notes with its own wording (status, return reason, fee collected), which the screen
// already shows; keep only what the courier typed
const SERVER_NOTE = /^(مرتجعة(:.*)?|مؤجلة بطلب العميل|العميل رفض الاستلام ودفع الشحن|تم تحصيل .*)$/;
const ownNote = (note) =>
  (note || '')
    .split(' — ')
    .filter((p) => !SERVER_NOTE.test(p.trim()))
    .join(' — ');
const FILTERS = [
  ['all', 'الكل'],
  ['attention', 'محتاج انتباهك'],
  ['on_way', 'في الطريق'],
  ['delivered', 'اتسلّمت'],
  ['today', 'اتضافت النهارده'],
];
const num = (n) => Number(n || 0).toLocaleString('ar-EG'); // same digits as formatCurrency
const count = (n, one, two, few) => (n === 1 ? `${one} واحدة` : n === 2 ? two : `${num(n)} ${n >= 3 && n <= 10 ? few : one}`);
const ships = (n) => count(n, 'شحنة', 'شحنتين', 'شحنات');
const waybills = (n) => (n === 1 ? 'بوليصة واحدة' : n === 2 ? 'بوليصتين' : `${num(n)} ${n >= 3 && n <= 10 ? 'بوالص' : 'بوليصة'}`);
const area = (s) => [s.zone_name, s.recipient_city && s.recipient_city !== s.zone_name ? s.recipient_city : ''].filter(Boolean).join(' — ');
const trackingUrl = (tn) => `${window.location.origin}/track?n=${encodeURIComponent(tn)}`;
const listUrl = (filter, search, extra = '') => `/api/shipments?status=${filter}${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''}${extra}`;

function whatsappToCustomer(s) {
  const d = String(s.recipient_phone || '').replace(/\D/g, '');
  const intl = d.startsWith('0') ? `2${d}` : d;
  const text = encodeURIComponent(`أهلاً ${s.recipient_name}، تقدر تتابع شحنتك من ${s.merchant_store || 'متجرنا'} من هنا: ${trackingUrl(s.tracking_number)}`);
  return `https://wa.me/${intl}?text=${text}`;
}

// same formula as the server (calculateShippingFee): the preview has to match what gets charged
function feeFor(zone, weightKg, discount) {
  if (!zone) return 0;
  const extraKg = Math.max(0, Math.ceil((Number(weightKg) || 1) - 3));
  return Math.max(0, Math.round(((Number(zone.shipping_fee) || 0) + extraKg * (Number(zone.extra_kg_fee) || 0) - (Number(discount) || 0)) * 100) / 100);
}

function StatusPill({ s }) {
  const key = displayStatus(s);
  const [text, tone] = STATUS_TEXT[key] || [key, ''];
  return <span className={`cx-pill ${tone ? `cx-pill--${tone}` : ''}`}>{text}</span>;
}

function ReasonPill({ s }) {
  if (s.status !== 'returned' || !REASONS[s.return_reason]) return null;
  return <span className="cx-pill cx-pill--bad">السبب: {REASONS[s.return_reason][0]}</span>;
}

function Skeleton({ rows = 3 }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="بيحمّل">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="cx-card space-y-2 p-4">
          <div className="cx-skel h-5 w-2/5" />
          <div className="cx-skel h-4 w-3/5" />
        </div>
      ))}
    </div>
  );
}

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

function Stat({ value, label, onClick }) {
  return (
    <button onClick={onClick} className="cx-card p-3 text-start">
      <div className="t-money text-[24px] leading-tight">{value == null ? '—' : num(value)}</div>
      <div className="text-[14px] font-bold t-2">{label}</div>
    </button>
  );
}

// ---------- tabs ----------
function HomeTab({ user, zones, data, onRetry, go, openNew, openImport }) {
  if (data.phase === 'loading') return <Skeleton rows={4} />;
  if (data.phase === 'failed') return <ErrorBox text="مقدرناش نجيب بياناتك. اتأكد من النت وجرّب تاني." onRetry={onRetry} />;
  const { c, stats, settlements } = data;
  const isNew = !c.all;
  const pending = Number(stats.pending_payout || 0);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button onClick={openImport} className="cx-btn cx-btn--primary">
          <Upload className="h-5 w-5" aria-hidden /> رفع شيت إكسل
        </button>
        <button onClick={openNew} className="cx-btn cx-btn--line">
          <Plus className="h-5 w-5" aria-hidden /> شحنة جديدة
        </button>
      </div>
      {isNew ? (
        <Empty
          title="ابدأ بأول شحنة"
          text="ضيف شحنة بإيدك، أو ارفع شيت إكسل فيه كل شحنات النهارده مرة واحدة."
          action={
            <button onClick={() => downloadTemplate(zones)} className="cx-btn cx-btn--quiet mt-1 underline">
              <Download className="h-5 w-5" aria-hidden /> نزّل نموذج الإكسل
            </button>
          }
        />
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <button onClick={() => go('money')} className="cx-card cx-card--strong p-4 text-start">
              <div className="text-[15px] font-bold t-2">{pending < 0 ? 'عليك' : 'مستحق لك'}</div>
              <div className="t-money text-[32px] leading-tight" style={pending < 0 ? { color: 'var(--bad-text)' } : undefined}>
                {formatCurrency(Math.abs(pending))}
              </div>
              <div className="text-[14px] t-2">
                {settlements[0] ? `آخر تحويل ${formatDateTime(settlements[0].created_at)}` : 'لسه متحوّلكش فلوس قبل كده'} · إزاي اتحسب ←
              </div>
            </button>
            <div className="cx-card p-4">
              <h2 className="mb-2 text-[17px] font-extrabold">محتاج انتباهك</h2>
              {c.returned || c.postponed ? (
                <div className="grid grid-cols-2 gap-2">
                  <Stat value={c.returned} label="رجعت ولسه موصلتلكش" onClick={() => go('list', 'attention')} />
                  <Stat value={c.postponed} label="متأجلة" onClick={() => go('list', 'attention')} />
                </div>
              ) : (
                <div className="flex items-center gap-2 text-[15px] t-2">
                  <Check className="h-5 w-5" aria-hidden /> مفيش مرتجعات ولا شحنات متأجلة دلوقتي
                </div>
              )}
            </div>
          </div>
          <div className="cx-card p-4">
            <h2 className="mb-2 text-[17px] font-extrabold">شحناتك</h2>
            <div className="grid grid-cols-3 gap-2">
              <Stat value={c.today} label="اتضافت النهارده" onClick={() => go('list', 'today')} />
              <Stat value={c.on_way} label="في الطريق" onClick={() => go('list', 'on_way')} />
              <Stat value={c.delivered} label="اتسلّمت" onClick={() => go('list', 'delivered')} />
            </div>
          </div>
          <button onClick={() => go('list', 'all', true)} className="cx-btn cx-btn--line w-full !justify-start t-2">
            <Search className="h-5 w-5" aria-hidden /> دوّر برقم البوليصة أو اسم العميل أو موبايله
          </button>
        </>
      )}
      {user && <NotificationsPrompt text="فعّل الإشعارات عشان يوصلك تحديث كل شحنة وتحويل فلوسك أول بأول" />}
    </div>
  );
}

function ListTab({ filter, setFilter, focusSearch, open, print }) {
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [phase, setPhase] = useState('loading'); // loading | ready | failed
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(''); // print | excel
  const [picked, setPicked] = useState(() => new Set());
  const searchRef = useRef(null);
  const seq = useRef(0);

  async function load(offset = 0) {
    const my = ++seq.current;
    offset ? setMore(true) : setPhase('loading');
    try {
      const res = await apiRequest(listUrl(filter, search, `&limit=${PAGE}&offset=${offset}`));
      if (my !== seq.current) return; // an older search answered late
      setRows((r) => (offset ? [...r, ...res.shipments] : res.shipments));
      setTotal(res.total ?? res.shipments.length);
      setPhase('ready');
    } catch {
      if (my === seq.current) setPhase(offset ? 'ready' : 'failed');
    } finally {
      setMore(false);
    }
  }
  useEffect(() => {
    setPicked(new Set());
    const t = setTimeout(() => load(0), search ? 300 : 0);
    return () => clearTimeout(t);
  }, [filter, search]);
  useEffect(() => {
    if (focusSearch) searchRef.current?.focus();
  }, [focusSearch]);

  async function allMatching() {
    return (await apiRequest(listUrl(filter, search))).shipments;
  }
  async function printAll() {
    setBusy('print');
    try {
      print(picked.size ? rows.filter((r) => picked.has(r.id)) : await allMatching());
    } catch {
      alert('مقدرناش نجهّز البوالص. جرّب تاني.');
    } finally {
      setBusy('');
    }
  }
  async function exportExcel() {
    setBusy('excel');
    try {
      const list = picked.size ? rows.filter((r) => picked.has(r.id)) : await allMatching();
      const ws = XLSX.utils.json_to_sheet(
        list.map((s) => ({
          'رقم البوليصة': s.tracking_number,
          العميل: s.recipient_name,
          الموبايل: s.recipient_phone,
          المنطقة: area(s),
          'مبلغ التحصيل': s.payment_type === 'cod' ? s.cod_amount : 0,
          الحالة: (STATUS_TEXT[displayStatus(s)] || [s.status])[0],
          'سبب المرتجع': s.status === 'returned' ? REASONS[s.return_reason]?.[0] || '' : '',
          'تاريخ الإضافة': s.created_at,
        })),
      );
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'الشحنات');
      XLSX.writeFile(wb, `شحناتي-${new Date().toLocaleDateString('en-CA')}.xlsx`);
    } catch {
      alert('مقدرناش ننزّل الشيت. جرّب تاني.');
    } finally {
      setBusy('');
    }
  }
  const toggle = (id) =>
    setPicked((p) => {
      const n = new Set(p);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const allPicked = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const n = picked.size || total;

  return (
    <div className="space-y-3">
      <input
        ref={searchRef}
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="رقم البوليصة · اسم العميل · موبايله"
        aria-label="دوّر على شحنة"
        className="cx-input"
      />
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="فلتر الشحنات">
        {FILTERS.map(([id, label]) => (
          <button key={id} className="cx-chip" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>
      {phase === 'failed' ? (
        <ErrorBox text="مقدرناش نجيب الشحنات." onRetry={() => load(0)} />
      ) : phase === 'loading' ? (
        <Skeleton />
      ) : rows.length === 0 ? (
        <Empty
          title={search ? `مفيش شحنة بـ «${search}»` : filter === 'attention' ? 'مفيش حاجة محتاجة انتباهك' : 'مفيش شحنات هنا'}
          text={search ? 'اتأكد من الرقم أو الاسم، أو دوّر في «الكل».' : filter === 'all' ? 'أول شحنة تضيفها هتظهر هنا.' : ''}
          action={
            filter !== 'all' || search ? (
              <button
                className="cx-btn cx-btn--line mt-1"
                onClick={() => {
                  setSearch('');
                  setFilter('all');
                }}
              >
                عرض كل الشحنات
              </button>
            ) : null
          }
        />
      ) : (
        <>
          <div className="cx-banner cx-banner--info flex-wrap items-center">
            <span className="flex-1">{picked.size ? `محدد ${ships(picked.size)}` : `${ships(total)}`}</span>
            <button onClick={printAll} disabled={!!busy} className="cx-btn cx-btn--primary !min-h-11 text-[15px]">
              {busy === 'print' ? <span className="spin" aria-hidden /> : <Printer className="h-5 w-5" aria-hidden />} اطبع {waybills(n)}
            </button>
            <button onClick={exportExcel} disabled={!!busy} className="cx-btn cx-btn--line !min-h-11 text-[15px]">
              {busy === 'excel' ? <span className="spin" aria-hidden /> : <FileSpreadsheet className="h-5 w-5" aria-hidden />} نزّل إكسل
            </button>
          </div>
          {/* phone: cards */}
          <ul className="space-y-2 md:hidden">
            {rows.map((s) => (
              <li key={s.id} className="cx-card flex items-stretch">
                <label className="flex items-center px-3" aria-label={`حدد ${s.recipient_name}`}>
                  <input type="checkbox" className="cx-check" checked={picked.has(s.id)} onChange={() => toggle(s.id)} />
                </label>
                <button
                  className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent py-3 pe-4 text-start"
                  style={{ color: 'inherit', font: 'inherit' }}
                  onClick={() => open(s.id)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate text-[17px] font-extrabold">{s.recipient_name}</div>
                      <div className="truncate text-[14px] t-2">{area(s)}</div>
                    </div>
                    <div className="t-money shrink-0 text-[17px]">{s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : 'مدفوعة'}</div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <StatusPill s={s} />
                    <ReasonPill s={s} />
                    {s.status === 'returned' && !s.returned_to_merchant_at && (
                      <span className="cx-pill">{s.return_received_at ? 'في المكتب' : 'مع المندوب'}</span>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {/* desktop: table */}
          <div className="cx-card hidden overflow-hidden md:block">
            <table className="cx-table">
              <thead>
                <tr>
                  <th className="w-12">
                    <input
                      type="checkbox"
                      className="cx-check"
                      aria-label="حدد كل اللي ظاهر"
                      checked={allPicked}
                      onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((r) => r.id)))}
                    />
                  </th>
                  <th>البوليصة</th>
                  <th>العميل</th>
                  <th>المنطقة</th>
                  <th>المبلغ</th>
                  <th>الحالة</th>
                  <th>السبب / مكانه</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <input
                        type="checkbox"
                        className="cx-check"
                        aria-label={`حدد ${s.recipient_name}`}
                        checked={picked.has(s.id)}
                        onChange={() => toggle(s.id)}
                      />
                    </td>
                    <td>
                      <button
                        className="cursor-pointer border-0 bg-transparent p-0 font-bold underline"
                        style={{ color: 'inherit', font: 'inherit' }}
                        onClick={() => open(s.id)}
                        dir="ltr"
                      >
                        {s.tracking_number}
                      </button>
                    </td>
                    <td className="font-bold">{s.recipient_name}</td>
                    <td className="t-2">{area(s)}</td>
                    <td className="t-money">{s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : 'مدفوعة'}</td>
                    <td>
                      <StatusPill s={s} />
                    </td>
                    <td className="t-2">
                      {s.status === 'returned'
                        ? `${REASONS[s.return_reason]?.[0] || ''}${s.returned_to_merchant_at ? '' : s.return_received_at ? ' · في المكتب' : ' · مع المندوب'}`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-center text-[14px] t-2">
            معروض {num(rows.length)} من {num(total)}
          </div>
          {rows.length < total && (
            <button onClick={() => load(rows.length)} disabled={more} className="cx-btn cx-btn--line w-full">
              {more && <span className="spin" aria-hidden />} عرض المزيد
            </button>
          )}
        </>
      )}
    </div>
  );
}

function MoneyTab({ data, onRetry, openSettlement }) {
  if (data.phase === 'loading') return <Skeleton />;
  if (data.phase === 'failed') return <ErrorBox text="مقدرناش نجيب حساب الفلوس." onRetry={onRetry} />;
  const { stats: st, settlements } = data;
  const pending = Number(st.pending_payout || 0);
  const line = (label, value, sign = '') => (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span>{label}</span>
      <span className="t-money">
        {sign}
        {formatCurrency(value)}
      </span>
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="cx-card cx-card--strong p-4">
        <div className="text-[15px] font-bold t-2">{pending < 0 ? 'عليك' : 'مستحق لك'}</div>
        <div className="t-money text-[34px] leading-tight" style={pending < 0 ? { color: 'var(--bad-text)' } : undefined}>
          {formatCurrency(Math.abs(pending))}
        </div>
        <div className="text-[14px] t-2">
          بيتحوّل من المكتب · {settlements[0] ? `آخر تحويل ${formatDateTime(settlements[0].created_at)}` : 'لسه متحوّلكش فلوس قبل كده'}
        </div>
      </div>
      <div className="cx-card p-4 text-[15px]">
        <h2 className="mb-1 text-[17px] font-extrabold">إزاي اتحسب</h2>
        {line(`اتحصّل من العملاء (${ships(Number(st.pending_delivered_count || 0))})`, st.pending_collected || 0)}
        {line('مصاريف الشحن', st.pending_delivery_fees || 0, '− ')}
        {Number(st.pending_return_charges || 0) !== 0 && line(`مصاريف المرتجعات (${num(st.pending_returned_count)})`, st.pending_return_charges || 0, '− ')}
        <div className="mt-1 flex items-baseline justify-between gap-3 border-t pt-2 font-extrabold" style={{ borderColor: 'var(--line-strong)' }}>
          <span>{pending < 0 ? 'عليك' : 'صافي ليك'}</span>
          <span className="t-money">{formatCurrency(Math.abs(pending))}</span>
        </div>
      </div>
      <h2 className="pt-1 text-[17px] font-extrabold">التحويلات اللي فاتت</h2>
      {settlements.length === 0 ? (
        <Empty title="لسه متحوّلكش فلوس قبل كده" text="أول ما المكتب يحوّلك هتلاقي التحويل هنا بالتاريخ وعدد الشحنات." />
      ) : (
        <ul className="cx-card">
          {settlements.map((st2, i) => (
            <li key={st2.id} style={i ? { borderTop: '1px solid var(--line)' } : undefined}>
              <button
                onClick={() => openSettlement(st2)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-3 text-start"
                style={{ color: 'inherit', font: 'inherit' }}
              >
                <div>
                  <div className="text-[15px] font-bold">{formatDateTime(st2.created_at)}</div>
                  <div className="text-[14px] t-2">
                    {ships(st2.shipments_count)}
                    {st2.payment_method ? ` · ${st2.payment_method}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="t-money text-[17px]">{formatCurrency(st2.net_amount)}</span>
                  <ChevronLeft className="h-5 w-5 t-2" aria-hidden />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// One payout: which shipments it paid for, and how the amount adds up (same split as the money tab).
function SettlementScreen({ st, back, open }) {
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    apiRequest(`/api/shipments?settlement_id=${st.id}`)
      .then((r) => setRows(r.shipments))
      .catch(() => setFailed(true));
  };
  useEffect(load, [st.id]);

  const collectedOf = (s) => (s.status === 'delivered' && s.payment_type === 'cod' ? Number(s.cod_amount) : 0);
  const sum = (f) => (rows || []).reduce((a, s) => a + f(s), 0);
  const delivered = (rows || []).filter((s) => s.status === 'delivered');
  const returned = (rows || []).filter((s) => s.status === 'returned' && Number(s.merchant_net) !== 0);
  const collected = sum(collectedOf);
  const fees = delivered.reduce((a, s) => a + collectedOf(s) - Number(s.merchant_net), 0);
  const returnCharges = returned.reduce((a, s) => a - Number(s.merchant_net), 0);
  const net = Number(st.net_amount);

  function exportExcel() {
    const ws = XLSX.utils.json_to_sheet(
      rows.map((s) => ({
        'رقم البوليصة': s.tracking_number,
        العميل: s.recipient_name,
        المنطقة: area(s),
        الحالة: (STATUS_TEXT[displayStatus(s)] || [s.status])[0],
        اتحصّل: collectedOf(s),
        'صافي ليك': Number(s.merchant_net),
      })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'التحويل');
    XLSX.writeFile(wb, `تحويل-${st.reference_no}.xlsx`);
  }
  const line = (label, value, sign = '') => (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span>{label}</span>
      <span className="t-money">
        {sign}
        {formatCurrency(value)}
      </span>
    </div>
  );

  return (
    <>
      <TopBar title="تفاصيل التحويل" onBack={back} />
      <main className="mx-auto max-w-2xl space-y-3 px-4 pt-4 pb-10">
        <div className="cx-card cx-card--strong p-4">
          <div className="text-[15px] font-bold t-2">{net < 0 ? 'اتخصم منك' : 'اتحوّلك'}</div>
          <div className="t-money text-[34px] leading-tight">{formatCurrency(Math.abs(net))}</div>
          <div className="text-[14px] t-2">
            {formatDateTime(st.created_at)} · {st.payment_method}
          </div>
          <div className="text-[14px] t-2">
            رقم التحويل <bdi dir="ltr">{st.reference_no}</bdi>
          </div>
        </div>
        {failed ? (
          <ErrorBox text="مقدرناش نجيب شحنات التحويل ده." onRetry={load} />
        ) : !rows ? (
          <Skeleton />
        ) : (
          <>
            <div className="cx-card p-4 text-[15px]">
              <h2 className="mb-1 text-[17px] font-extrabold">إزاي اتحسب</h2>
              {line(`اتحصّل من العملاء (${ships(delivered.length)})`, collected)}
              {line('مصاريف الشحن', fees, '− ')}
              {returnCharges !== 0 && line(`مصاريف المرتجعات (${num(returned.length)})`, returnCharges, '− ')}
              <div className="mt-1 flex items-baseline justify-between gap-3 border-t pt-2 font-extrabold" style={{ borderColor: 'var(--line-strong)' }}>
                <span>{net < 0 ? 'عليك' : 'صافي ليك'}</span>
                <span className="t-money">{formatCurrency(Math.abs(net))}</span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 pt-1">
              <h2 className="text-[17px] font-extrabold">الشحنات اللي في التحويل ({num(rows.length)})</h2>
              {rows.length > 0 && (
                <button onClick={exportExcel} className="cx-btn cx-btn--line !min-h-11 text-[15px]">
                  <FileSpreadsheet className="h-5 w-5" aria-hidden /> نزّل إكسل
                </button>
              )}
            </div>
            {rows.length === 0 ? (
              <Empty title="مفيش شحنات ظاهرة للتحويل ده" text="لو محتاج تفاصيله كلّم المكتب وقولهم رقم التحويل." />
            ) : (
              <ul className="cx-card">
                {rows.map((s, i) => {
                  const n = Number(s.merchant_net);
                  return (
                    <li key={s.id} style={i ? { borderTop: '1px solid var(--line)' } : undefined}>
                      <button
                        onClick={() => open(s.id)}
                        className="flex w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent p-3 text-start"
                        style={{ color: 'inherit', font: 'inherit' }}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[16px] font-bold">{s.recipient_name}</div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[14px] t-2">
                            <bdi dir="ltr">{s.tracking_number}</bdi>
                            <StatusPill s={s} />
                          </div>
                        </div>
                        <span className="t-money shrink-0 text-[16px]" style={n < 0 ? { color: 'var(--bad-text)' } : undefined}>
                          {n < 0 ? '− ' : ''}
                          {formatCurrency(Math.abs(n))}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </main>
    </>
  );
}

function ProfileTab({ user, theme, setTheme, onOpenPublicTrack, onLogout }) {
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <div className="cx-card p-4">
        <div className="text-[19px] font-extrabold">{user.store_name || user.name}</div>
        <div className="text-[15px] t-2">
          {user.name} · <bdi dir="ltr">{user.email}</bdi>
        </div>
      </div>
      <NotificationsPrompt text="فعّل الإشعارات عشان يوصلك تحديث كل شحنة وتحويل فلوسك أول بأول" />
      <div className="cx-card space-y-2 p-4">
        <div className="text-[15px] font-bold" id="mx-theme">
          المظهر
        </div>
        <div className="cx-seg" role="radiogroup" aria-labelledby="mx-theme">
          <button role="radio" aria-checked={theme === 'light'} onClick={() => setTheme('light')}>
            فاتح
          </button>
          <button role="radio" aria-checked={theme === 'dark'} onClick={() => setTheme('dark')}>
            غامق
          </button>
        </div>
      </div>
      <InstallAppButton />
      {onOpenPublicTrack && (
        <button onClick={onOpenPublicTrack} className="cx-btn cx-btn--line w-full">
          <Search className="h-5 w-5" aria-hidden /> صفحة التتبع للعملاء
        </button>
      )}
      <button onClick={onLogout} className="cx-btn cx-btn--line w-full" style={{ color: 'var(--bad-text)' }}>
        <LogOut className="h-5 w-5" aria-hidden /> تسجيل الخروج
      </button>
    </div>
  );
}

// ---------- screens over the tabs ----------
function DetailScreen({ id, back, print }) {
  const [s, setS] = useState(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const load = () => {
    setFailed(false);
    apiRequest(`/api/shipments/${id}`)
      .then((r) => setS(r.shipment))
      .catch(() => setFailed(true));
  };
  useEffect(load, [id]);

  const latestNote = ownNote(s?.events?.find((e) => e.status === s.status && e.note)?.note);
  const net = Number(s?.merchant_net || 0);
  return (
    <>
      <TopBar title={s ? <bdi dir="ltr">{s.tracking_number}</bdi> : 'الشحنة'} onBack={back}>
        {s && (
          <button onClick={() => print([s])} className="cx-btn cx-btn--quiet !px-2" aria-label="اطبع البوليصة">
            <Printer className="h-5 w-5" />
          </button>
        )}
      </TopBar>
      <main className="mx-auto max-w-2xl space-y-3 px-4 pt-4 pb-10">
        {failed ? (
          <ErrorBox text="مقدرناش نجيب الشحنة دي." onRetry={load} />
        ) : !s ? (
          <Skeleton />
        ) : (
          <>
            <div>
              <div className="t-title">{s.recipient_name}</div>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <StatusPill s={s} />
              </div>
            </div>
            {s.status === 'returned' && (
              <div className="cx-banner cx-banner--bad">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                <div>
                  <div className="text-[16px]">
                    السبب: {REASONS[s.return_reason] ? `${REASONS[s.return_reason][0]} — ${REASONS[s.return_reason][1]}` : 'متسجّلش سبب'}
                  </div>
                  {latestNote && <div className="mt-1 font-semibold">ملاحظة: «{latestNote}»</div>}
                </div>
              </div>
            )}
            {s.status === 'postponed' && (
              <div className="cx-banner cx-banner--warn">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                <div>العميل طلب يأجّل الاستلام{latestNote ? ` — «${latestNote}»` : ''}</div>
              </div>
            )}
            {s.status === 'returned' && (
              <div className="cx-card p-4">
                <div className="text-[14px] t-2">المرتجع فين</div>
                <div className="text-[17px] font-extrabold">
                  {s.returned_to_merchant_at
                    ? `وصلك ${formatDateTime(s.returned_to_merchant_at)}`
                    : s.return_received_at
                      ? 'في المكتب — جاهز يترجعلك'
                      : 'لسه مع المندوب، هيسلّمه للمكتب'}
                </div>
              </div>
            )}
            <div className="cx-card p-4 text-[15px]">
              <div className="flex justify-between gap-3 py-1">
                <span className="t-2">العميل هيدفع</span>
                <span className="t-money">{s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : 'مدفوعة'}</span>
              </div>
              {['delivered', 'returned'].includes(s.status) ? (
                <div className="flex justify-between gap-3 border-t pt-2 font-extrabold" style={{ borderColor: 'var(--line)' }}>
                  <span>{net < 0 ? 'اتخصم منك' : 'صافي ليك'}</span>
                  <span className="t-money">{formatCurrency(Math.abs(net))}</span>
                </div>
              ) : (
                <div className="flex justify-between gap-3 py-1">
                  <span className="t-2">مصاريف الشحن</span>
                  <span className="t-money">{formatCurrency(s.shipping_fee)}</span>
                </div>
              )}
            </div>
            <div className="cx-card space-y-1 p-4 text-[15px]">
              <div className="font-extrabold">{area(s)}</div>
              <div className="t-2">{s.recipient_address}</div>
              <div className="t-2">
                <bdi dir="ltr">{s.recipient_phone}</bdi> · {s.item_description}
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <a href={whatsappToCustomer(s)} target="_blank" rel="noreferrer" className="cx-btn cx-btn--line">
                <MessageCircle className="h-5 w-5" aria-hidden /> ابعت رابط التتبع للعميل
              </a>
              <button
                className="cx-btn cx-btn--line"
                onClick={() =>
                  navigator.clipboard?.writeText(trackingUrl(s.tracking_number)).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  )
                }
              >
                {copied ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />}
                {copied ? 'اتنسخ' : 'انسخ رابط التتبع'}
              </button>
            </div>
            <h2 className="pt-1 text-[17px] font-extrabold">اللي حصل للشحنة</h2>
            <ol className="cx-card space-y-3 p-4" style={{ borderInlineStart: '3px solid var(--line-strong)' }}>
              {(s.events || []).map((e) => (
                <li key={e.id}>
                  <div className="text-[15px] font-bold">
                    {(STATUS_TEXT[e.status] || [e.status])[0]} · <span className="font-semibold t-2">{formatDateTime(e.created_at)}</span>
                  </div>
                  {e.note && <div className="text-[14px] t-2">{e.note}</div>}
                </li>
              ))}
            </ol>
          </>
        )}
      </main>
    </>
  );
}

function NewShipmentScreen({ user, zones, back, print, onAdded }) {
  const blank = {
    recipient_name: '',
    recipient_phone: '',
    zone_id: '',
    recipient_city: '',
    recipient_address: '',
    item_description: '',
    payment_type: 'cod',
    cod_amount: '',
    weight_kg: '1',
    pieces_count: '1',
    notes: '',
    allow_open: true,
    fragile: false,
  };
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState('');
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const zone = zones.find((z) => String(z.id) === String(f.zone_id));
  const fee = feeFor(zone, f.weight_kg, user.custom_discount);
  const cod = f.payment_type === 'cod' ? Number(f.cod_amount) || 0 : 0;

  async function submit(e) {
    e.preventDefault();
    const phone = cleanPhone(f.recipient_phone);
    const issues = rowIssues({ ...f, recipient_phone: phone, zone_name: zone?.name || '' }, zone);
    const err = {};
    for (const i of issues) {
      if (i.includes('اسم')) err.recipient_name = i;
      else if (i.includes('الموبايل')) err.recipient_phone = i;
      else if (i.includes('العنوان')) err.recipient_address = i;
      else err.zone_id = 'اختار المحافظة';
    }
    if (!f.item_description.trim()) err.item_description = 'اكتب المحتوى (مثلاً: طقم ملابس)';
    if (f.payment_type === 'cod' && !(Number(f.cod_amount) > 0)) err.cod_amount = 'اكتب المبلغ اللي العميل هيدفعه';
    setErrors(err);
    if (Object.keys(err).length) return document.getElementById(`mx-${Object.keys(err)[0]}`)?.focus();
    setSaving(true);
    setFailed('');
    try {
      const res = await apiRequest('/api/shipments', {
        method: 'POST',
        body: {
          ...f,
          recipient_phone: phone,
          zone_id: Number(f.zone_id),
          cod_amount: cod,
          weight_kg: Number(f.weight_kg) || 1,
          pieces_count: Number(f.pieces_count) || 1,
        },
      });
      setDone(res.shipment);
      onAdded();
    } catch (err2) {
      setFailed(err2.message);
    } finally {
      setSaving(false);
    }
  }

  const field = (k, label, input) => (
    <div>
      <label htmlFor={`mx-${k}`} className="mb-1 block text-[15px] font-bold">
        {label}
      </label>
      {input}
      {errors[k] && (
        <div id={`mx-${k}-err`} className="cx-field-error">
          {errors[k]}
        </div>
      )}
    </div>
  );
  const inputProps = (k) => ({
    id: `mx-${k}`,
    value: f[k],
    onChange: set(k),
    className: 'cx-input',
    'aria-invalid': !!errors[k],
    'aria-describedby': errors[k] ? `mx-${k}-err` : undefined,
  });

  if (done) {
    return (
      <>
        <TopBar title="شحنة جديدة" onBack={back} />
        <main className="mx-auto max-w-xl space-y-3 px-4 pt-6">
          <div className="cx-banner cx-banner--ok text-[16px]" role="status">
            <Check className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div>
              اتضافت شحنة {done.recipient_name} — رقمها <bdi dir="ltr">{done.tracking_number}</bdi>
            </div>
          </div>
          <button onClick={() => print([done])} className="cx-btn cx-btn--primary cx-btn--lg w-full">
            <Printer className="h-5 w-5" aria-hidden /> اطبع البوليصة
          </button>
          <button
            onClick={() => {
              setF({ ...blank, zone_id: f.zone_id });
              setDone(null);
            }}
            className="cx-btn cx-btn--line w-full"
          >
            <Plus className="h-5 w-5" aria-hidden /> أضف شحنة كمان
          </button>
        </main>
      </>
    );
  }
  return (
    <>
      <TopBar title="شحنة جديدة" onBack={back} />
      <form onSubmit={submit} noValidate className="mx-auto max-w-xl space-y-3 px-4 pt-4 pb-40">
        {failed && <ErrorBox text={`الشحنة متضافتش: ${failed}`} />}
        {field('recipient_name', 'اسم العميل', <input {...inputProps('recipient_name')} dir="auto" autoComplete="off" />)}
        {field(
          'recipient_phone',
          'موبايل العميل',
          <input {...inputProps('recipient_phone')} type="tel" inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" className="cx-input text-end" />,
        )}
        <div className="grid grid-cols-2 gap-3">
          {field(
            'zone_id',
            'المحافظة',
            <select {...inputProps('zone_id')}>
              <option value="">اختار</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </select>,
          )}
          {field('recipient_city', 'المنطقة', <input {...inputProps('recipient_city')} placeholder="مدينة نصر" />)}
        </div>
        {field('recipient_address', 'العنوان بالتفصيل', <textarea {...inputProps('recipient_address')} rows={2} />)}
        {field('item_description', 'المحتوى', <input {...inputProps('item_description')} placeholder="طقم ملابس مقاس L" />)}
        <div className="cx-seg" role="radiogroup" aria-label="طريقة الدفع">
          <button type="button" role="radio" aria-checked={f.payment_type === 'cod'} onClick={() => setF((x) => ({ ...x, payment_type: 'cod' }))}>
            العميل هيدفع عند الاستلام
          </button>
          <button type="button" role="radio" aria-checked={f.payment_type === 'prepaid'} onClick={() => setF((x) => ({ ...x, payment_type: 'prepaid' }))}>
            مدفوعة
          </button>
        </div>
        {f.payment_type === 'cod' &&
          field(
            'cod_amount',
            'العميل هيدفع كام؟ (ج.م)',
            <input {...inputProps('cod_amount')} type="number" inputMode="decimal" min="0" dir="ltr" className="cx-input text-end" />,
          )}
        <div className="cx-banner cx-banner--info" aria-live="polite">
          {zone
            ? `مصاريف الشحن ${formatCurrency(fee)} بتتخصم منك · صافيك ${cod - fee < 0 ? 'عليك ' : ''}${formatCurrency(Math.abs(cod - fee))}`
            : 'اختار المحافظة عشان نحسبلك مصاريف الشحن'}
        </div>
        <details className="cx-card p-3">
          <summary className="cursor-pointer text-[15px] font-bold">تفاصيل أكتر (الوزن، عدد القطع، ملاحظات)</summary>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              {field(
                'weight_kg',
                'الوزن (كجم)',
                <input {...inputProps('weight_kg')} type="number" inputMode="decimal" min="0.1" step="0.1" dir="ltr" className="cx-input text-end" />,
              )}
              {field(
                'pieces_count',
                'عدد القطع',
                <input {...inputProps('pieces_count')} type="number" inputMode="numeric" min="1" dir="ltr" className="cx-input text-end" />,
              )}
            </div>
            {field('notes', 'ملاحظات للمندوب', <input {...inputProps('notes')} placeholder="اتصل قبل ما توصل" />)}
            <label className="flex min-h-11 items-center gap-3 text-[15px] font-bold">
              <input type="checkbox" className="cx-check" checked={f.allow_open} onChange={set('allow_open')} /> مسموح العميل يفتح الشحنة
            </label>
            <label className="flex min-h-11 items-center gap-3 text-[15px] font-bold">
              <input type="checkbox" className="cx-check" checked={f.fragile} onChange={set('fragile')} /> قابلة للكسر
            </label>
          </div>
        </details>
        <BottomBar width="max-w-xl">
          <button type="submit" disabled={saving} className="cx-btn cx-btn--primary cx-btn--lg">
            {saving && <span className="spin" aria-hidden />} أضف الشحنة
          </button>
        </BottomBar>
      </form>
    </>
  );
}

function ImportScreen({ user, zones, back, print, onAdded }) {
  const [file, setFile] = useState('');
  const [rows, setRows] = useState([]);
  const [fixes, setFixes] = useState({}); // row index -> zone id chosen here
  const [onlyBad, setOnlyBad] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  const checked = useMemo(
    () =>
      rows.map((r, i) => {
        const zone = fixes[i] ? zones.find((z) => String(z.id) === String(fixes[i])) : matchZone(zones, r.zone_name);
        const issues = rowIssues(r, zone);
        return { ...r, _i: i, _line: i + 2, _zone: zone, _issues: issues };
      }),
    [rows, fixes, zones],
  );
  const good = checked.filter((r) => !r._issues.length);
  const bad = checked.filter((r) => r._issues.length);
  const totalCod = good.reduce((a, r) => a + (r.payment_type === 'cod' ? Number(r.cod_amount) || 0 : 0), 0);

  function read(e) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setError('');
    setResult(null);
    setFixes({});
    setFile(f.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const wb = XLSX.read(new Uint8Array(ev.target.result), { type: 'array' });
        const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
        if (!raw.length) {
          setRows([]);
          return setError('الشيت فاضي، مفيهوش ولا صف.');
        }
        setRows(raw.map(mapRawRow));
      } catch {
        setRows([]);
        setError('الملف ده مش شيت إكسل. ارفع ملف ‎.xlsx أو ‎.xls أو ‎.csv.');
      }
    };
    reader.readAsArrayBuffer(f);
  }

  function downloadBad() {
    const ws = XLSX.utils.json_to_sheet(
      bad.map((r) => ({
        'اسم المستلم': r.recipient_name,
        'رقم الهاتف': r.recipient_phone,
        المحافظة: r.zone_name,
        المدينة: r.recipient_city,
        العنوان: r.recipient_address,
        'وصف الشحنة': r.item_description,
        'مبلغ التحصيل': r.cod_amount,
        'طريقة الدفع': r.payment_type === 'prepaid' ? 'مدفوع مسبقاً' : 'دفع عند الاستلام',
        الوزن: r.weight_kg,
        'عدد القطع': r.pieces_count,
        ملاحظات: r.notes,
        المشكلة: r._issues.join('، '),
      })),
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'الشحنات');
    XLSX.writeFile(wb, 'شحنات-محتاجة-تصليح.xlsx');
  }

  async function add() {
    setSaving(true);
    setError('');
    try {
      const res = await apiRequest('/api/shipments/bulk', {
        method: 'POST',
        body: { rows: good.map((r) => ({ ...r, zone_id: r._zone.id })), default_merchant_id: user.merchant_id },
      });
      setResult(res);
      onAdded();
    } catch (err) {
      setError(`متضافش حاجة: ${err.message}. الصفوف لسه موجودة، جرّب تاني.`);
    } finally {
      setSaving(false);
    }
  }

  const shown = onlyBad ? bad : checked;
  return (
    <>
      <TopBar title={rows.length && !result ? 'مراجعة الشيت قبل الإضافة' : 'رفع شيت إكسل'} onBack={back} />
      <main className="mx-auto max-w-5xl space-y-3 px-4 pt-4 pb-40">
        {result ? (
          <>
            <div className="cx-banner cx-banner--ok text-[16px]" role="status">
              <Check className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> اتضافت {ships(result.total_imported)}
            </div>
            {result.errors?.length > 0 && (
              <ErrorBox text={`${ships(result.errors.length)} متضافتش: ${result.errors.map((e) => `صف ${e.row}: ${e.reason}`).join(' · ')}`} />
            )}
            {result.total_imported > 0 && (
              <button onClick={() => print(result.created)} className="cx-btn cx-btn--primary cx-btn--lg w-full">
                <Printer className="h-5 w-5" aria-hidden /> اطبع {waybills(result.total_imported)} (٢ في الورقة)
              </button>
            )}
            <button
              onClick={() => {
                setRows([]);
                setResult(null);
                setFile('');
              }}
              className="cx-btn cx-btn--line w-full"
            >
              ارفع شيت تاني
            </button>
          </>
        ) : (
          <>
            <div className="cx-card flex flex-wrap items-center gap-3 p-4">
              <label className="cx-btn cx-btn--primary cursor-pointer">
                <Upload className="h-5 w-5" aria-hidden /> {file ? 'اختار ملف تاني' : 'اختار ملف الإكسل'}
                <input type="file" accept=".xlsx,.xls,.csv" onChange={read} className="sr-only" />
              </label>
              {file && <bdi className="text-[15px] font-bold t-2">{file}</bdi>}
              <button onClick={() => downloadTemplate(zones)} className="cx-btn cx-btn--quiet underline">
                <Download className="h-5 w-5" aria-hidden /> نزّل النموذج
              </button>
            </div>
            {error && <ErrorBox text={error} />}
            {!rows.length && !error && (
              <Empty title="ارفع شيت فيه شحناتك" text="كل صف شحنة: اسم العميل، الموبايل، المحافظة، العنوان، المحتوى والمبلغ. هنراجعه معاك قبل ما يتضاف." />
            )}
            {rows.length > 0 && (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="cx-card p-3">
                    <div className="t-money text-[24px]">{num(good.length)}</div>
                    <div className="text-[14px] font-bold t-2">سليمة</div>
                  </div>
                  <div className="cx-card p-3" style={bad.length ? { borderColor: 'var(--bad)' } : undefined}>
                    <div className="t-money text-[24px]">{num(bad.length)}</div>
                    <div className="text-[14px] font-bold t-2">فيها مشكلة</div>
                  </div>
                  <div className="cx-card p-3">
                    <div className="t-money text-[19px] leading-snug">{formatCurrency(totalCod)}</div>
                    <div className="text-[14px] font-bold t-2">إجمالي التحصيل</div>
                  </div>
                </div>
                {!good.length && <ErrorBox text="ولا صف سليم. غالباً أسماء الأعمدة مختلفة — نزّل النموذج وانقل بياناتك فيه." />}
                <div className="flex flex-wrap gap-2" role="group" aria-label="عرض الصفوف">
                  <button className="cx-chip" aria-pressed={!onlyBad} onClick={() => setOnlyBad(false)}>
                    الكل ({num(checked.length)})
                  </button>
                  <button className="cx-chip" aria-pressed={onlyBad} onClick={() => setOnlyBad(true)} disabled={!bad.length}>
                    فيها مشكلة ({num(bad.length)})
                  </button>
                </div>
                <div className="cx-card overflow-x-auto">
                  <table className="cx-table min-w-[720px]">
                    <thead>
                      <tr>
                        <th>صف</th>
                        <th>المشكلة</th>
                        <th>العميل</th>
                        <th>الموبايل</th>
                        <th>المحافظة</th>
                        <th>المبلغ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shown.slice(0, 300).map((r) => (
                        <tr key={r._i} className={r._issues.length ? 'is-bad' : ''}>
                          <td>{r._line}</td>
                          <td className="font-bold" style={r._issues.length ? { color: 'var(--bad-text)' } : undefined}>
                            {r._issues.join('، ') || '—'}
                          </td>
                          <td className="font-bold">{r.recipient_name || '—'}</td>
                          <td>
                            <bdi dir="ltr">{r.recipient_phone || '—'}</bdi>
                          </td>
                          <td>
                            {r._zone && !fixes[r._i] ? (
                              r._zone.name
                            ) : (
                              <select
                                className="cx-input !min-h-10 !py-1"
                                aria-label={`المحافظة لصف ${r._line}`}
                                value={fixes[r._i] || ''}
                                onChange={(e) => setFixes((x) => ({ ...x, [r._i]: e.target.value }))}
                              >
                                <option value="">{r.zone_name ? `«${r.zone_name}» — اختار` : 'اختار'}</option>
                                {zones.map((z) => (
                                  <option key={z.id} value={z.id}>
                                    {z.name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                          <td className="t-money">{r.payment_type === 'cod' ? formatCurrency(r.cod_amount) : 'مدفوعة'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {shown.length > 300 && <div className="p-3 text-center text-[14px] t-2">معروض أول ٣٠٠ صف من {num(shown.length)}</div>}
                </div>
              </>
            )}
          </>
        )}
      </main>
      {rows.length > 0 && !result && (
        <BottomBar width="max-w-5xl">
          <div className="grid gap-2 sm:flex">
            <button onClick={add} disabled={!good.length || saving} className="cx-btn cx-btn--primary cx-btn--lg flex-1">
              {saving ? (
                <>
                  <span className="spin" aria-hidden /> بيضيف… متقفلش الصفحة
                </>
              ) : (
                `أضف ${ships(good.length)}`
              )}
            </button>
            {bad.length > 0 && (
              <button onClick={downloadBad} className="cx-btn cx-btn--line cx-btn--lg">
                <Download className="h-5 w-5" aria-hidden /> نزّل الـ {num(bad.length)} اللي فيها مشكلة
              </button>
            )}
          </div>
        </BottomBar>
      )}
    </>
  );
}

// ---------- app ----------
export default function MerchantAppShell({ user, zones = [], settings = {}, onLogout, onOpenPublicTrack }) {
  const [theme, setTheme] = useState(() => localStorage.getItem('cx_theme') || 'light');
  const [tab, setTab] = useState('home');
  const [filter, setFilter] = useState('all');
  const [focusSearch, setFocusSearch] = useState(0);
  const [listKey, setListKey] = useState(0);
  const [stack, setStack] = useState([]);
  const [waybillList, setWaybillList] = useState([]);
  const [online, setOnline] = useState(navigator.onLine);
  const [home, setHome] = useState({ phase: 'loading' });
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const printingRef = useRef(false);
  printingRef.current = waybillList.length > 0;

  useEffect(() => localStorage.setItem('cx_theme', theme), [theme]);

  async function loadHome() {
    setHome((h) => (h.phase === 'ready' ? h : { phase: 'loading' }));
    try {
      const total = (status) => apiRequest(`/api/shipments?status=${status}&limit=1`).then((r) => r.total ?? 0);
      const groups = ['all', 'returned', 'postponed', 'today', 'on_way', 'delivered'];
      const [fin, ...counts] = await Promise.all([apiRequest('/api/finance/summary'), ...groups.map(total)]);
      setHome({ phase: 'ready', c: Object.fromEntries(groups.map((g, i) => [g, counts[i]])), stats: fin.stats || {}, settlements: fin.settlements || [] });
    } catch {
      setHome((h) => (h.phase === 'ready' ? h : { phase: 'failed' }));
    }
  }
  const refresh = () => {
    loadHome();
    setListKey((k) => k + 1);
  };

  useEffect(() => {
    loadHome();
    const on = () => {
      setOnline(true);
      refresh();
    };
    const off = () => setOnline(false);
    const onPop = (e) => setStack((st) => st.slice(0, e.state?.mx || 0));
    const onKey = (e) => e.key === 'Escape' && stackRef.current.length && !printingRef.current && window.history.back();
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  function open(screen) {
    const next = [...stackRef.current, screen];
    window.history.pushState({ mx: next.length }, '');
    setStack(next);
  }
  const back = () => window.history.back();
  const top = stack[stack.length - 1];
  useEffect(() => {
    document.querySelector('.cx [data-focus-title]')?.focus();
  }, [top?.name, tab]);

  const go = (t, f, search) => {
    if (f) setFilter(f);
    if (search) setFocusSearch((n) => n + 1);
    setTab(t);
  };
  const print = (list) => list?.length && setWaybillList(list);

  const tabs = [
    { id: 'home', label: 'الرئيسية', Icon: Home },
    { id: 'list', label: 'الشحنات', Icon: Package },
    { id: 'money', label: 'الفلوس', Icon: Wallet },
    { id: 'profile', label: 'حسابي', Icon: User },
  ];

  let screen = null;
  if (top?.name === 'detail') screen = <DetailScreen key={top.id} id={top.id} back={back} print={print} />;
  if (top?.name === 'settlement') screen = <SettlementScreen key={top.st.id} st={top.st} back={back} open={(id) => open({ name: 'detail', id })} />;
  if (top?.name === 'new') screen = <NewShipmentScreen user={user} zones={zones} back={back} print={print} onAdded={refresh} />;
  if (top?.name === 'import') screen = <ImportScreen user={user} zones={zones} back={back} print={print} onAdded={refresh} />;

  return (
    <div className="cx min-h-screen" data-theme={theme} dir="rtl">
      {!online && (
        <div className="cx-banner cx-banner--warn !rounded-none justify-center" role="status">
          <WifiOff className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> من غير نت — اللي ظاهر هو آخر حاجة اتحمّلت، ومش هتقدر تضيف شحنات لحد ما يرجع
        </div>
      )}
      {screen || (
        <>
          <TopBar title={tab === 'home' ? user.store_name || user.name : tabs.find((t) => t.id === tab).label}>
            <nav className="cx-tabs hidden gap-1 md:flex" aria-label="التطبيق">
              {tabs.map(({ id, label }) => (
                <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}>
                  {label}
                </button>
              ))}
            </nav>
            <button onClick={refresh} aria-label="تحديث" className="cx-btn cx-btn--quiet !px-2">
              <RefreshCw className="h-5 w-5" aria-hidden />
            </button>
          </TopBar>
          <main className="mx-auto max-w-5xl px-4 pt-3 pb-28 md:pb-10">
            {tab === 'home' && (
              <HomeTab
                user={user}
                zones={zones}
                data={home}
                onRetry={loadHome}
                go={go}
                openNew={() => open({ name: 'new' })}
                openImport={() => open({ name: 'import' })}
              />
            )}
            {tab === 'list' && (
              <ListTab
                key={listKey}
                filter={filter}
                setFilter={setFilter}
                focusSearch={focusSearch}
                open={(id) => open({ name: 'detail', id })}
                print={print}
              />
            )}
            {tab === 'money' && <MoneyTab data={home} onRetry={loadHome} openSettlement={(st) => open({ name: 'settlement', st })} />}
            {tab === 'profile' && <ProfileTab user={user} theme={theme} setTheme={setTheme} onOpenPublicTrack={onOpenPublicTrack} onLogout={onLogout} />}
          </main>
          <nav className="cx-nav fixed inset-x-0 bottom-0 z-30 px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] md:hidden" aria-label="التطبيق">
            <div className="grid grid-cols-4">
              {tabs.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  aria-current={tab === id ? 'page' : undefined}
                  className="flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent text-[13px] font-bold"
                >
                  <span className="cx-nav-ico flex h-8 w-14 items-center justify-center rounded-full">
                    <Icon className="h-5 w-5" aria-hidden />
                  </span>
                  {label}
                </button>
              ))}
            </div>
          </nav>
        </>
      )}
      <WaybillModal cx shipments={waybillList} settings={settings} onClose={() => setWaybillList([])} />
    </div>
  );
}
