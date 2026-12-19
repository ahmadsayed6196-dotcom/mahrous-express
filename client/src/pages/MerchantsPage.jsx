import React, { useEffect, useState } from 'react';
import { Store, Plus, X, Phone, CreditCard, Percent } from 'lucide-react';
import { apiRequest, formatCurrency } from '../lib/api';

export default function MerchantsPage({ zones = [], onDataChanged }) {
  const [merchants, setMerchants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/merchants');
      setMerchants(res.merchants || []);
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
      store_name: '',
      owner_name: '',
      phone: '',
      email: '',
      password: '',
      address: '',
      zone_id: zones[0]?.id ? String(zones[0].id) : '',
      payout_method: 'انستاباي',
      payout_account: '',
      custom_discount: '0',
      notes: '',
    });
    setModalOpen(true);
  }

  function openEdit(m) {
    setEditing(m);
    setError('');
    setForm({
      store_name: m.store_name,
      owner_name: m.owner_name,
      phone: m.phone,
      address: m.address || '',
      zone_id: m.zone_id ? String(m.zone_id) : '',
      payout_method: m.payout_method || 'انستاباي',
      payout_account: m.payout_account || '',
      custom_discount: String(m.custom_discount || 0),
      status: m.status,
      notes: m.notes || '',
      charge_return_on_paid_shipping: !!m.charge_return_on_paid_shipping,
    });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) await apiRequest(`/api/merchants/${editing.id}`, { method: 'PUT', body: form });
      else await apiRequest('/api/merchants', { method: 'POST', body: form });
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
          <h1 className="text-2xl font-black text-white">إدارة التجار والمتاجر</h1>
          <p className="mt-0.5 text-sm text-slate-400">
            حسابات التجار، الخصومات الخاصة، ومستحقاتهم المالية ({merchants.length} متجر)
          </p>
        </div>
        <button
          onClick={openNew}
          className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          إضافة تاجر جديد
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">جاري تحميل قائمة التجار...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {merchants.map((m) => {
            const rate = m.total_shipments > 0 ? Math.round((m.delivered_shipments / m.total_shipments) * 100) : 0;
            return (
              <div key={m.id} className="lux-card rounded-2xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-400/25 bg-teal-400/15 text-teal-300">
                      <Store className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-white">{m.store_name}</h3>
                      <div className="text-xs text-slate-400">
                        {m.owner_name} • {m.zone_name || 'عام'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                      m.status === 'active'
                        ? 'border-teal-400/30 bg-teal-400/15 text-teal-300'
                        : 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                    }`}
                  >
                    {m.status === 'active' ? 'نشط' : 'موقوف'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-white/8 bg-white/[0.03] p-3 text-center">
                  <div>
                    <div className="text-[11px] text-slate-400">الشحنات</div>
                    <div className="mt-0.5 text-base font-black text-white">{m.total_shipments}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">نسبة التسليم</div>
                    <div className="mt-0.5 text-base font-black text-teal-400">{rate}%</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">رصيد معلق</div>
                    <div className="mt-0.5 text-sm font-black text-amber-300 tabular-nums">
                      {formatCurrency(m.pending_balance)}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-slate-400">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                      <Phone className="h-3.5 w-3.5 text-slate-500" />
                      {m.phone}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">{m.login_email}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      <CreditCard className="h-3.5 w-3.5 text-slate-500" />
                      {m.payout_method}: <strong className="text-slate-200">{m.payout_account || '—'}</strong>
                    </span>
                    {m.custom_discount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-400/15 px-2 py-0.5 font-bold text-amber-300">
                        <Percent className="h-3 w-3" />
                        خصم {m.custom_discount} ج.م
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex justify-end border-t border-white/8 pt-3">
                  <button
                    onClick={() => openEdit(m)}
                    className="rounded-xl border border-white/12 bg-white/5 px-3.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    تعديل البيانات
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="lux-card max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <h3 className="text-lg font-extrabold text-white">
                {editing ? 'تعديل بيانات التاجر' : 'تسجيل تاجر جديد'}
              </h3>
              <button onClick={() => setModalOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              {error && <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-xs font-bold text-rose-300">{error}</div>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">اسم المتجر *</label>
                  <input required value={form.store_name || ''} onChange={(e) => setForm({ ...form, store_name: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">اسم المسؤول *</label>
                  <input required value={form.owner_name || ''} onChange={(e) => setForm({ ...form, owner_name: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">رقم الهاتف *</label>
                  <input required value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">المحافظة</label>
                  <select value={form.zone_id || ''} onChange={(e) => setForm({ ...form, zone_id: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm">
                    <option value="">اختر...</option>
                    {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                  </select>
                </div>
                {!editing && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-300">البريد الإلكتروني للدخول *</label>
                      <input required type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
                    </div>
                  </>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">{editing ? 'كلمة مرور مؤقتة جديدة (اتركها فارغة لعدم التغيير)' : 'كلمة مرور مؤقتة * (8 أحرف على الأقل)'}</label>
                  <input required={!editing} minLength={8} value={form.password || ''} onChange={(e) => setForm({ ...form, password: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">طريقة التحويل</label>
                  <select value={form.payout_method || 'انستاباي'} onChange={(e) => setForm({ ...form, payout_method: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm">
                    <option value="انستاباي">انستاباي</option>
                    <option value="تحويل بنكي">تحويل بنكي</option>
                    <option value="فودافون كاش">فودافون كاش</option>
                    <option value="كاش">كاش</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">رقم الحساب / المحفظة</label>
                  <input value={form.payout_account || ''} onChange={(e) => setForm({ ...form, payout_account: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">خصم خاص (ج.م)</label>
                  <input type="number" min="0" value={form.custom_discount || '0'} onChange={(e) => setForm({ ...form, custom_discount: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                {editing && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-300">الحالة</label>
                    <select value={form.status || 'active'} onChange={(e) => setForm({ ...form, status: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm">
                      <option value="active">نشط</option>
                      <option value="suspended">موقوف</option>
                    </select>
                  </div>
                )}
                <label className="sm:col-span-2 flex items-start gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!form.charge_return_on_paid_shipping}
                    onChange={(e) => setForm({ ...form, charge_return_on_paid_shipping: e.target.checked })}
                    className="mt-0.5 accent-amber-400"
                  />
                  <span>
                    <strong className="text-white">يدفع رسوم المرتجع حتى لو العميل دفع الشحن</strong>
                    <br />
                    لما العميل يرفض الشحنة ويدفع مصاريف الشحن للمندوب ("دفع شحن"): لو متعلّم، التاجر بيتخصم منه رسوم المرتجع. لو مش متعلّم، التاجر مش بيدفع حاجة.
                  </span>
                </label>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-bold text-slate-300">عنوان الاستلام</label>
                  <input value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-300 cursor-pointer">إلغاء</button>
                <button type="submit" disabled={saving} className="lux-btn-gold rounded-xl px-5 py-2 text-xs cursor-pointer">
                  {saving ? 'جاري الحفظ...' : 'حفظ البيانات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
