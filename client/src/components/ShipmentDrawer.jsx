import React, { useEffect, useState } from 'react';
import { X, Printer, Phone, MapPin, Package, Truck, Clock, UserCheck, CheckCircle2, Pencil } from 'lucide-react';
import ShipmentModal from './ShipmentModal';
import { apiRequest, formatCurrency, formatDateTime, STATUS_META, displayStatus } from '../lib/api';
import StatusBadge from './StatusBadge';

export default function ShipmentDrawer({ shipmentId, onClose, user, couriers = [], onUpdated, onPrintWaybill }) {
  const [shipment, setShipment] = useState(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [editZones, setEditZones] = useState([]);
  const [location, setLocation] = useState('');
  const [courierId, setCourierId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!shipmentId) {
      setShipment(null);
      return;
    }
    let alive = true;
    setLoading(true);
    setMsg('');
    apiRequest(`/api/shipments/${shipmentId}`)
      .then((res) => {
        if (!alive) return;
        setShipment(res.shipment);
        setStatus(displayStatus(res.shipment));
        setReturnReason(res.shipment.return_reason || '');
        setCourierId(res.shipment.courier_id ? String(res.shipment.courier_id) : '');
        setLocation(res.shipment.recipient_city || '');
        setNote('');
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [shipmentId]);

  if (!shipmentId) return null;
  // Settled with the merchant or courier: the money is final, so the status can't move (the server refuses too)
  const settled = !!shipment && (!!shipment.merchant_settled || !!shipment.courier_settlement_id);

  async function handleAssignCourier() {
    setBusy(true);
    setMsg('');
    try {
      const res = await apiRequest(`/api/shipments/${shipment.id}/assign`, {
        method: 'PATCH',
        body: { courier_id: courierId ? Number(courierId) : null },
      });
      setShipment(res.shipment);
      setStatus(displayStatus(res.shipment));
      setMsg('تم تحديث إسناد المندوب بنجاح');
      onUpdated?.();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateStatus(e) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      const res = await apiRequest(`/api/shipments/${shipment.id}/status`, {
        method: 'PATCH',
        body: { status, note, location, return_reason: status === 'returned' && returnReason ? returnReason : undefined },
      });
      setShipment(res.shipment);
      setStatus(displayStatus(res.shipment));
      setNote('');
      setMsg('تم تحديث حالة الشحنة وتسجيل الحدث في سجل التتبع');
      onUpdated?.();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-xl flex-col bg-[#0e121b] border-r border-white/10 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <div className="text-xs text-slate-400">تفاصيل الشحنة والبوليصة</div>
            <h3 className="font-mono text-lg font-black text-amber-300">
              {shipment?.tracking_number || '...'}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {shipment && user?.role === 'admin' && !settled && (
              <button
                onClick={async () => {
                  setEditZones((await apiRequest('/api/zones')).zones || []);
                  setEditing(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                <Pencil className="h-4 w-4" />
                تعديل البيانات والسعر
              </button>
            )}
            {shipment && (
              <button
                onClick={() => onPrintWaybill?.(shipment)}
                className="lux-btn-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs cursor-pointer"
              >
                <Printer className="h-4 w-4" />
                البوليصة
              </button>
            )}
            <button onClick={onClose} aria-label="إغلاق" className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {loading || !shipment ? (
            <div className="py-16 text-center text-sm text-slate-500">جاري تحميل بيانات الشحنة...</div>
          ) : (
            <>
              {msg && (
                <div className="flex items-center gap-2 rounded-xl border border-teal-400/30 bg-teal-400/15 px-4 py-2.5 text-xs font-bold text-teal-200">
                  <CheckCircle2 className="h-4 w-4" />
                  {msg}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="text-[11px] text-slate-400 mb-1">الحالة الحالية</div>
                  <StatusBadge status={displayStatus(shipment)} />
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="text-[11px] text-slate-400 mb-1">التحصيل (COD)</div>
                  <div className="text-base font-black text-amber-300 tabular-nums">
                    {shipment.payment_type === 'cod' ? formatCurrency(shipment.cod_amount) : 'مدفوع مسبقاً'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 col-span-2 sm:col-span-1">
                  <div className="text-[11px] text-slate-400 mb-1">تكلفة الشحن</div>
                  <div className="text-base font-extrabold text-teal-300 tabular-nums">
                    {formatCurrency(shipment.shipping_fee)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-white/[0.03] divide-y divide-white/8">
                <div className="p-4 space-y-1.5">
                  <div className="text-xs font-bold text-slate-400">المستلم</div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white">{shipment.recipient_name}</span>
                    <a
                      href={`tel:${shipment.recipient_phone}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-400/30 bg-teal-400/15 px-2.5 py-1 text-xs font-bold text-teal-300"
                      dir="ltr"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      {shipment.recipient_phone}
                    </a>
                  </div>
                  <div className="flex items-start gap-1.5 text-xs text-slate-300">
                    <MapPin className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                    <span>
                      {shipment.zone_name} — {shipment.recipient_city}، {shipment.recipient_address}
                    </span>
                  </div>
                </div>

                <div className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-slate-400">التاجر: </span>
                    <strong className="text-white">{shipment.merchant_store}</strong>
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-300">
                    <Package className="h-4 w-4 text-teal-400" />
                    <span>{shipment.item_description}</span>
                  </div>
                </div>
              </div>

              {user?.role === 'admin' && (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                    <UserCheck className="h-4 w-4" />
                    إسناد مندوب التوصيل
                  </div>
                  <div className="flex gap-2">
                    <select value={courierId} onChange={(e) => setCourierId(e.target.value)} className="lux-input flex-1 rounded-xl px-3 py-2 text-sm">
                      <option value="">— بدون مندوب —</option>
                      {couriers.map((c) => (
                        <option key={c.id} value={c.id}>{c.name} ({c.zone_name || 'عام'} — {c.vehicle_type})</option>
                      ))}
                    </select>
                    <button onClick={handleAssignCourier} disabled={busy} className="lux-btn-teal rounded-xl px-4 py-2 text-xs disabled:opacity-50 cursor-pointer">
                      حفظ الإسناد
                    </button>
                  </div>
                </div>
              )}

              {(user?.role === 'admin' || user?.role === 'courier') && (
                <form onSubmit={handleUpdateStatus} className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-teal-300">
                    <Truck className="h-4 w-4" />
                    تحديث حالة الشحنة
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select value={status} onChange={(e) => setStatus(e.target.value)} className="lux-input rounded-xl px-3 py-2 text-sm">
                      {Object.entries(STATUS_META)
                        // "handed to merchant" only makes sense for a return that is still with us (or already handed)
                        .filter(([key]) => key !== 'returned_to_merchant' || shipment.status === 'returned')
                        .filter(([key]) => !settled || key === displayStatus(shipment) || key === 'returned_to_merchant')
                        .map(([key, meta]) => (
                          <option key={key} value={key}>{meta.fullLabel}</option>
                        ))}
                    </select>
                    <input type="text" placeholder="الموقع الحالي" value={location} onChange={(e) => setLocation(e.target.value)} className="lux-input rounded-xl px-3 py-2 text-sm" />
                  </div>
                  {status === 'returned' && user?.role === 'admin' && (
                    <select value={returnReason} onChange={(e) => setReturnReason(e.target.value)} className="lux-input w-full rounded-xl px-3 py-2 text-sm" aria-label="سبب المرتجع">
                      <option value="">سبب المرتجع: بدون تحديد (التاجر يدفع رسوم المرتجع)</option>
                      <option value="evaded">تهرب: العميل مش بيرد أو مش موجود</option>
                      <option value="refused">رفض: العميل رفض الاستلام</option>
                      <option value="paid_shipping">دفع شحن: رفض ودفع مصاريف الشحن للمندوب</option>
                    </select>
                  )}
                  {settled && (
                    <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
                      الشحنة دي اتسوّت مالياً (اتحاسب عليها التاجر أو المندوب)، فمش ممكن تغيير حالتها من هنا عشان الحسابات ماتتلخبطش.
                      {shipment.status === 'returned' && !shipment.returned_to_merchant_at && ' تقدر بس تسجّل إن المرتجع اتسلّم للتاجر.'}
                    </p>
                  )}
                  <input type="text" placeholder="ملاحظة التحديث (اختياري)" value={note} onChange={(e) => setNote(e.target.value)} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                  <button type="submit" disabled={busy || status === displayStatus(shipment)} className="lux-btn-gold w-full rounded-xl py-2.5 text-xs disabled:opacity-50 cursor-pointer">
                    {busy ? 'جاري التحديث...' : 'اعتماد وتحديث الحالة'}
                  </button>
                </form>
              )}

              {shipment.signature_data && (
                <div className="rounded-xl border border-teal-400/30 bg-teal-400/10 p-4 space-y-2">
                  <div className="text-xs font-bold text-teal-300">توقيع المستلم المسجل عبر تطبيق المندوب</div>
                  <img src={shipment.signature_data} alt="توقيع العميل" className="h-24 rounded-lg bg-white p-1" />
                </div>
              )}

              <div>
                <div className="mb-3 flex items-center gap-1.5 text-sm font-extrabold text-white">
                  <Clock className="h-4 w-4 text-amber-400" />
                  سجل حركات الشحنة ({shipment.events?.length || 0})
                </div>
                <div className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:right-[9px] before:w-0.5 before:bg-white/10">
                  {(shipment.events || []).map((ev, idx) => (
                    <div key={ev.id} className="relative pr-7">
                      <span
                        className={`absolute right-1 top-1.5 h-3 w-3 rounded-full ring-4 ring-[#0e121b] ${
                          idx === 0 ? 'bg-amber-400' : 'bg-teal-400/50'
                        }`}
                      />
                      <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <StatusBadge status={ev.status} />
                          <span className="text-[11px] text-slate-400">{formatDateTime(ev.created_at)}</span>
                        </div>
                        <p className="mt-1.5 text-xs font-medium text-slate-200">{ev.note}</p>
                        <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
                          <span>الموقع: {ev.location}</span>
                          <span>•</span>
                          <span>بواسطة: {ev.actor_name}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      {editing && shipment && (
        <ShipmentModal
          open
          shipment={shipment}
          user={user}
          zones={editZones}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setShipment(updated);
            setMsg('تم حفظ تعديلات الشحنة وتسجيلها في سجل الحركات');
            onUpdated?.();
          }}
        />
      )}
    </div>
  );
}
