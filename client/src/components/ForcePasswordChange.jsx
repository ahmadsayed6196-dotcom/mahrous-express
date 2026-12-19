import React, { useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { apiRequest, setToken } from '../lib/api';

// Shown instead of the app until a user with a weak or admin-set password picks their own.
export default function ForcePasswordChange({ user, portalMode, onDone, onLogout }) {
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (form.new_password !== form.confirm) return setError('كلمة المرور الجديدة وتأكيدها غير متطابقين');
    setSaving(true);
    try {
      const res = await apiRequest('/api/auth/password', {
        method: 'PUT',
        body: { current_password: form.current_password, new_password: form.new_password },
      });
      setToken(res.token, portalMode);
      onDone(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const field = (key, label) => (
    <div>
      <label className="mb-1 block text-xs font-bold text-slate-300">{label}</label>
      <input
        required
        type="password"
        minLength={key === 'current_password' ? 1 : 8}
        autoComplete={key === 'current_password' ? 'current-password' : 'new-password'}
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className="lux-input w-full rounded-xl px-3 py-2.5 text-sm"
        dir="ltr"
      />
    </div>
  );

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#080a0f] p-4">
      <form onSubmit={submit} className="lux-card w-full max-w-md space-y-4 rounded-3xl p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-400/15 text-amber-300">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-black text-white">غيّر كلمة المرور للمتابعة</h1>
            <p className="text-xs text-slate-400">{user.email}</p>
          </div>
        </div>
        <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
          كلمة المرور الحالية ضعيفة أو حددها المدير لك. اختر كلمة مرور جديدة خاصة بك: 8 أحرف على الأقل، ويُفضل خلط حروف وأرقام.
        </p>
        {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 p-3 text-xs font-bold text-rose-300">{error}</div>}
        {field('current_password', 'كلمة المرور الحالية')}
        {field('new_password', 'كلمة المرور الجديدة')}
        {field('confirm', 'تأكيد كلمة المرور الجديدة')}
        <button type="submit" disabled={saving} className="lux-btn-gold w-full rounded-xl py-3 text-sm cursor-pointer">
          {saving ? 'جاري الحفظ...' : 'حفظ كلمة المرور والمتابعة'}
        </button>
        <button type="button" onClick={onLogout} className="inline-flex w-full items-center justify-center gap-2 text-xs font-bold text-slate-400 hover:text-white cursor-pointer">
          <LogOut className="h-4 w-4" />
          تسجيل الخروج
        </button>
      </form>
    </div>
  );
}
