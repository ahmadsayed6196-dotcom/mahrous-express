import React, { useEffect, useState } from 'react';
import { Truck, Plus, X, Phone, Wallet, MapPin, Printer, ScanBarcode } from 'lucide-react';
import CourierOrdersModal from '../components/CourierOrdersModal';
import CourierSheetModal from '../components/CourierSheetModal';
import { apiRequest, formatCurrency } from '../lib/api';

const COURIER_STATUS = {
  available: { label: 'متاح', cls: 'border-teal-400/30 bg-teal-400/15 text-teal-300' },
  on_route: { label: 'في خط السير', cls: 'border-amber-400/35 bg-amber-400/15 text-amber-300' },
  off_duty: { label: 'غير متاح', cls: 'border-slate-500/30 bg-slate-500/15 text-slate-400' },
};

export default function CouriersPage({ zones = [], onDataChanged, companyName, refreshKey, onSelectShipment }) {
  const [couriers, setCouriers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sheetFor, setSheetFor] = useState(null);
  const [ordersFor, setOrdersFor] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/couriers');
      setCouriers(res.couriers || []);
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
      phone: '',
      email: '',
      password: '',
      national_id: '',
      vehicle_type: 'دراجة نارية',
      vehicle_plate: '',
      zone_id: zones[0]?.id ? String(zones[0].id) : '',
      commission_per_delivery: '22',
    });
    setModalOpen(true);
  }

  function openEdit(c) {
    setEditing(c);
    setError('');
    setForm({
      name: c.name,
      phone: c.phone,
      national_id: c.national_id || '',
      vehicle_type: c.vehicle_type,
      vehicle_plate: c.vehicle_plate || '',
      zone_id: c.zone_id ? String(c.zone_id) : '',
      commission_per_delivery: String(c.commission_per_delivery || 20),
      status: c.status,
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) await apiRequest(`/api/couriers/${editing.id}`, { method: 'PUT', body: form });
      else await apiRequest('/api/couriers', { method: 'POST', body: form });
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
          <h1 className="text-2xl font-black text-white">إدارة المناديب والأسطول</h1>
          <p className="mt-0.5 text-sm text-slate-400">
            متابعة المناديب، مناطق التغطية، عمولة التوصيل، والعهدة النقدية ({couriers.length} مندوب)
          </p>
        </div>
        <button
          onClick={openNew}
          className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          إضافة مندوب جديد
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">جاري تحميل بيانات المناديب...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {couriers.map((c) => {
            const st = COURIER_STATUS[c.status] || COURIER_STATUS.available;
            return (
              <div key={c.id} className="lux-card rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/15 text-amber-300">
                      <Truck className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-white">{c.name}</h3>
                      <div className="text-xs text-slate-400">
                        {c.vehicle_type} {c.vehicle_plate ? `• ${c.vehicle_plate}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${st.cls}`}>{st.label}</span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/8 bg-white/[0.03] p-3 text-center">
                  <div>
                    <div className="text-[11px] text-slate-400">معه حالياً</div>
                    <div className="mt-0.5 text-base font-black text-sky-400">{c.active_shipments}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">تم التسليم</div>
                    <div className="mt-0.5 text-base font-black text-teal-400">{c.delivered_shipments}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">عهدة COD</div>
                    <div className="mt-0.5 text-sm font-black text-amber-300 tabular-nums">
                      {formatCurrency(c.cash_in_hand)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-teal-400" />
                    المنطقة: <strong className="text-slate-200">{c.zone_name || 'عام'}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Wallet className="h-3.5 w-3.5 text-amber-400" />
                    العمولة: <strong className="text-slate-200">{c.commission_per_delivery} ج.م</strong>
                  </span>
                </div>

                <div className="flex items-center justify-between border-t border-white/8 pt-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-300" dir="ltr">
                    <Phone className="h-3.5 w-3.5 text-slate-500" />
                    {c.phone}
                  </span>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      onClick={() => setOrdersFor(c)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/30 bg-teal-400/10 px-3 py-1.5 text-xs font-bold text-teal-300 hover:bg-teal-400/20 cursor-pointer"
                    >
                      <ScanBarcode className="h-3.5 w-3.5" />
                      تسجيل أوردرات
                    </button>
                    <button
                      onClick={() => setSheetFor(c)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/20 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      شيت الشحنات
                    </button>
                    <button
                      onClick={() => openEdit(c)}
                      className="rounded-xl border border-white/12 bg-white/5 px-3.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      تعديل
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="lux-card w-full max-w-lg rounded-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <h3 className="text-lg font-extrabold text-white">
                {editing ? 'تعديل بيانات المندوب' : 'إضافة مندوب توصيل جديد'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              {error && <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs font-bold text-rose-300">{error}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">اسم المندوب *</label>
                  <input required value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">رقم الهاتف *</label>
                  <input required value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                {!editing && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-300">البريد الإلكتروني *</label>
                      <input required type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
                    </div>
                  </>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">{editing ? 'كلمة مرور مؤقتة جديدة (اتركها فارغة لعدم التغيير)' : 'كلمة مرور مؤقتة * (8 أحرف على الأقل)'}</label>
                  <input required={!editing} minLength={8} value={form.password || ''} onChange={(e) => setForm({ ...form, password: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">وسيلة التوصيل</label>
                  <select value={form.vehicle_type || 'دراجة نارية'} onChange={(e) => setForm({ ...form, vehicle_type: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm">
                    <option value="دراجة نارية">دراجة نارية</option>
                    <option value="سيارة ملاكي">سيارة ملاكي</option>
                    <option value="فان توصيل">فان توصيل</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">رقم اللوحة</label>
                  <input value={form.vehicle_plate || ''} onChange={(e) => setForm({ ...form, vehicle_plate: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">منطقة التغطية</label>
                  <select value={form.zone_id || ''} onChange={(e) => setForm({ ...form, zone_id: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm">
                    <option value="">عام</option>
                    {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">عمولة التوصيل (ج.م)</label>
                  <input type="number" min="0" value={form.commission_per_delivery || '20'} onChange={(e) => setForm({ ...form, commission_per_delivery: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                {editing && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-slate-300">حالة المندوب</label>
                    <select value={form.status || 'available'} onChange={(e) => setForm({ ...form, status: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm">
                      <option value="available">متاح</option>
                      <option value="on_route">في خط السير</option>
                      <option value="off_duty">غير متاح</option>
                    </select>
                  </div>
                )}
              </div>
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
      {ordersFor && (
        <CourierOrdersModal
          courier={ordersFor}
          onClose={() => {
            setOrdersFor(null);
            load(); // refresh "معه حالياً" counts
          }}
          onDataChanged={onDataChanged}
          refreshKey={refreshKey}
          onSelectShipment={onSelectShipment}
          onPrintSheet={() => {
            setSheetFor(ordersFor);
            setOrdersFor(null);
            load();
          }}
        />
      )}
      {sheetFor && <CourierSheetModal courier={sheetFor} companyName={companyName} onClose={() => setSheetFor(null)} />}
    </div>
  );
}
