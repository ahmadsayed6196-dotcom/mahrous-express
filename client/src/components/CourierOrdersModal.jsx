import React, { useEffect, useRef, useState } from 'react';
import { X, ScanBarcode, Plus, Printer, Search } from 'lucide-react';
import { apiRequest, formatCurrency, displayStatus } from '../lib/api';
import StatusBadge from './StatusBadge';

const DONE = new Set(['delivered', 'returned', 'cancelled']);

// Dispatch: scan or type the tracking numbers of the parcels a courier is taking out; each one is assigned on the spot.
// `inline`: shown as part of a page (the dispatch page) instead of a popup
export default function CourierOrdersModal({ courier, onClose, onDataChanged, onPrintSheet, refreshKey, onSelectShipment, inline = false }) {
  const [code, setCode] = useState('');
  const [added, setAdded] = useState([]);
  const [unassigned, setUnassigned] = useState([]);
  const [filter, setFilter] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState('register');
  const [mine, setMine] = useState([]);
  const [received, setReceived] = useState([]);
  const inputRef = useRef(null);

  async function loadUnassigned() {
    // shortcut: loads every shipment and filters here; add a server-side "unassigned" filter if the list gets slow
    const res = await apiRequest('/api/shipments');
    setUnassigned((res.shipments || []).filter((s) => !s.courier_id && !DONE.has(s.status)));
  }

  useEffect(() => {
    loadUnassigned();
  }, []);
  useEffect(() => inputRef.current?.focus(), [view]); // ready for the scanner on each tab

  // the courier's shipments; reloads after an edit in the shipment window (refreshKey)
  useEffect(() => {
    if (view === 'register') return;
    apiRequest(`/api/shipments?courier_id=${courier.id}`).then((res) =>
      setMine([...(res.shipments || [])].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))))
    );
  }, [view, refreshKey, courier.id]);

  async function assign(shipment) {
    if (shipment.courier_id === courier.id) {
      setMsg({ ok: false, text: `${shipment.tracking_number} مع ${courier.name} أصلاً` });
      return;
    }
    const res = await apiRequest(`/api/shipments/${shipment.id}/assign`, { method: 'PATCH', body: { courier_id: courier.id } });
    setAdded((list) => [res.shipment, ...list]);
    setUnassigned((list) => list.filter((s) => s.id !== shipment.id));
    setMsg({
      ok: true,
      text: shipment.courier_name ? `${shipment.tracking_number} اتنقلت من ${shipment.courier_name} لـ ${courier.name}` : `${shipment.tracking_number} اتسجلت على ${courier.name}`,
    });
    onDataChanged?.();
  }

  async function receive(shipment) {
    const res = await apiRequest(`/api/shipments/${shipment.id}/receive-return`, { method: 'PATCH', body: { courier_id: courier.id } });
    setReceived((list) => [res.shipment, ...list]);
    setMine((list) => list.map((s) => (s.id === shipment.id ? res.shipment : s)));
    setMsg({ ok: true, text: `${shipment.tracking_number} اتسلّم في المكتب` });
    onDataChanged?.();
  }

  async function handleScan(e) {
    e.preventDefault();
    const tn = code.trim();
    if (!tn) return;
    setBusy(true);
    try {
      const { shipment } = await apiRequest(`/api/shipments/by-tracking/${encodeURIComponent(tn)}`);
      await (view === 'returns' ? receive(shipment) : assign(shipment));
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
      setCode('');
      inputRef.current?.focus(); // ready for the next scan
    }
  }

  async function handlePick(s) {
    setBusy(true);
    try {
      await (view === 'returns' ? receive(s) : assign(s));
    } catch (err) {
      setMsg({ ok: false, text: err.message });
    } finally {
      setBusy(false);
    }
  }

  const q = filter.trim();
  const shown = unassigned.filter(
    (s) => !q || [s.tracking_number, s.recipient_name, s.recipient_city, s.zone_name, s.merchant_store].some((v) => String(v || '').includes(q))
  );
  const pendingReturns = mine.filter((s) => s.status === 'returned' && !s.return_received_at && !s.returned_to_merchant_at);
  const total = added.reduce((t, s) => t + (s.payment_type === 'cod' ? Number(s.cod_amount) : 0), 0);

  return (
    <div className={inline ? '' : 'fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs'}>
      <div className={`lux-card flex w-full flex-col overflow-hidden rounded-2xl ${inline ? '' : 'max-h-[92vh] max-w-4xl'}`}>
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-white">تسجيل أوردرات على {courier.name}</h3>
            <p className="text-xs text-slate-400">امسح باركود البوليصة أو اكتب رقمها، أو اختار من الشحنات اللي مش مع حد</p>
          </div>
          {!inline && (
            <button onClick={onClose} aria-label="إغلاق" className="rounded-lg p-2 text-slate-400 hover:bg-white/10 cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="flex gap-1 border-b border-white/10 px-5 pt-3" role="tablist">
          {[['register', 'تسجيل أوردرات'], ['returns', 'استلام المرتجع'], ['mine', 'شحنات المندوب وتعديل حالتها']].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={view === id}
              onClick={() => {
                setView(id);
                setMsg(null);
              }}
              className={`rounded-t-xl px-4 py-2 text-xs font-bold cursor-pointer ${view === id ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-white/5'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {view === 'returns' ? (
          <div className="grid flex-1 grid-cols-1 gap-5 overflow-auto p-5 md:grid-cols-2">
          <section className="space-y-3">
            <p className="text-xs text-slate-400">امسح بوالص المرتجعات اللي المندوب رجّعها للمكتب، أو دوس "استلم" جنب الشحنة. الحسابات مبتتغيرش.</p>
            <form onSubmit={handleScan} className="flex gap-2">
              <div className="relative flex-1">
                <ScanBarcode className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-amber-400" />
                <input
                  ref={inputRef}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="رقم البوليصة"
                  aria-label="رقم البوليصة"
                  className="lux-input w-full rounded-xl py-3 pl-3 pr-11 font-mono text-base placeholder:font-sans"
                  dir="ltr"
                />
              </div>
              <button type="submit" disabled={busy} className="lux-btn-gold rounded-xl px-5 text-sm cursor-pointer disabled:opacity-50">
                استلام
              </button>
            </form>
            {msg && (
              <div role="status" className={`rounded-xl border p-3 text-sm font-bold ${msg.ok ? 'border-teal-400/30 bg-teal-400/15 text-teal-200' : 'border-rose-500/30 bg-rose-500/15 text-rose-200'}`}>
                {msg.text}
              </div>
            )}

            <div className="rounded-2xl border border-white/10">
              <div className="border-b border-white/10 px-4 py-3 text-sm font-extrabold text-white">اتسلّم دلوقتي ({received.length})</div>
              {received.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">لسه مفيش.</p>
              ) : (
                <ul className="max-h-72 divide-y divide-white/5 overflow-auto">
                  {received.map((s) => (
                    <li key={s.id} className="px-4 py-2.5 text-xs">
                      <div className="font-mono font-bold text-white" dir="ltr">{s.tracking_number}</div>
                      <div className="text-slate-400">{s.recipient_name} — {s.merchant_store}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
          <section className="space-y-3">
            <div className="text-sm font-extrabold text-white">مرتجعات لسه مع المندوب ({pendingReturns.length})</div>
            <ul className="max-h-[26rem] divide-y divide-white/5 overflow-auto rounded-2xl border border-white/10">
              {pendingReturns.length === 0 && <li className="p-4 text-xs text-slate-500">مفيش مرتجعات مع المندوب ده.</li>}
              {pendingReturns.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-white" dir="ltr">{s.tracking_number}</div>
                    <div className="truncate text-slate-400">{s.recipient_name} — {s.merchant_store}</div>
                  </div>
                  <button
                    onClick={() => handlePick(s)}
                    disabled={busy}
                    aria-label={`استلم مرتجع ${s.tracking_number}`}
                    className="shrink-0 rounded-xl border border-teal-400/30 bg-teal-400/10 px-3 py-1.5 font-bold text-teal-300 hover:bg-teal-400/20 cursor-pointer disabled:opacity-50"
                  >
                    استلم
                  </button>
                </li>
              ))}
            </ul>
          </section>
          </div>
        ) : view === 'mine' ? (
          <div className="flex-1 overflow-auto p-5">
            <p className="mb-3 text-xs text-slate-400">
              المندوب غلط في حالة شحنة؟ اضغط "تعديل" وغيّر الحالة، والحسابات بتتظبط لوحدها. الشحنات اللي اتسلّمت عهدتها أو اتحاسب عليها التاجر متقفلة.
            </p>
            <ul className="divide-y divide-white/5 rounded-2xl border border-white/10">
              {mine.length === 0 && <li className="p-4 text-xs text-slate-500">مفيش شحنات على المندوب ده.</li>}
              {mine.map((s) => {
                const locked = !!s.merchant_settled || !!s.courier_settlement_id;
                return (
                  <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-white" dir="ltr">{s.tracking_number}</span>
                        <StatusBadge status={displayStatus(s)} />
                      </div>
                      <div className="truncate text-slate-400">
                        {s.recipient_name} — {s.zone_name} • {s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : 'مدفوع'}
                      </div>
                    </div>
                    {locked ? (
                      <span className="shrink-0 text-[11px] text-slate-500">متقفلة (اتحاسب عليها)</span>
                    ) : (
                      <button
                        onClick={() => onSelectShipment?.(s.id)}
                        aria-label={`تعديل ${s.tracking_number}`}
                        className="shrink-0 rounded-xl border border-white/12 bg-white/5 px-3.5 py-1.5 font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
                      >
                        تعديل
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-auto p-5 md:grid-cols-2">
          <section className="space-y-3">
            <form onSubmit={handleScan} className="flex gap-2">
              <div className="relative flex-1">
                <ScanBarcode className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-amber-400" />
                <input
                  ref={inputRef}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="رقم البوليصة"
                  aria-label="رقم البوليصة"
                  className="lux-input w-full rounded-xl py-3 pl-3 pr-11 font-mono text-base placeholder:font-sans"
                  dir="ltr"
                />
              </div>
              <button type="submit" disabled={busy} className="lux-btn-gold rounded-xl px-5 text-sm cursor-pointer disabled:opacity-50">
                تسجيل
              </button>
            </form>
            {msg && (
              <div role="status" className={`rounded-xl border p-3 text-sm font-bold ${msg.ok ? 'border-teal-400/30 bg-teal-400/15 text-teal-200' : 'border-rose-500/30 bg-rose-500/15 text-rose-200'}`}>
                {msg.text}
              </div>
            )}

            <div className="rounded-2xl border border-white/10">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <div className="text-sm font-extrabold text-white">اتسجلت دلوقتي ({added.length})</div>
                <div className="text-xs font-bold text-amber-300">تحصيل: {formatCurrency(total)}</div>
              </div>
              {added.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">لسه مفيش. أول شحنة تمسحها هتظهر هنا.</p>
              ) : (
                <ul className="max-h-72 divide-y divide-white/5 overflow-auto">
                  {added.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                      <div>
                        <div className="font-mono font-bold text-white" dir="ltr">{s.tracking_number}</div>
                        <div className="text-slate-400">{s.recipient_name} — {s.zone_name}</div>
                      </div>
                      <div className="text-left font-bold text-amber-300">{s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : 'مدفوع'}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button onClick={onPrintSheet} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 py-2.5 text-sm font-bold text-amber-300 hover:bg-amber-400/20 cursor-pointer">
              <Printer className="h-4 w-4" />
              طباعة شيت {courier.name}
            </button>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-extrabold text-white">شحنات مش مع أي مندوب ({unassigned.length})</div>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="ابحث بالمنطقة، العميل، أو التاجر" className="lux-input w-full rounded-xl py-2 pl-3 pr-9 text-sm" />
            </div>
            <ul className="max-h-[26rem] divide-y divide-white/5 overflow-auto rounded-2xl border border-white/10">
              {shown.length === 0 && <li className="p-4 text-xs text-slate-500">مفيش شحنات من غير مندوب.</li>}
              {shown.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-white" dir="ltr">{s.tracking_number}</span>
                      <StatusBadge status={s.status} />
                    </div>
                    <div className="truncate text-slate-400">{s.recipient_name} — {s.zone_name}{s.recipient_city && s.recipient_city !== s.zone_name ? ` / ${s.recipient_city}` : ''}</div>
                  </div>
                  <button
                    onClick={() => handlePick(s)}
                    disabled={busy}
                    aria-label={`سجّل ${s.tracking_number} على ${courier.name}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-teal-400/30 bg-teal-400/10 px-3 py-1.5 font-bold text-teal-300 hover:bg-teal-400/20 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    سجّل
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
        )}
      </div>
    </div>
  );
}
