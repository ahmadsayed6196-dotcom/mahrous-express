import React, { useEffect, useState } from 'react';
import { ShieldCheck, Plus, X, KeyRound, Phone } from 'lucide-react';
import { apiRequest, setToken } from '../lib/api';

export default function AdminsPage({ currentUser }) {
  const [admins, setAdmins] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' });
  const [pwMsg, setPwMsg] = useState(null);

  async function load() {
    const res = await apiRequest('/api/admins');
    setAdmins(res.admins || []);
  }

  useEffect(() => {
    load();
  }, []);

  async function changeMyPassword(e) {
    e.preventDefault();
    setPwMsg(null);
    if (pw.new_password !== pw.confirm) {
      setPwMsg({ ok: false, text: 'كلمة المرور الجديدة وتأكيدها غير متطابقين' });
      return;
    }
    try {
      const res = await apiRequest('/api/auth/password', {
        method: 'PUT',
        body: { current_password: pw.current_password, new_password: pw.new_password },
      });
      setToken(res.token); // the old session ends when the password changes
      setPw({ current_password: '', new_password: '', confirm: '' });
      setPwMsg({ ok: true, text: 'تم تغيير كلمة المرور بنجاح' });
    } catch (err) {
      setPwMsg({ ok: false, text: err.message });
    }
  }

  function openNew() {
    setEditing(null);
    setError('');
    setForm({ name: '', email: '', phone: '', password: '' });
    setModalOpen(true);
  }

  function openEdit(a) {
    setEditing(a);
    setError('');
    setForm({ name: a.name, phone: a.phone || '', password: '', active: !!a.active });
    setModalOpen(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editing) await apiRequest(`/api/admins/${editing.id}`, { method: 'PUT', body: form });
      else await apiRequest('/api/admins', { method: 'POST', body: form });
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="lux-card rounded-2xl p-5">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-teal-400/25 bg-teal-400/15 text-teal-300">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-white">تغيير كلمة المرور الخاصة بي</h2>
            <p className="text-xs text-slate-400">{currentUser?.email}</p>
          </div>
        </div>
        <form onSubmit={changeMyPassword} className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-end">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-300">كلمة المرور الحالية</label>
            <input required type="password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-300">كلمة المرور الجديدة</label>
            <input required minLength={8} type="password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-300">تأكيد كلمة المرور الجديدة</label>
            <input required minLength={8} type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
          </div>
          <button type="submit" className="lux-btn-gold rounded-xl px-4 py-2.5 text-sm cursor-pointer">تغيير كلمة المرور</button>
        </form>
        {pwMsg && (
          <div className={`mt-3 rounded-xl border p-3 text-xs font-bold ${pwMsg.ok ? 'border-teal-400/30 bg-teal-400/15 text-teal-300' : 'border-rose-500/30 bg-rose-500/15 text-rose-300'}`}>
            {pwMsg.text}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">حسابات المديرين</h1>
          <p className="mt-0.5 text-sm text-slate-400">الموظفون الذين يملكون صلاحية الدخول للوحة التحكم ({admins.length} حساب)</p>
        </div>
        <button onClick={openNew} className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm cursor-pointer">
          <Plus className="h-4 w-4" />
          إضافة مدير جديد
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {admins.map((a) => (
          <div key={a.id} className="lux-card space-y-3 rounded-2xl p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/15 text-amber-300">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    {a.name} {a.id === currentUser?.id && <span className="text-xs text-teal-300">(أنت)</span>}
                  </h3>
                  <div className="font-mono text-[11px] text-slate-400">{a.email}</div>
                </div>
              </div>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${a.active ? 'border-teal-400/30 bg-teal-400/15 text-teal-300' : 'border-rose-500/30 bg-rose-500/15 text-rose-300'}`}>
                {a.active ? 'نشط' : 'موقوف'}
              </span>
            </div>
            <div className="flex items-center justify-between border-t border-white/8 pt-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-slate-300" dir="ltr">
                <Phone className="h-3.5 w-3.5 text-slate-500" />
                {a.phone || '—'}
              </span>
              <button onClick={() => openEdit(a)} className="rounded-xl border border-white/12 bg-white/5 px-3.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer">
                تعديل
              </button>
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="lux-card w-full max-w-lg overflow-hidden rounded-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <h3 className="text-lg font-extrabold text-white">{editing ? 'تعديل حساب المدير' : 'إضافة مدير جديد'}</h3>
              <button onClick={() => setModalOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-4 p-6">
              {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 p-3 text-xs font-bold text-rose-300">{error}</div>}
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">الاسم *</label>
                  <input required value={form.name || ''} onChange={(e) => setForm({ ...form, name: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">رقم الهاتف</label>
                  <input value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
                </div>
                {!editing && (
                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-300">البريد الإلكتروني للدخول *</label>
                    <input required type="email" value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
                  </div>
                )}
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">
                    {editing ? 'كلمة مرور مؤقتة جديدة (اتركها فارغة لعدم التغيير)' : 'كلمة المرور المؤقتة * (8 أحرف على الأقل)'}
                  </label>
                  <input required={!editing} minLength={8} value={form.password || ''} onChange={(e) => setForm({ ...form, password: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" dir="ltr" />
                </div>
                {editing && (
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-slate-300">حالة الحساب</label>
                    <select value={form.active ? '1' : '0'} onChange={(e) => setForm({ ...form, active: e.target.value === '1' })} className="lux-input w-full rounded-xl px-3 py-2 text-sm">
                      <option value="1">نشط</option>
                      <option value="0">موقوف (لا يستطيع الدخول)</option>
                    </select>
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2 border-t border-white/10 pt-3">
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
