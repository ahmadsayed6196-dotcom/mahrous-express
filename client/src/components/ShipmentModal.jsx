import React, { useMemo, useState } from 'react';
import { X, PackagePlus, Calculator } from 'lucide-react';
import { apiRequest, formatCurrency } from '../lib/api';

// `shipment` given = edit that shipment (admin): same form, prefilled, plus a manual shipping price
export default function ShipmentModal({ open, onClose, onCreated, onSaved, shipment, user, zones = [], merchants = [], couriers = [] }) {
  const editing = !!shipment;
  const [form, setForm] = useState(() => editing ? fromShipment(shipment) : {
    merchant_id: user?.role === 'merchant' ? String(user.merchant_id) : merchants[0]?.id ? String(merchants[0].id) : '',
    zone_id: zones[0]?.id ? String(zones[0].id) : '',
    courier_id: '',
    recipient_name: '',
    recipient_phone: '',
    recipient_alt_phone: '',
    recipient_city: '',
    recipient_address: '',
    item_description: '',
    weight_kg: '1',
    pieces_count: '1',
    payment_type: 'cod',
    cod_amount: '',
    fragile: false,
    allow_open: true,
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selectedZone = useMemo(
    () => zones.find((z) => String(z.id) === String(form.zone_id)),
    [zones, form.zone_id]
  );

  const selectedMerchant = useMemo(
    () => merchants.find((m) => String(m.id) === String(form.merchant_id)),
    [merchants, form.merchant_id]
  );

  const estimatedFee = useMemo(() => {
    if (!selectedZone) return 0;
    const base = Number(selectedZone.shipping_fee) || 0;
    const wt = Math.max(0.1, Number(form.weight_kg) || 1);
    const extraKg = Math.max(0, Math.ceil(wt - 3));
    const discount = Number(selectedMerchant?.custom_discount || 0);
    return Math.max(0, base + extraKg * (Number(selectedZone.extra_kg_fee) || 0) - discount);
  }, [selectedZone, selectedMerchant, form.weight_kg]);

  if (!open) return null;

  const setField = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        ...form,
        merchant_id: user.role === 'merchant' ? user.merchant_id : Number(form.merchant_id),
        zone_id: Number(form.zone_id),
        courier_id: form.courier_id ? Number(form.courier_id) : null,
        weight_kg: Number(form.weight_kg) || 1,
        pieces_count: Number(form.pieces_count) || 1,
        cod_amount: form.payment_type === 'cod' ? Number(form.cod_amount) || 0 : 0,
      };
      if (editing) {
        const res = await apiRequest(`/api/shipments/${shipment.id}`, {
          method: 'PUT',
          body: { ...payload, shipping_fee: Number(form.shipping_fee), return_fee: Number(form.return_fee) },
        });
        onSaved?.(res.shipment);
      } else {
        const res = await apiRequest('/api/shipments', { method: 'POST', body: payload });
        onCreated?.(res.shipment);
      }
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="lux-card max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/15 text-amber-300">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-white">{editing ? `تعديل الشحنة ${shipment.tracking_number}` : 'إضافة شحنة وإصدار بوليصة جديدة'}</h3>
              <p className="text-xs text-slate-400">{editing ? `${shipment.merchant_store} — التعديل بيتسجّل في تاريخ الشحنة` : 'يتم توليد رقم التتبع وحساب تكلفة الشحن تلقائياً'}</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-4 py-3 text-sm font-medium text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {user?.role === 'admin' && !editing && (
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-300">التاجر / المتجر *</label>
                <select required value={form.merchant_id} onChange={(e) => setField('merchant_id', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2.5 text-sm">
                  <option value="">اختر التاجر...</option>
                  {merchants.map((m) => (
                    <option key={m.id} value={m.id}>{m.store_name} ({m.owner_name})</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-300">المحافظة / المنطقة *</label>
              <select required value={form.zone_id} onChange={(e) => setField('zone_id', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2.5 text-sm">
                <option value="">اختر المحافظة...</option>
                {zones.filter((z) => z.active).map((z) => (
                  <option key={z.id} value={z.id}>{z.name} — {z.shipping_fee} ج.م ({z.estimated_days})</option>
                ))}
              </select>
            </div>

            {user?.role === 'admin' && !editing && (
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-bold text-slate-300">إسناد لمندوب (اختياري)</label>
                <select value={form.courier_id} onChange={(e) => setField('courier_id', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2.5 text-sm">
                  <option value="">بدون إسناد حالياً</option>
                  {couriers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} — {c.zone_name || 'عام'} ({c.vehicle_type})</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 space-y-3.5">
            <div className="text-xs font-bold text-teal-300">بيانات العميل المستلم</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">اسم المستلم *</label>
                <input required type="text" placeholder="مثال: محمد أحمد علي" value={form.recipient_name} onChange={(e) => setField('recipient_name', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">رقم الهاتف *</label>
                <input required type="tel" placeholder="01xxxxxxxxx" value={form.recipient_phone} onChange={(e) => setField('recipient_phone', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">المدينة / الحي *</label>
                <input required type="text" placeholder="مثال: مدينة نصر / سموحة" value={form.recipient_city} onChange={(e) => setField('recipient_city', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-300">هاتف بديل</label>
                <input type="tel" placeholder="01xxxxxxxxx" value={form.recipient_alt_phone} onChange={(e) => setField('recipient_alt_phone', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2 text-sm" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-300">العنوان بالتفصيل *</label>
                <input required type="text" placeholder="الشارع، رقم العمارة، الدور، علامة مميزة..." value={form.recipient_address} onChange={(e) => setField('recipient_address', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2 text-sm" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-bold text-slate-300">وصف محتوى الشحنة *</label>
              <input required type="text" placeholder="مثال: جاكيت شتوي مقاس L + حذاء رياضي" value={form.item_description} onChange={(e) => setField('item_description', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2.5 text-sm" />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">طريقة الدفع</label>
              <select value={form.payment_type} onChange={(e) => setField('payment_type', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2.5 text-sm">
                <option value="cod">دفع عند الاستلام (COD)</option>
                <option value="prepaid">مدفوع مسبقاً</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">مبلغ التحصيل (ج.م)</label>
              <input type="number" min="0" step="0.5" disabled={form.payment_type === 'prepaid'} required={form.payment_type === 'cod'} placeholder="0" value={form.payment_type === 'prepaid' ? '0' : form.cod_amount} onChange={(e) => setField('cod_amount', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2.5 text-sm disabled:opacity-40" />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">الوزن (كجم)</label>
                <input type="number" min="0.1" step="0.1" value={form.weight_kg} onChange={(e) => setField('weight_kg', e.target.value)} className="lux-input w-full rounded-xl px-3 py-2.5 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">القطع</label>
                <input type="number" min="1" value={form.pieces_count} onChange={(e) => setField('pieces_count', e.target.value)} className="lux-input w-full rounded-xl px-3 py-2.5 text-sm" />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <label className="inline-flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
              <input type="checkbox" checked={form.allow_open} onChange={(e) => setField('allow_open', e.target.checked)} className="h-4 w-4 accent-amber-400" />
              السماح للعميل بفتح ومعاينة الشحنة
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
              <input type="checkbox" checked={form.fragile} onChange={(e) => setField('fragile', e.target.checked)} className="h-4 w-4 accent-rose-500" />
              شحنة قابلة للكسر
            </label>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-300">ملاحظات للمندوب (اختياري)</label>
            <input type="text" placeholder="مثال: الاتصال قبل الوصول بنصف ساعة..." value={form.notes} onChange={(e) => setField('notes', e.target.value)} className="lux-input w-full rounded-xl px-3.5 py-2 text-sm" />
          </div>

          {editing && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-amber-200">مصاريف الشحن (ج.م)</label>
                <input type="number" min="0" step="0.5" required value={form.shipping_fee} onChange={(e) => setField('shipping_fee', e.target.value)} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-amber-200">رسوم المرتجع (ج.م)</label>
                <input type="number" min="0" step="0.5" required value={form.return_fee} onChange={(e) => setField('return_fee', e.target.value)} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
              </div>
              <div className="flex items-end">
                <button type="button" onClick={() => setForm((f) => ({ ...f, shipping_fee: String(estimatedFee), return_fee: String(selectedZone?.return_fee ?? f.return_fee) }))} className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer">
                  احسبهم من سعر المحافظة ({formatCurrency(estimatedFee)})
                </button>
              </div>
            </div>
          )}

          {!editing && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-400/30 bg-teal-400/10 px-4 py-3">
            <div className="flex items-center gap-2 text-teal-200">
              <Calculator className="h-4 w-4 text-teal-400" />
              <span className="text-xs font-bold">تكلفة الشحن المحسوبة تلقائياً:</span>
            </div>
            <div className="flex items-center gap-4 text-sm">
              <span className="font-black text-teal-300 tabular-nums">{formatCurrency(estimatedFee)}</span>
              {form.payment_type === 'cod' && Number(form.cod_amount) > 0 && (
                <span className="text-xs text-slate-300">
                  صافي التاجر:{' '}
                  <strong className="text-amber-300 tabular-nums">
                    {formatCurrency(Number(form.cod_amount) - estimatedFee)}
                  </strong>
                </span>
              )}
            </div>
          </div>

          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
            <button type="button" onClick={onClose} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-300 hover:bg-white/5 cursor-pointer">
              إلغاء
            </button>
            <button type="submit" disabled={saving} className="lux-btn-gold rounded-xl px-6 py-2.5 text-sm disabled:opacity-50 cursor-pointer">
              {saving ? 'جاري الحفظ...' : editing ? 'حفظ التعديلات' : 'حفظ وإصدار البوليصة'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function fromShipment(s) {
  const str = (v) => (v === null || v === undefined ? '' : String(v));
  return {
    merchant_id: str(s.merchant_id),
    zone_id: str(s.zone_id),
    courier_id: str(s.courier_id),
    recipient_name: str(s.recipient_name),
    recipient_phone: str(s.recipient_phone),
    recipient_alt_phone: str(s.recipient_alt_phone),
    recipient_city: str(s.recipient_city),
    recipient_address: str(s.recipient_address),
    item_description: str(s.item_description),
    weight_kg: str(s.weight_kg),
    pieces_count: str(s.pieces_count),
    payment_type: s.payment_type,
    cod_amount: str(s.cod_amount),
    fragile: !!s.fragile,
    allow_open: !!s.allow_open,
    notes: str(s.notes),
    shipping_fee: str(s.shipping_fee),
    return_fee: str(s.return_fee),
  };
}
