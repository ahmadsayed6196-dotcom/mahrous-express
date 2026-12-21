import React, { useEffect, useRef, useState } from 'react';
import { Search, Plus, Upload, Printer, X, Pencil, Lock, AlertTriangle, Phone, ChevronLeft } from 'lucide-react';
import { apiRequest, formatCurrency, formatDateTime, displayStatus } from '../lib/api';
import ShipmentModal from '../components/ShipmentModal';

// Shipments: find one fast (the merchant is on the phone), and change a status knowing what it does to the money.
const PAGE = 50;
const num = (n) => Number(n || 0).toLocaleString('ar-EG');
const area = (s) => [s.zone_name, s.recipient_city && s.recipient_city !== s.zone_name ? s.recipient_city : ''].filter(Boolean).join(' — ');
const REASON = { evaded: 'تهرب', refused: 'رفض', paid_shipping: 'رفض ودفع الشحن' };
const STATUS = {
  pending: ['جديدة', ''],
  picked_up: ['استلمناها من التاجر', ''],
  in_hub: ['في المكتب', ''],
  out_for_delivery: ['مع المندوب', ''],
  delivered: ['اتسلّمت', 'ok'],
  postponed: ['متأجلة', 'warn'],
  returned: ['رجعت', 'bad'],
  returned_to_merchant: ['رجعت للتاجر', ''],
  cancelled: ['اتلغت', ''],
};
const FILTERS = [
  ['all', 'الكل'],
  ['attention', 'محتاج انتباه'],
  ['today', 'النهارده'],
  ['at_office', 'في المكتب'],
  ['out_for_delivery', 'مع المناديب'],
  ['postponed', 'متأجلة'],
  ['returned', 'رجعت'],
  ['delivered', 'اتسلّمت'],
  ['returned_to_merchant', 'رجعت للتاجر'],
];
const settledOf = (s) => !!s.merchant_settled || !!s.courier_settlement_id;

export function StatusPill({ s }) {
  const key = displayStatus(s);
  const [text, tone] = STATUS[key] || [key, ''];
  return (
    <span className={`cx-pill ${tone ? `cx-pill--${tone}` : ''}`}>
      {text}
      {key === 'returned' && REASON[s.return_reason] ? ` · ${REASON[s.return_reason]}` : ''}
    </span>
  );
}

// What saving a new status does to the money, mirroring the server's rules (PATCH /status)
function moneyAfter(s, status, reason) {
  const cod = s.payment_type === 'cod' ? Number(s.cod_amount) : 0;
  if (status === 'delivered') return { cash: cod, net: cod - Number(s.shipping_fee) };
  if (status === 'returned') {
    const paid = reason === 'paid_shipping';
    const charge = !paid || s.merchant_charges_paid_return === 1;
    return { cash: paid ? Number(s.shipping_fee) : 0, net: charge ? -Number(s.return_fee) : 0 };
  }
  return null;
}

function MoneyImpact({ s, status, reason }) {
  const after = moneyAfter(s, status, reason);
  const final = ['delivered', 'returned'].includes(s.status);
  if (!after && !final) return <p className="text-[15px] t-2">مفيش فلوس بتتحسب لحد ما الشحنة تتسلّم أو ترجع.</p>;
  if (!after)
    return (
      <p className="cx-banner cx-banner--warn">
        الشحنة هتخرج من حساب التاجر والمندوب لحد ما تتقفل تاني{s.cash_collected > 0 ? ` — المندوب لسه متسجّل عليه ${formatCurrency(s.cash_collected)}` : ''}.
      </p>
    );
  const was = final ? { cash: Number(s.cash_collected), net: Number(s.merchant_net) } : null;
  const netText = (n) => (n >= 0 ? `ليه ${formatCurrency(n)}` : `عليه ${formatCurrency(-n)}`);
  return (
    <dl className="cx-banner cx-banner--info flex-col !gap-1" aria-label="أثر التغيير على الفلوس">
      <div>
        <dt className="inline">المندوب: </dt>
        <dd className="inline">
          {after.cash > 0 ? `هيسلّم ${formatCurrency(after.cash)}` : 'مش هيسلّم فلوس عن الشحنة دي'}
          {was && was.cash !== after.cash && ` (بدل ${formatCurrency(was.cash)})`}
        </dd>
      </div>
      <div>
        <dt className="inline">التاجر: </dt>
        <dd className="inline">
          {netText(after.net)}
          {was && was.net !== after.net && ` (بدل ${netText(was.net)})`}
        </dd>
      </div>
    </dl>
  );
}

const STATUS_CHOICES = [
  ['in_hub', 'في المكتب'],
  ['out_for_delivery', 'مع المندوب'],
  ['delivered', 'اتسلّمت للعميل'],
  ['postponed', 'متأجلة بطلب العميل'],
  ['returned', 'رجعت (مرتجع)'],
  ['returned_to_merchant', 'المرتجع رجع للتاجر'],
  ['cancelled', 'اتلغت'],
  ['pending', 'جديدة'],
  ['picked_up', 'استلمناها من التاجر'],
];

export function ShipmentPanel({ id, onClose, user, couriers, zones, onUpdated, print }) {
  const [s, setS] = useState(null);
  const [failed, setFailed] = useState(false);
  const [mode, setMode] = useState(null); // 'status' | 'courier' | 'edit'
  const [status, setStatus] = useState('');
  const [reason, setReason] = useState('refused');
  const [note, setNote] = useState('');
  const [courierId, setCourierId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const closeRef = useRef(null);
  const opener = useRef(document.activeElement);

  const load = () =>
    apiRequest(`/api/shipments/${id}`)
      .then((r) => (setS(r.shipment), setFailed(false)))
      .catch(() => setFailed(true));
  useEffect(() => {
    load();
    closeRef.current?.focus();
    // Escape closes this panel unless a window on top of it (edit form, print preview) is open
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('.print-sheet, .cx-legacy .fixed') && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id]);
  function close() {
    onClose();
    opener.current?.focus?.();
  }

  const settled = s && settledOf(s);
  const done = (text, shipment) => {
    if (shipment) setS(shipment);
    setMsg({ ok: true, text });
    setMode(null);
    onUpdated();
  };
  async function run(fn) {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  }
  const saveStatus = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await apiRequest(`/api/shipments/${s.id}/status`, {
        method: 'PATCH',
        body: { status, note: note.trim() || undefined, return_reason: status === 'returned' ? reason : undefined },
      });
      if (status === 'returned_to_merchant') await load();
      done('الحالة اتغيّرت واتسجّلت في حركات الشحنة', r.shipment);
      setNote('');
    });
  };
  const saveCourier = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await apiRequest(`/api/shipments/${s.id}/assign`, { method: 'PATCH', body: { courier_id: courierId ? Number(courierId) : null } });
      done(courierId ? 'اتسجّلت على المندوب' : 'اتشالت من المندوب', r.shipment);
    });
  };
  const choices = s
    ? STATUS_CHOICES.filter(([k]) => k !== displayStatus(s) && (k !== 'returned_to_merchant' || (s.status === 'returned' && !s.returned_to_merchant_at)))
    : [];

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="cx-sheet-bg absolute inset-0" onClick={close} aria-hidden />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="sp-title"
        className="relative flex h-full w-full max-w-xl flex-col overflow-y-auto border-s"
        style={{ background: 'var(--bg)', borderColor: 'var(--line)' }}
      >
        <div className="sticky top-0 z-10 flex items-center gap-2 border-b px-4 py-3" style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}>
          <h2 id="sp-title" className="min-w-0 flex-1 truncate text-[18px] font-extrabold">
            {s ? (
              <>
                <bdi dir="ltr" className="font-mono">
                  {s.tracking_number}
                </bdi>{' '}
                · {s.recipient_name}
              </>
            ) : (
              'تفاصيل الشحنة'
            )}
          </h2>
          {s && (
            <button onClick={() => print(s)} className="cx-btn cx-btn--quiet !px-2" aria-label="اطبع البوليصة">
              <Printer className="h-5 w-5" aria-hidden />
            </button>
          )}
          <button ref={closeRef} onClick={close} className="cx-btn cx-btn--quiet !px-2" aria-label="إغلاق">
            <X className="h-6 w-6" aria-hidden />
          </button>
        </div>
        <div className="space-y-3 p-4">
          {failed && (
            <div className="cx-banner cx-banner--bad" role="alert">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
              <span className="flex-1">مقدرناش نجيب الشحنة. اتأكد من النت.</span>
              <button onClick={load} className="cx-btn cx-btn--line !min-h-10 !px-3 text-sm">
                حاول تاني
              </button>
            </div>
          )}
          {!s && !failed && <div className="cx-skel h-48" aria-busy="true" aria-label="بيحمّل" />}
          {s && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill s={s} />
                {s.courier_name && <span className="cx-pill">المندوب: {s.courier_name}</span>}
              </div>
              {msg && (
                <div className={`cx-banner ${msg.ok ? 'cx-banner--ok' : 'cx-banner--bad'}`} role={msg.ok ? 'status' : 'alert'}>
                  {msg.text}
                </div>
              )}
              <div className="cx-card">
                <div className="space-y-1 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[17px] font-extrabold">{s.recipient_name}</span>
                    <a href={`tel:${s.recipient_phone}`} className="cx-btn cx-btn--line !min-h-10 !px-3 text-[15px]">
                      <Phone className="h-4 w-4" aria-hidden /> <bdi dir="ltr">{s.recipient_phone}</bdi>
                    </a>
                  </div>
                  {s.recipient_alt_phone && (
                    <div className="text-[15px] t-2">
                      موبايل تاني: <bdi dir="ltr">{s.recipient_alt_phone}</bdi>
                    </div>
                  )}
                  <div className="text-[15px] t-2">
                    {area(s)} — {s.recipient_address}
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-3 p-4 text-[15px]" style={{ borderTop: '1px solid var(--line)' }}>
                  <div>
                    <dt className="text-[13px] font-bold t-2">التاجر</dt>
                    <dd className="font-bold">{s.merchant_store}</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-bold t-2">المحتوى</dt>
                    <dd>{s.item_description}</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-bold t-2">التحصيل</dt>
                    <dd className="t-money">{s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : 'مدفوعة مقدّم'}</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] font-bold t-2">الشحن · المرتجع</dt>
                    <dd className="t-money">
                      {formatCurrency(s.shipping_fee)} · {formatCurrency(s.return_fee)}
                    </dd>
                  </div>
                </dl>
              </div>

              {settled && (
                <div className="cx-banner cx-banner--info">
                  <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                  <span>
                    الشحنة دي اتقفل حسابها ({s.merchant_settled ? 'اتحاسب عليها التاجر' : 'المندوب سلّم فلوسها'})، فحالتها وبياناتها مابتتغيرش عشان الحسابات.
                    {s.status === 'returned' && !s.returned_to_merchant_at && ' تقدر بس تسجّل إن المرتجع رجع للتاجر.'}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2">
                {[
                  ['status', 'غيّر الحالة', settled && !(s.status === 'returned' && !s.returned_to_merchant_at)],
                  ['courier', 'سجّلها على مندوب', settled || ['delivered', 'returned', 'cancelled'].includes(s.status)],
                  ['edit', 'تعديل البيانات', settled],
                ].map(([m, label, off]) => (
                  <button
                    key={m}
                    disabled={off}
                    aria-expanded={mode === m}
                    onClick={() => {
                      setMsg(null);
                      setMode(mode === m ? null : m);
                      if (m === 'status') setStatus(settled ? 'returned_to_merchant' : choices[0]?.[0]);
                      if (m === 'courier') setCourierId(s.courier_id ? String(s.courier_id) : '');
                    }}
                    className={`cx-btn ${mode === m ? 'cx-btn--primary' : 'cx-btn--line'} !px-2 text-[15px]`}
                  >
                    {m === 'edit' && <Pencil className="h-4 w-4" aria-hidden />} {label}
                  </button>
                ))}
              </div>

              {mode === 'status' && (
                <form onSubmit={saveStatus} className="cx-card space-y-3 p-4">
                  <div>
                    <label htmlFor="sp-status" className="mb-1 block text-[15px] font-bold">
                      الحالة الجديدة
                    </label>
                    <select id="sp-status" value={status} onChange={(e) => setStatus(e.target.value)} className="cx-input">
                      {(settled ? choices.filter(([k]) => k === 'returned_to_merchant') : choices).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {status === 'returned' && (
                    <fieldset>
                      <legend className="mb-1 text-[15px] font-bold">السبب</legend>
                      <div className="cx-seg" role="radiogroup" aria-label="سبب المرتجع">
                        {Object.entries(REASON).map(([k, label]) => (
                          <button type="button" key={k} role="radio" aria-checked={reason === k} onClick={() => setReason(k)}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  {status !== 'returned_to_merchant' && <MoneyImpact s={s} status={status} reason={reason} />}
                  {status === 'out_for_delivery' && !s.courier_id && (
                    <p className="cx-banner cx-banner--warn">مفيش مندوب عليها — سجّلها على مندوب الأول من «سجّلها على مندوب».</p>
                  )}
                  <div>
                    <label htmlFor="sp-note" className="mb-1 block text-[15px] font-bold">
                      ملاحظة (اختياري)
                    </label>
                    <input
                      id="sp-note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="cx-input"
                      placeholder="مثلاً: المندوب غلط وحط استلم بدل مرتجع"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || !status || (status === 'out_for_delivery' && !s.courier_id)}
                    className="cx-btn cx-btn--primary w-full"
                  >
                    {busy && <span className="spin" aria-hidden />} احفظ الحالة
                  </button>
                </form>
              )}

              {mode === 'courier' && (
                <form onSubmit={saveCourier} className="cx-card space-y-3 p-4">
                  <label htmlFor="sp-courier" className="block text-[15px] font-bold">
                    المندوب
                  </label>
                  <select id="sp-courier" value={courierId} onChange={(e) => setCourierId(e.target.value)} className="cx-input">
                    <option value="">من غير مندوب (ترجع المكتب)</option>
                    {couriers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.zone_name ? ` — ${c.zone_name}` : ''}
                      </option>
                    ))}
                  </select>
                  <button type="submit" disabled={busy || courierId === String(s.courier_id || '')} className="cx-btn cx-btn--primary w-full">
                    {busy && <span className="spin" aria-hidden />} احفظ
                  </button>
                </form>
              )}

              <section aria-labelledby="sp-events">
                <h3 id="sp-events" className="mb-2 text-[17px] font-extrabold">
                  حركات الشحنة
                </h3>
                <ol className="space-y-2">
                  {(s.events || []).map((ev, i) => (
                    <li key={ev.id} className="cx-card p-3" style={i === 0 ? { borderColor: 'var(--line-strong)' } : undefined}>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
                        <StatusPill
                          s={{
                            status: ev.status === 'returned_to_merchant' ? 'returned' : ev.status,
                            returned_to_merchant_at: ev.status === 'returned_to_merchant',
                          }}
                        />
                        <span className="t-2">
                          {formatDateTime(ev.created_at)} · {ev.actor_name}
                        </span>
                      </div>
                      {ev.note && <p className="mt-1 text-[15px]">{ev.note}</p>}
                    </li>
                  ))}
                </ol>
              </section>
            </>
          )}
        </div>
      </section>
      {mode === 'edit' && s && (
        <div className="cx-legacy">
          <ShipmentModal
            open
            shipment={s}
            user={user}
            zones={zones}
            onClose={() => setMode(null)}
            onSaved={(updated) => done('التعديل اتحفظ واتسجّل في حركات الشحنة', updated)}
          />
        </div>
      )}
    </div>
  );
}

export default function ShipmentsTab({ filter, setFilter, query, refreshKey, openShipment, openNew, openImport, printList }) {
  const [q, setQ] = useState(query || '');
  const [applied, setApplied] = useState(query || '');
  const [rows, setRows] = useState(null);
  const [total, setTotal] = useState(0);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState(new Set());

  const url = (offset) => `/api/shipments?status=${filter}&limit=${PAGE}&offset=${offset}${applied ? `&search=${encodeURIComponent(applied)}` : ''}`;
  async function load() {
    setFailed(false);
    try {
      const r = await apiRequest(url(0));
      setRows(r.shipments || []);
      setTotal(r.total ?? 0);
    } catch {
      setFailed(true);
    }
  }
  useEffect(() => {
    setRows(null);
    setPicked(new Set());
    load();
  }, [filter, applied]);
  useEffect(() => {
    if (rows) load(); // refresh in place after a change elsewhere
  }, [refreshKey]);
  useEffect(() => {
    setQ(query || '');
    setApplied(query || '');
  }, [query]);

  async function loadMore() {
    setMore(true);
    try {
      const r = await apiRequest(url(rows.length));
      setRows((list) => [...list, ...(r.shipments || [])]);
    } finally {
      setMore(false);
    }
  }
  const toggle = (id) =>
    setPicked((set) => {
      const next = new Set(set);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const allPicked = rows?.length > 0 && rows.every((s) => picked.has(s.id));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <form
          role="search"
          aria-label="دوّر في قايمة الشحنات"
          className="relative min-w-[240px] flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            setApplied(q.trim());
          }}
        >
          <label htmlFor="sh-q" className="sr-only">
            دوّر في الشحنات
          </label>
          <Search className="pointer-events-none absolute top-1/2 right-3 h-5 w-5 -translate-y-1/2 t-3" aria-hidden />
          <input
            id="sh-q"
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              if (!e.target.value) setApplied('');
            }}
            placeholder="رقم بوليصة · موبايل · اسم العميل · اسم التاجر"
            className="cx-input !min-h-11 !pr-10"
            autoComplete="off"
          />
        </form>
        <button onClick={openNew} className="cx-btn cx-btn--primary !min-h-11">
          <Plus className="h-5 w-5" aria-hidden /> شحنة
        </button>
        <button onClick={openImport} className="cx-btn cx-btn--line !min-h-11">
          <Upload className="h-5 w-5" aria-hidden /> إكسل
        </button>
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="فلترة الشحنات">
        {FILTERS.map(([k, label]) => (
          <button key={k} className="cx-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>

      {picked.size > 0 && (
        <div className="cx-card flex flex-wrap items-center gap-2 p-3" role="region" aria-label="الشحنات المختارة">
          <span className="flex-1 font-bold">اخترت {num(picked.size)}</span>
          <button onClick={() => printList(rows.filter((s) => picked.has(s.id)))} className="cx-btn cx-btn--primary !min-h-11">
            <Printer className="h-5 w-5" aria-hidden /> اطبع البوالص ({num(picked.size)})
          </button>
          <button onClick={() => setPicked(new Set())} className="cx-btn cx-btn--line !min-h-11">
            إلغاء الاختيار
          </button>
        </div>
      )}

      {failed && (
        <div className="cx-banner cx-banner--bad" role="alert">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
          <span className="flex-1">مقدرناش نجيب الشحنات. اتأكد من النت.</span>
          <button onClick={load} className="cx-btn cx-btn--line !min-h-10 !px-3 text-sm">
            حاول تاني
          </button>
        </div>
      )}
      {!rows && !failed && <div className="cx-skel h-64" aria-busy="true" aria-label="بيحمّل" />}
      {rows && rows.length === 0 && (
        <div className="cx-card p-8 text-center">
          <div className="text-[17px] font-extrabold">{applied ? `مفيش شحنة فيها «${applied}»` : 'مفيش شحنات هنا'}</div>
          {(applied || filter !== 'all') && (
            <button
              onClick={() => {
                setQ('');
                setApplied('');
                setFilter('all');
              }}
              className="cx-btn cx-btn--quiet mt-2 underline"
            >
              اعرض كل الشحنات
            </button>
          )}
        </div>
      )}
      {rows && rows.length > 0 && (
        <>
          <ul className="space-y-2 md:hidden">
            {rows.map((s) => (
              <li key={s.id} className="cx-card flex items-start gap-2 p-3">
                <input
                  type="checkbox"
                  className="cx-check mt-1"
                  checked={picked.has(s.id)}
                  onChange={() => toggle(s.id)}
                  aria-label={`اختار ${s.tracking_number}`}
                />
                <button onClick={() => openShipment(s.id)} className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-start">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-extrabold">{s.recipient_name}</span>
                    <StatusPill s={s} />
                  </div>
                  <div className="text-[14px] t-2">
                    <bdi dir="ltr" className="font-mono">
                      {s.tracking_number}
                    </bdi>{' '}
                    · {s.merchant_store}
                  </div>
                  <div className="text-[14px] t-2">
                    {area(s)} · <span className="t-money">{formatCurrency(s.cod_amount)}</span>
                    {s.courier_name && ` · ${s.courier_name}`}
                  </div>
                </button>
                <ChevronLeft className="mt-1 h-5 w-5 t-3" aria-hidden />
              </li>
            ))}
          </ul>
          <div className="cx-card hidden overflow-x-auto md:block">
            <table className="cx-table">
              <thead>
                <tr>
                  <th scope="col" className="w-10">
                    <input
                      type="checkbox"
                      className="cx-check"
                      checked={allPicked}
                      onChange={() => setPicked(allPicked ? new Set() : new Set(rows.map((s) => s.id)))}
                      aria-label="اختار كل الظاهر"
                    />
                  </th>
                  <th scope="col">البوليصة</th>
                  <th scope="col">العميل</th>
                  <th scope="col">التاجر</th>
                  <th scope="col">المنطقة</th>
                  <th scope="col">المندوب</th>
                  <th scope="col">التحصيل</th>
                  <th scope="col">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="cursor-pointer" onClick={(e) => e.target.type !== 'checkbox' && openShipment(s.id)}>
                    <td>
                      <input
                        type="checkbox"
                        className="cx-check"
                        checked={picked.has(s.id)}
                        onChange={() => toggle(s.id)}
                        aria-label={`اختار ${s.tracking_number}`}
                      />
                    </td>
                    <td>
                      <button onClick={() => openShipment(s.id)} className="cursor-pointer border-0 bg-transparent p-0 font-mono font-bold underline" dir="ltr">
                        {s.tracking_number}
                      </button>
                    </td>
                    <td>
                      <div className="font-bold">{s.recipient_name}</div>
                      <bdi dir="ltr" className="text-[13px] t-2">
                        {s.recipient_phone}
                      </bdi>
                    </td>
                    <td>{s.merchant_store}</td>
                    <td>{area(s)}</td>
                    <td>{s.courier_name || <span className="t-3">—</span>}</td>
                    <td className="t-money">{s.payment_type === 'cod' ? num(s.cod_amount) : 'مقدّم'}</td>
                    <td>
                      <StatusPill s={s} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 py-2 text-[15px] t-2">
            معروض {num(rows.length)} من {num(total)}
            {rows.length < total && (
              <button onClick={loadMore} disabled={more} className="cx-btn cx-btn--line !min-h-11">
                {more && <span className="spin" aria-hidden />} عرض المزيد
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
