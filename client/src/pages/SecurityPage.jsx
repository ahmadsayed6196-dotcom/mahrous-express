import React, { useEffect, useState } from 'react';
import { ShieldAlert, RefreshCw, DatabaseBackup } from 'lucide-react';
import { apiRequest, getToken } from '../lib/api';
import NotificationsPrompt from '../components/NotificationsPrompt';
import AuditLog from '../components/AuditLog';

const TYPES = {
  login_failed: { label: 'دخول فاشل', cls: 'border-amber-400/30 bg-amber-400/15 text-amber-300' },
  login_blocked: { label: 'IP محظور مؤقتاً', cls: 'border-rose-500/30 bg-rose-500/15 text-rose-300' },
  forbidden: { label: 'محاولة وصول بدون صلاحية', cls: 'border-rose-500/30 bg-rose-500/15 text-rose-300' },
  server_error: { label: 'خطأ في الخادم', cls: 'border-violet-400/30 bg-violet-400/15 text-violet-300' },
  bad_request: { label: 'طلب غير صالح', cls: 'border-slate-500/30 bg-slate-500/15 text-slate-300' },
  track_not_found: { label: 'بحث تتبع برقم غير موجود', cls: 'border-sky-400/30 bg-sky-400/15 text-sky-300' },
  backup_downloaded: { label: 'تنزيل نسخة احتياطية', cls: 'border-teal-400/30 bg-teal-400/15 text-teal-300' },
  admin_login: { label: 'دخول مدير', cls: 'border-slate-500/30 bg-slate-500/15 text-slate-300' },
};

export default function SecurityPage() {
  const [data, setData] = useState({ events: [], last24h: [], topIps: [] });
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);

  async function load() {
    setLoading(true);
    try {
      setData(await apiRequest('/api/security-events'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const [backingUp, setBackingUp] = useState(false);
  const [view, setView] = useState('security');

  async function downloadBackup() {
    setBackingUp(true);
    try {
      const res = await fetch('/api/admin/backup', { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'تعذر إنشاء النسخة الاحتياطية');
      const name = /filename="?([^"]+)"?/.exec(res.headers.get('content-disposition') || '')?.[1] || 'aa-shipping-backup.db';
      const url = URL.createObjectURL(await res.blob());
      Object.assign(document.createElement('a'), { href: url, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      load();
    } catch (err) {
      alert(err.message);
    } finally {
      setBackingUp(false);
    }
  }

  const count = (type) => data.last24h.find((r) => r.type === type)?.n || 0;
  const attackHint = count('login_blocked') > 0 || count('login_failed') >= 20 || count('forbidden') >= 10;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">الأمان والسجلات</h1>
          <p className="mt-0.5 text-sm text-slate-400">محاولات الدخول الخاطئة، أخطاء الخادم، وكل عمليات المديرين</p>
        </div>
        <div className="flex flex-wrap gap-2">
        <button onClick={downloadBackup} disabled={backingUp} className="lux-btn-teal inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm cursor-pointer">
          <DatabaseBackup className="h-4 w-4" />
          {backingUp ? 'جاري التجهيز...' : 'تنزيل نسخة احتياطية'}
        </button>
        <button onClick={load} className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/5 px-4 py-2.5 text-sm font-bold text-slate-200 hover:bg-white/10 cursor-pointer">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          تحديث
        </button>
        </div>
      </div>

      <div className="inline-flex rounded-2xl border border-white/8 bg-[#121724]/90 p-1">
        {[['security', 'الأمان والأخطاء'], ['audit', 'سجل عمليات المديرين']].map(([id, label]) => (
          <button
            key={id}
            onClick={() => setView(id)}
            className={`rounded-xl px-4 py-2 text-xs font-bold cursor-pointer ${
              view === id ? 'bg-gradient-to-l from-amber-400 to-amber-500 text-slate-950' : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === 'audit' ? (
        <AuditLog />
      ) : (
        <>
      <NotificationsPrompt text="فعّل الإشعارات على موبايلك عشان توصلك تنبيهات الأمان فوراً: حظر IP، دخول مدير من جهاز جديد، تنزيل نسخة احتياطية، أو خطأ في السيرفر" />

      <div className={`lux-card flex items-center gap-3 rounded-2xl p-4 ${attackHint ? 'border-rose-500/40' : 'border-teal-400/30'}`}>
        <ShieldAlert className={`h-6 w-6 ${attackHint ? 'text-rose-400' : 'text-teal-300'}`} />
        <div className="text-sm font-bold text-white">
          {attackHint
            ? 'تنبيه: نشاط مريب خلال آخر 24 ساعة. راجع العناوين (IP) الأكثر محاولة بالأسفل.'
            : 'لا يوجد نشاط مريب واضح خلال آخر 24 ساعة.'}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Object.entries(TYPES).map(([type, t]) => (
          <div key={type} className="lux-card rounded-2xl p-4">
            <div className="text-xs text-slate-400">{t.label}</div>
            <div className="mt-1 text-2xl font-black text-white tabular-nums">{count(type)}</div>
            <div className="text-[11px] text-slate-500">آخر 24 ساعة</div>
          </div>
        ))}
      </div>

      {data.topIps.length > 0 && (
        <div className="lux-card rounded-2xl p-4">
          <div className="mb-2 text-sm font-extrabold text-white">العناوين (IP) الأكثر محاولة - آخر 24 ساعة</div>
          <div className="flex flex-wrap gap-2">
            {data.topIps.map((r) => (
              <span key={r.ip} className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 font-mono text-xs text-slate-200" dir="ltr">
                {r.ip} — {r.n}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="lux-card overflow-x-auto rounded-2xl">
        <table className="w-full text-right text-xs">
          <thead className="border-b border-white/10 text-slate-400">
            <tr>
              <th className="px-4 py-3">الوقت</th>
              <th className="px-4 py-3">النوع</th>
              <th className="px-4 py-3">البريد</th>
              <th className="px-4 py-3">IP</th>
              <th className="px-4 py-3">الطلب</th>
            </tr>
          </thead>
          <tbody>
            {data.events.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  {loading ? 'جاري التحميل...' : 'لا توجد أحداث مسجلة'}
                </td>
              </tr>
            )}
            {data.events.map((e) => {
              const t = TYPES[e.type] || { label: e.type, cls: 'border-white/10 text-slate-300' };
              return (
                <React.Fragment key={e.id}>
                  <tr onClick={() => setOpenId(openId === e.id ? null : e.id)} className={`border-b border-white/5 text-slate-300 ${e.detail ? 'cursor-pointer hover:bg-white/5' : ''}`}>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono" dir="ltr">{e.created_at}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full border px-2 py-0.5 font-bold ${t.cls}`}>{t.label}</span>
                    </td>
                    <td className="px-4 py-2.5 font-mono" dir="ltr">{e.email || '—'}</td>
                    <td className="px-4 py-2.5 font-mono" dir="ltr">{e.ip || '—'}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-400" dir="ltr">{e.path}</td>
                  </tr>
                  {openId === e.id && e.detail && (
                    <tr className="border-b border-white/5">
                      <td colSpan={5} className="px-4 py-3">
                        <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-xl bg-black/40 p-3 text-[11px] text-slate-400" dir="ltr">{e.detail}</pre>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
        </>
      )}
    </div>
  );
}
