import React, { useEffect, useState } from 'react';
import { MapPin, Plus, X, Edit2 } from 'lucide-react';
import { apiRequest, formatCurrency } from '../lib/api';

export default function ZonesPage({ onDataChanged }) {
  const [zones, setZones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/zones');
      setZones(res.zones || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function openNew() {
    setEditing(null);
    setError('');
    setForm({
      name: '',
      code: '',
      shipping_fee: '60',
      return_fee: '30',
      extra_kg_fee: '10',
      estimated_days: '1-2 يوم',
      active: true,
    });
    setModalOpen(true);
  }

  function openEdit(z) {
    setEditing(z);
    setError('');
    setForm({
      name: z.name,
      code: z.code,
      shipping_fee: String(z.shipping_fee),
      return_fee: String(z.return_fee),
      extra_kg_fee: String(z.extra_kg_fee),
      estimated_days: z.estimated_days,
      active: Boolean(z.active),
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) await apiRequest(`/api/zones/${editing.id}`, { method: 'PUT', body: form });
      else await apiRequest('/api/zones', { method: 'POST', body: form });
      setModalOpen(false);
      await load();
      onDataChanged?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">المحافظات ومعدلات الشحن</h1>
          <p className="mt-0.5 text-sm text-slate-400">
            تحديد تكلفة الشحن الأساسية، رسوم المرتجع، وسعر الكيلو الإضافي لكل محافظة
          </p>
        </div>
        <button
          onClick={openNew}
          className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          إضافة محافظة / منطقة
        </button>
      </div>

      <div className="lux-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="bg-white/[0.03] text-xs font-bold text-slate-400 border-b border-white/10">
              <tr>
                <th className="px-5 py-3.5">المحافظة / المنطقة</th>
                <th className="px-4 py-3.5">كود الفرز</th>
                <th className="px-4 py-3.5">سعر الشحن الأساسي</th>
                <th className="px-4 py-3.5">رسوم المرتجع</th>
                <th className="px-4 py-3.5">الكيلو الإضافي</th>
                <th className="px-4 py-3.5">مدة التوصيل</th>
                <th className="px-4 py-3.5">الشحنات</th>
                <th className="px-4 py-3.5">الحالة</th>
                <th className="px-4 py-3.5 text-center">تعديل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-sm text-slate-500">جاري التحميل...</td>
                </tr>
              ) : (
                zones.map((z) => (
                  <tr key={z.id} className="hover:bg-white/[0.03] transition">
                    <td className="px-5 py-3.5 font-bold text-white flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-amber-400" />
                      {z.name}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-md border border-amber-400/30 bg-amber-400/15 px-2 py-0.5 font-mono text-xs font-extrabold text-amber-300">
                        {z.code}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-extrabold text-teal-300 tabular-nums">
                      {formatCurrency(z.shipping_fee)}
                    </td>
                    <td className="px-4 py-3.5 text-rose-400 font-semibold tabular-nums">
                      {formatCurrency(z.return_fee)}
                    </td>
                    <td className="px-4 py-3.5 text-slate-300 tabular-nums">{formatCurrency(z.extra_kg_fee)}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-400">{z.estimated_days}</td>
                    <td className="px-4 py-3.5 font-bold text-white">{z.shipments_count}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          z.active
                            ? 'border-teal-400/30 bg-teal-400/15 text-teal-300'
                            : 'border-slate-500/30 bg-slate-500/15 text-slate-400'
                        }`}
                      >
                        {z.active ? 'مفعلة' : 'موقوفة'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <button
                        onClick={() => openEdit(z)}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:border-amber-400/40 hover:text-amber-300 cursor-pointer"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="lux-card w-full max-w-md rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <h3 className="text-lg font-extrabold text-white">
                {editing ? 'تعديل أسعار المنطقة' : 'إضافة منطقة شحن جديدة'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              {error && <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs font-bold text-rose-300">{error}</div>}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1 block text-xs font-bold text-slate-300">اسم المنطقة *</label>
                  <input required value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="mb-1 block text-xs font-bold text-slate-300">كود الفرز *</label>
                  <input required maxLength={6} placeholder="CAI" value={form.code || ''} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className="lux-input w-full rounded-xl px-3 py-2 text-sm font-mono" dir="ltr" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">سعر الشحن (ج.م)</label>
                  <input type="number" min="0" value={form.shipping_fee || ''} onChange={(e) => setForm({ ...form, shipping_fee: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">رسوم المرتجع (ج.م)</label>
                  <input type="number" min="0" value={form.return_fee || ''} onChange={(e) => setForm({ ...form, return_fee: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">الكيلو الإضافي (ج.م)</label>
                  <input type="number" min="0" value={form.extra_kg_fee || ''} onChange={(e) => setForm({ ...form, extra_kg_fee: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">مدة التوصيل</label>
                  <input value={form.estimated_days || ''} onChange={(e) => setForm({ ...form, estimated_days: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
              </div>
              {editing && (
                <label className="inline-flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
                  <input type="checkbox" checked={Boolean(form.active)} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="accent-amber-400" />
                  المنطقة مفعلة للشحن
                </label>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-300 cursor-pointer">إلغاء</button>
                <button type="submit" disabled={saving} className="lux-btn-gold rounded-xl px-5 py-2 text-xs cursor-pointer">
                  {saving ? 'جاري الحفظ...' : 'حفظ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
