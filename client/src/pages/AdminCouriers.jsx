import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ScanBarcode, Printer, ChevronRight, ChevronLeft, AlertTriangle, Check, X, Phone, Settings2 } from 'lucide-react';
import { apiRequest, formatCurrency, formatDateTime, formatShortDate } from '../lib/api';
import CourierSheetModal from '../components/CourierSheetModal';
import CouriersPage from './CouriersPage';
import BrandMark from '../components/BrandMark';

// Couriers: morning dispatch by scanner, evening handover where the counted cash must match before it is taken.
const num = (n) => Number(n || 0).toLocaleString('ar-EG');
const ships = (n) => (n === 1 ? 'شحنة واحدة' : n === 2 ? 'شحنتين' : `${num(n)} ${n >= 3 && n <= 10 ? 'شحنات' : 'شحنة'}`);
const area = (s) => [s.zone_name, s.recipient_city && s.recipient_city !== s.zone_name ? s.recipient_city : ''].filter(Boolean).join(' — ');
const toNumber = (v) =>
  Number(
    String(v)
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace('٫', '.')
      .replace(/[٬,\s]/g, ''),
  );
const ACTIVE = new Set(['picked_up', 'out_for_delivery', 'postponed']);
const FINISHED = {
  delivered: (s) => `اتسلّمت للعميل ${formatShortDate(String(s.delivered_at || s.updated_at).slice(0, 10))} — مش هتتسجّل`,
  returned: () => 'رجعت — مش هتتسجّل',
  cancelled: () => 'اتلغت — مش هتتسجّل',
};
const REASONS = { refused: 'رفض', no_answer: 'مبيردش', wrong_address: 'عنوان غلط', evaded: 'تهرب', paid_shipping: 'رفض ودفع الشحن', other: 'سبب تاني' };

// A scanner fires the next code before the last one is saved: run them one after another, never drop one
function useQueue() {
  const chain = useRef(Promise.resolve());
  return (fn) => (arg) => {
    chain.current = chain.current.then(() => fn(arg)).catch(() => {});
  };
}

function ScanInput({ inputRef, onScan, label }) {
  const [code, setCode] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!code.trim()) return;
        onScan(code.trim());
        setCode('');
      }}
      className="relative"
    >
      <ScanBarcode className="pointer-events-none absolute top-1/2 right-3 h-6 w-6 -translate-y-1/2 t-2" aria-hidden />
      <input
        ref={inputRef}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        aria-label={label}
        placeholder={`${label}… (الإسكانر بيدوس Enter لوحده)`}
        className="cx-input !min-h-14 !pr-11 text-[18px]"
        autoComplete="off"
        autoFocus
      />
    </form>
  );
}

const TONE = { ok: ['cx-banner--ok', Check], bad: ['cx-banner--bad', X], warn: ['cx-banner--warn', AlertTriangle], info: ['cx-banner--info', Check] };

function DispatchTab({ courier, open, reload, onDataChanged, openShipment, unassigned, companyName }) {
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const inputRef = useRef(null);
  const queued = useQueue();
  const add = (row) => setRows((r) => [{ key: `${Date.now()}-${Math.random()}`, ...row }, ...r]);
  const update = (key, patch) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const focus = () => inputRef.current?.focus();

  async function assign(s, key) {
    const res = await apiRequest(`/api/shipments/${s.id}/assign`, { method: 'PATCH', body: { courier_id: courier.id } });
    const row = { tone: 'ok', s: res.shipment, text: [res.shipment.recipient_name, area(res.shipment), formatCurrency(res.shipment.cod_amount)].join(' · ') };
    key ? update(key, row) : add(row);
    reload();
    onDataChanged();
  }
  async function scan(tn) {
    setBusy(true);
    try {
      const { shipment: s } = await apiRequest(`/api/shipments/by-tracking/${encodeURIComponent(tn)}`);
      if (FINISHED[s.status]) add({ tone: 'bad', s, text: FINISHED[s.status](s) });
      else if (s.courier_id === courier.id) add({ tone: 'info', s, text: `مع ${courier.name} أصلاً` });
      else if (s.courier_id) add({ tone: 'warn', s, text: `مع ${s.courier_name} —`, move: true });
      else await assign(s);
    } catch (err) {
      add({ tone: 'bad', tn, text: err.status === 404 ? 'مفيش شحنة بالرقم ده — اتأكد من الرقم' : err.message });
    } finally {
      setBusy(false);
      focus();
    }
  }
  async function act(row, fn) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      update(row.key, { tone: 'bad', text: err.message, move: false });
    } finally {
      setBusy(false);
      focus();
    }
  }
  const undo = (row) =>
    act(row, async () => {
      await apiRequest(`/api/shipments/${row.s.id}/assign`, { method: 'PATCH', body: { courier_id: null } });
      update(row.key, { tone: 'info', text: 'اتشالت — رجعت المكتب', undone: true });
      reload();
      onDataChanged();
    });

  const withHim = open.filter((s) => ACTIVE.has(s.status));
  const cod = withHim.reduce((a, s) => a + (s.payment_type === 'cod' ? Number(s.cod_amount) : 0), 0);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <section className="space-y-3" aria-label="تسجيل الشحنات">
        <ScanInput inputRef={inputRef} onScan={queued(scan)} label="امسح البوليصة" />
        <ul className="space-y-2" aria-live="polite">
          {rows.map((r) => {
            const [cls, Icon] = TONE[r.tone];
            const tn = r.s?.tracking_number || r.tn;
            return (
              <li key={r.key} className={`cx-banner ${cls} items-center`}>
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <bdi dir="ltr" className="font-mono">
                    {tn}
                  </bdi>{' '}
                  · {r.text}
                </div>
                {r.tone === 'ok' && !r.undone && (
                  <button
                    onClick={() => undo(r)}
                    disabled={busy}
                    className="cx-btn cx-btn--line !min-h-10 !px-3 text-sm"
                    aria-label={`شيل ${tn} من ${courier.name}`}
                  >
                    شيل
                  </button>
                )}
                {r.move && (
                  <>
                    <button onClick={() => act(r, () => assign(r.s, r.key))} disabled={busy} className="cx-btn cx-btn--primary !min-h-10 !px-3 text-sm">
                      انقلها لـ{courier.name}
                    </button>
                    <button
                      onClick={() => update(r.key, { move: false, text: `${r.text} سيبتها معاه` })}
                      className="cx-btn cx-btn--line !min-h-10 !px-3 text-sm"
                    >
                      سيبها
                    </button>
                  </>
                )}
                {r.s && r.tone !== 'ok' && !r.move && (
                  <button onClick={() => openShipment(r.s.id)} className="cx-btn cx-btn--quiet !min-h-10 !px-2 text-sm underline">
                    عرض
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {!rows.length && <p className="text-[15px] t-2">امسح بوالص الشحنات اللي خارجة مع {courier.name} واحدة ورا التانية. كل واحدة بتتسجّل عليه على طول.</p>}
      </section>
      <aside className="space-y-3">
        <div className="cx-card p-4">
          <div className="text-[14px] font-bold t-2">معاه دلوقتي</div>
          <div className="t-money text-[24px]">{ships(withHim.length)}</div>
          <div className="text-[15px] t-2">تحصيل {formatCurrency(cod)}</div>
          <button onClick={() => setSheet(true)} disabled={!withHim.length} className="cx-btn cx-btn--primary mt-3 w-full">
            <Printer className="h-5 w-5" aria-hidden /> اطبع الشيت ({num(withHim.length)})
          </button>
        </div>
        {unassigned > 0 && <div className="cx-banner cx-banner--info">في المكتب لسه {ships(unassigned)} من غير مندوب.</div>}
      </aside>
      {sheet && (
        <div className="cx-legacy">
          <CourierSheetModal courier={courier} companyName={companyName} onClose={() => (setSheet(false), focus())} />
        </div>
      )}
    </div>
  );
}

function Receipt({ st, courier, companyName, returnsIn }) {
  return (
    <div className="mx-auto max-w-md bg-white p-6 text-black" dir="rtl">
      <div className="flex items-center justify-between border-b border-black pb-2">
        <div className="text-lg font-black">{companyName}</div>
        <BrandMark size={32} />
      </div>
      <h2 className="mt-3 text-center text-xl font-black">إيصال استلام حساب مندوب</h2>
      <table className="mt-3 w-full text-[15px]">
        <tbody>
          {[
            ['رقم الإيصال', <bdi dir="ltr">{st.reference_no}</bdi>],
            ['المندوب', courier.name],
            ['التاريخ', formatDateTime(st.created_at)],
            ['عدد الشحنات', num(st.shipments_count)],
            ['اتحصّل', formatCurrency(st.total_cod)],
            ['عمولة المندوب', formatCurrency(st.total_commissions)],
            ['المبلغ المستلم', <strong>{formatCurrency(st.net_amount)}</strong>],
            ['مرتجعات اتسلّمت', num(returnsIn)],
            ['استلم', st.created_by],
          ].map(([k, v]) => (
            <tr key={k} className="border-b border-black/30">
              <td className="py-1.5 font-bold">{k}</td>
              <td className="py-1.5 text-left">{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-10 grid grid-cols-2 gap-6 text-center text-sm">
        <div className="border-t border-black pt-1">توقيع المندوب</div>
        <div className="border-t border-black pt-1">توقيع المستلم</div>
      </div>
    </div>
  );
}

function HandoverTab({ courier, open, reload, onDataChanged, openShipment, companyName }) {
  const [counted, setCounted] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(null);
  const [scanned, setScanned] = useState([]);
  const [scanMsg, setScanMsg] = useState(null);
  const inputRef = useRef(null);
  const queued = useQueue();

  const unsettled = open.filter((s) => s.cod_collected && !s.courier_settled);
  const delivered = unsettled.filter((s) => s.status === 'delivered');
  const paidShip = unsettled.filter((s) => s.status !== 'delivered');
  const sum = (list, k) => list.reduce((a, s) => a + Number(s[k] || 0), 0);
  const collected = sum(delivered, 'cash_collected');
  const shipPaid = sum(paidShip, 'cash_collected');
  const commission = sum(delivered, 'courier_commission');
  const expected = collected + shipPaid - commission;
  const noResult = open.filter((s) => s.status === 'out_for_delivery');
  const returnsLeft = open.filter((s) => s.status === 'returned' && !s.return_received_at && !s.returned_to_merchant_at);
  const value = counted.trim() === '' ? null : toNumber(counted);
  const diff = value == null || Number.isNaN(value) ? null : Math.round((value - expected) * 100) / 100;

  async function receive(s) {
    setBusy(true);
    try {
      await apiRequest(`/api/shipments/${s.id}/receive-return`, { method: 'PATCH', body: { courier_id: courier.id } });
      setScanned((l) => [s, ...l]);
      setScanMsg(null);
      reload();
      onDataChanged();
    } catch (err) {
      setScanMsg(err.message);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }
  async function scanReturn(tn) {
    const s = returnsLeft.find((x) => x.tracking_number.toUpperCase() === tn.toUpperCase());
    if (s) return receive(s);
    const already = scanned.find((x) => x.tracking_number.toUpperCase() === tn.toUpperCase());
    setScanMsg(already ? `${tn} اتسلّم خلاص` : `${tn} مش مرتجع مع ${courier.name}`);
    inputRef.current?.focus();
  }
  async function take() {
    setBusy(true);
    setError('');
    try {
      const { settlement } = await apiRequest('/api/finance/courier-handover', {
        method: 'POST',
        body: { courier_id: courier.id, payment_method: 'كاش', expected_amount: expected },
      });
      setDone(settlement);
      setCounted('');
      reload();
      onDataChanged();
    } catch (err) {
      setError(err.message);
      if (err.data?.code === 'AMOUNT_CHANGED') reload();
    } finally {
      setBusy(false);
    }
  }

  if (done)
    return (
      <div className="mx-auto max-w-xl space-y-3">
        <div className="cx-banner cx-banner--ok" role="status">
          <Check className="h-5 w-5 shrink-0" aria-hidden /> استلمت {formatCurrency(done.net_amount)} من {courier.name} — إيصال رقم{' '}
          <bdi dir="ltr">{done.reference_no}</bdi>
        </div>
        <div className="cx-card overflow-hidden">
          <Receipt st={done} courier={courier} companyName={companyName} returnsIn={scanned.length} />
        </div>
        <button onClick={() => window.print()} className="cx-btn cx-btn--primary w-full">
          <Printer className="h-5 w-5" aria-hidden /> اطبع الإيصال
        </button>
        <button onClick={() => setDone(null)} className="cx-btn cx-btn--line w-full">
          رجوع لحساب {courier.name}
        </button>
        {createPortal(
          <div className="print-sheet">
            <Receipt st={done} courier={courier} companyName={companyName} returnsIn={scanned.length} />
          </div>,
          document.body,
        )}
      </div>
    );

  return (
    <div className="space-y-4">
      {noResult.length > 0 && (
        <div className="cx-banner cx-banner--warn items-center">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
          <div className="flex-1">لسه معاه {ships(noResult.length)} «خرجت للتوصيل» من غير نتيجة — هيتحاسب عليها لما يقفلها.</div>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="cx-card p-4" aria-labelledby="ho-money">
          <h3 id="ho-money" className="mb-2 text-[17px] font-extrabold">
            ① الفلوس
          </h3>
          {unsettled.length === 0 ? (
            <p className="text-[15px] t-2">مفيش فلوس معاه — كل اللي حصّله اتسلّم.</p>
          ) : (
            <>
              <dl className="space-y-1 text-[15px]">
                <div className="flex justify-between gap-2">
                  <dt>اتحصّل من {ships(delivered.length)}</dt>
                  <dd className="t-money">{formatCurrency(collected)}</dd>
                </div>
                {paidShip.length > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt>دفع شحن (رفض) — {ships(paidShip.length)}</dt>
                    <dd className="t-money">{formatCurrency(shipPaid)}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt>− عمولته</dt>
                  <dd className="t-money">{formatCurrency(commission)}</dd>
                </div>
                <div className="flex justify-between gap-2 border-t pt-2 text-[18px] font-extrabold" style={{ borderColor: 'var(--line)' }}>
                  <dt>المفروض يسلّمك</dt>
                  <dd className="t-money">{formatCurrency(expected)}</dd>
                </div>
              </dl>
              <details className="mt-2">
                <summary className="cursor-pointer py-2 text-[15px] font-bold">الشحنات واحدة واحدة</summary>
                <ul className="space-y-1 text-[14px]">
                  {unsettled.map((s) => (
                    <li key={s.id}>
                      <button
                        onClick={() => openShipment(s.id)}
                        className="flex w-full cursor-pointer justify-between gap-2 border-0 bg-transparent py-1 text-start"
                      >
                        <span>
                          <bdi dir="ltr" className="font-mono">
                            {s.tracking_number}
                          </bdi>{' '}
                          · {s.recipient_name}
                          {s.status !== 'delivered' && ' · دفع شحن'}
                        </span>
                        <span className="t-money">{formatCurrency(s.cash_collected)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
        </section>

        <section className="cx-card space-y-3 p-4" aria-labelledby="ho-returns">
          <h3 id="ho-returns" className="text-[17px] font-extrabold">
            ② المرتجعات ({num(scanned.length)} من {num(scanned.length + returnsLeft.length)})
          </h3>
          {scanned.length + returnsLeft.length === 0 ? (
            <p className="text-[15px] t-2">مفيش مرتجعات معاه.</p>
          ) : (
            <>
              <ScanInput inputRef={inputRef} onScan={queued(scanReturn)} label="امسح المرتجع" />
              {scanMsg && (
                <div className="cx-banner cx-banner--bad" role="alert">
                  {scanMsg}
                </div>
              )}
              <ul className="space-y-1 text-[15px]">
                {scanned.map((s) => (
                  <li key={s.id} className="flex items-center gap-2" style={{ color: 'var(--ok-text)' }}>
                    <Check className="h-4 w-4" aria-hidden />
                    <bdi dir="ltr" className="font-mono">
                      {s.tracking_number}
                    </bdi>{' '}
                    · {s.recipient_name} · {REASONS[s.return_reason] || 'مرتجع'}
                  </li>
                ))}
              </ul>
              {returnsLeft.length > 0 && (
                <div>
                  <div className="text-[14px] font-bold t-2">لسه معاه:</div>
                  <ul className="space-y-1">
                    {returnsLeft.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-2 text-[15px]">
                        <span>
                          <bdi dir="ltr" className="font-mono">
                            {s.tracking_number}
                          </bdi>{' '}
                          · {s.recipient_name}
                        </span>
                        <button
                          onClick={() => receive(s)}
                          disabled={busy}
                          className="cx-btn cx-btn--line !min-h-10 !px-3 text-sm"
                          aria-label={`استلم مرتجع ${s.tracking_number}`}
                        >
                          استلم
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      {unsettled.length > 0 && (
        <section className="cx-card mx-auto max-w-xl space-y-2 p-4" aria-labelledby="ho-count">
          <label id="ho-count" htmlFor="ho-amount" className="block text-[17px] font-extrabold">
            ③ عدّيت كام؟
          </label>
          <input
            id="ho-amount"
            inputMode="decimal"
            value={counted}
            onChange={(e) => {
              setCounted(e.target.value);
              setError('');
            }}
            placeholder="اكتب المبلغ اللي استلمته في إيدك"
            className="cx-input t-money text-[20px]"
            aria-invalid={diff != null && diff !== 0}
            aria-describedby="ho-diff"
            autoComplete="off"
          />
          <div id="ho-diff" role="status" className="min-h-6 text-[15px] font-bold">
            {diff != null && diff < 0 && <span style={{ color: 'var(--bad-text)' }}>ناقص {formatCurrency(-diff)} — راجع الشحنات قبل الاستلام</span>}
            {diff != null && diff > 0 && <span style={{ color: 'var(--bad-text)' }}>زيادة {formatCurrency(diff)} — راجع الشحنات قبل الاستلام</span>}
            {diff === 0 && <span style={{ color: 'var(--ok-text)' }}>مظبوط ✓</span>}
          </div>
          {error && (
            <div className="cx-banner cx-banner--bad" role="alert">
              {error}
            </div>
          )}
          <button onClick={take} disabled={busy || diff !== 0} className="cx-btn cx-btn--primary cx-btn--lg w-full">
            {busy ? <span className="spin" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />} استلمت {formatCurrency(expected)}
          </button>
        </section>
      )}
    </div>
  );
}

function CourierScreen({ courier, back, unassigned, onDataChanged, openShipment, refreshKey, companyName }) {
  const [view, setView] = useState('dispatch');
  const [open, setOpen] = useState(null);
  const [failed, setFailed] = useState(false);
  const load = () =>
    apiRequest(`/api/shipments?courier_id=${courier.id}&status=with_courier`)
      .then((r) => (setOpen(r.shipments || []), setFailed(false)))
      .catch(() => setFailed(true));
  useEffect(() => {
    load();
  }, [courier.id, refreshKey]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={back} className="cx-btn cx-btn--quiet !px-2" aria-label="رجوع للمناديب">
          <ChevronRight className="h-6 w-6" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-[20px] font-extrabold">{courier.name}</h2>
          <div className="text-[14px] t-2">
            {[courier.vehicle_type, courier.zone_name].filter(Boolean).join(' · ')} ·{' '}
            <bdi dir="ltr">
              <a href={`tel:${courier.phone}`} className="underline">
                {courier.phone}
              </a>
            </bdi>
          </div>
        </div>
        <nav className="cx-tabs flex gap-1" aria-label={`شغل ${courier.name}`}>
          {[
            ['dispatch', 'سجّل شحنات'],
            ['handover', 'استلم حسابه'],
          ].map(([id, label]) => (
            <button key={id} onClick={() => setView(id)} aria-current={view === id ? 'page' : undefined}>
              {label}
            </button>
          ))}
        </nav>
      </div>
      {failed && (
        <div className="cx-banner cx-banner--bad" role="alert">
          <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
          <span className="flex-1">مقدرناش نجيب شحنات {courier.name}. اتأكد من النت.</span>
          <button onClick={load} className="cx-btn cx-btn--line !min-h-10 !px-3 text-sm">
            حاول تاني
          </button>
        </div>
      )}
      {open == null && !failed ? (
        <div className="cx-skel h-40" aria-busy="true" aria-label="بيحمّل" />
      ) : open && view === 'dispatch' ? (
        <DispatchTab
          courier={courier}
          open={open}
          reload={load}
          onDataChanged={onDataChanged}
          openShipment={openShipment}
          unassigned={unassigned}
          companyName={companyName}
        />
      ) : open ? (
        <HandoverTab
          key={courier.id}
          courier={courier}
          open={open}
          reload={load}
          onDataChanged={onDataChanged}
          openShipment={openShipment}
          companyName={companyName}
        />
      ) : null}
    </div>
  );
}

export default function CouriersTab({ user, couriers, today, zones, refreshKey, onDataChanged, openShipment, companyName }) {
  const [selId, setSelId] = useState(null);
  const [manage, setManage] = useState(false);
  const sel = couriers.find((c) => c.id === selId);
  if (sel)
    return (
      <CourierScreen
        courier={sel}
        back={() => setSelId(null)}
        unassigned={today?.unassigned || 0}
        onDataChanged={onDataChanged}
        openShipment={openShipment}
        refreshKey={refreshKey}
        companyName={companyName}
      />
    );
  if (manage)
    return (
      <div className="space-y-3">
        <button onClick={() => setManage(false)} className="cx-btn cx-btn--quiet">
          <ChevronRight className="h-5 w-5" aria-hidden /> رجوع للمناديب
        </button>
        <div className="cx-legacy">
          <CouriersPage zones={zones} onDataChanged={onDataChanged} companyName={companyName} refreshKey={refreshKey} onSelectShipment={openShipment} />
        </div>
      </div>
    );

  const state = new Map((today?.couriers || []).map((c) => [c.id, c]));
  const list = couriers
    .map((c) => ({ ...c, t: state.get(c.id) }))
    .sort((a, b) => (b.t?.cash || 0) - (a.t?.cash || 0) || (b.t?.out_now || 0) - (a.t?.out_now || 0) || a.name.localeCompare(b.name, 'ar'));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[15px] t-2">اختار المندوب: الصبح «سجّل شحنات»، وبالليل «استلم حسابه».</p>
        {!user.staff && (
          <button onClick={() => setManage(true)} className="cx-btn cx-btn--line !min-h-11">
            <Settings2 className="h-5 w-5" aria-hidden /> إضافة وتعديل المناديب
          </button>
        )}
      </div>
      {!list.length && <div className="cx-card p-6 text-center t-2">مفيش مناديب لسه.{!user.staff && ' ضيف أول مندوب من «إضافة وتعديل المناديب».'}</div>}
      <ul className="grid gap-2 md:grid-cols-2">
        {list.map((c) => (
          <li key={c.id}>
            <button onClick={() => setSelId(c.id)} className="cx-card flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="text-[17px] font-extrabold">{c.name}</div>
                <div className="mb-1 text-[14px] t-2">
                  <Phone className="inline h-3.5 w-3.5" aria-hidden /> <bdi dir="ltr">{c.phone}</bdi>
                </div>
                <div className="flex flex-wrap gap-1">
                  {c.t?.cash > 0 && <span className="cx-pill cx-pill--warn">معاه {formatCurrency(c.t.cash)}</span>}
                  {c.t?.returns_with_him > 0 && <span className="cx-pill cx-pill--warn">{num(c.t.returns_with_him)} مرتجع معاه</span>}
                  {c.t?.out_now > 0 && <span className="cx-pill">{ships(c.t.out_now)} خارجة</span>}
                  {!c.t && <span className="cx-pill cx-pill--ok">مفيش حاجة معاه</span>}
                </div>
              </div>
              <ChevronLeft className="h-5 w-5 t-3" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
