import React, { useEffect, useState } from 'react';
import { ShieldCheck, LogOut, Copy, Download } from 'lucide-react';
import { apiRequest } from '../lib/api';

export function RecoveryCodes({ codes, email }) {
  const text = `أكواد الدخول الاحتياطية — ${email}\nكل كود يُستخدم مرة واحدة فقط.\n\n${codes.join('\n')}\n`;
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-black/30 p-3 font-mono text-sm text-white" dir="ltr">
        {codes.map((c) => (
          <div key={c} className="text-center">{c}</div>
        ))}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true))}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
        >
          <Copy className="h-4 w-4" />
          {copied ? 'تم النسخ' : 'نسخ'}
        </button>
        <button
          type="button"
          onClick={() => {
            const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
            Object.assign(document.createElement('a'), { href: url, download: 'recovery-codes.txt' }).click();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
          }}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/5 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
        >
          <Download className="h-4 w-4" />
          تنزيل ملف
        </button>
      </div>
    </div>
  );
}

// Shown instead of the admin panel until the admin links an authenticator app.
export default function TwoFactorSetup({ user, onDone, onLogout }) {
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState(null);
  const [nextUser, setNextUser] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest('/api/auth/2fa/setup', { method: 'POST' }).then(setSetup).catch((err) => setError(err.message));
  }, []);

  async function enable(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await apiRequest('/api/auth/2fa/enable', { method: 'POST', body: { code } });
      setCodes(res.recovery_codes);
      setNextUser(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#080a0f] p-4">
      <div className="lux-card w-full max-w-lg space-y-4 rounded-3xl p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-400/30 bg-teal-400/15 text-teal-300">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-black text-white">{codes ? 'احفظ الأكواد الاحتياطية' : 'فعّل كود التأكيد لحساب المدير'}</h1>
            <p className="text-xs text-slate-400" dir="ltr">{user.email}</p>
          </div>
        </div>

        {error && <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 p-3 text-xs font-bold text-rose-300">{error}</div>}

        {codes ? (
          <>
            <p className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs leading-relaxed text-amber-200">
              لو الموبايل ضاع أو اتمسح التطبيق، تقدر تدخل بواحد من الأكواد دي بدل كود التأكيد. كل كود يُستخدم مرة واحدة.
              <strong> احفظها دلوقتي في مكان آمن بعيد عن الموبايل، مش هتظهر تاني.</strong>
            </p>
            <RecoveryCodes codes={codes} email={user.email} />
            <button onClick={() => onDone(nextUser)} className="lux-btn-gold w-full rounded-xl py-3 text-sm cursor-pointer">
              حفظت الأكواد، ادخل لوحة التحكم
            </button>
          </>
        ) : (
          <form onSubmit={enable} className="space-y-4">
            <ol className="list-decimal space-y-1.5 pr-5 text-sm text-slate-300">
              <li>
                نزّل تطبيق <strong className="text-white">Google Authenticator</strong> أو <strong className="text-white">Microsoft Authenticator</strong> على موبايلك.
              </li>
              <li>من التطبيق اضغط <strong className="text-white">+</strong> وامسح الكود ده:</li>
            </ol>
            <div className="flex justify-center">
              {setup ? (
                <img src={setup.qr} alt="QR code لربط تطبيق المصادقة" width={200} height={200} className="rounded-xl bg-white p-2" />
              ) : (
                <div className="flex h-[200px] w-[200px] items-center justify-center rounded-xl bg-white/5 text-xs text-slate-500">جاري التحميل...</div>
              )}
            </div>
            {setup && (
              <p className="text-center text-[11px] text-slate-500">
                مش قادر تمسح؟ اختار "إدخال مفتاح" واكتب:
                <br />
                <span className="select-all font-mono text-xs text-slate-300" dir="ltr">{setup.secret.match(/.{1,4}/g).join(' ')}</span>
              </p>
            )}
            <ol start={3} className="list-decimal pr-5 text-sm text-slate-300">
              <li>اكتب الكود اللي ظهر في التطبيق (6 أرقام):</li>
            </ol>
            <input
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="000000"
              className="lux-input w-full rounded-xl px-3.5 py-3 text-center font-mono text-2xl tracking-[0.4em]"
              dir="ltr"
            />
            <button type="submit" disabled={saving || !setup} className="lux-btn-gold w-full rounded-xl py-3 text-sm cursor-pointer">
              {saving ? 'جاري التحقق...' : 'تفعيل'}
            </button>
            <button type="button" onClick={onLogout} className="inline-flex w-full items-center justify-center gap-2 text-xs font-bold text-slate-400 hover:text-white cursor-pointer">
              <LogOut className="h-4 w-4" />
              تسجيل الخروج
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
