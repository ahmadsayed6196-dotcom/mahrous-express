import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { apiRequest } from '../lib/api';

const DANGER = new Set(['حذف شحنة', 'تحويل مستحقات تاجر', 'استلام عهدة نقدية من مندوب', 'إضافة مدير', 'تعديل حساب مدير']);

function prettyDetails(json) {
  try {
    return Object.entries(JSON.parse(json))
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`)
      .join('\n');
  } catch {
    return json;
  }
}

export default function AuditLog() {
  const [entries, setEntries] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [userId, setUserId] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (userId) params.set('user_id', userId);
      if (q.trim()) params.set('q', q.trim());
      setEntries((await apiRequest(`/api/admin/audit?${params}`)).entries || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    apiRequest('/api/admins').then((r) => setAdmins(r.admins || [])).catch(() => {});
  }, []);
  useEffect(() => {
    load();
  }, [userId]);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-400">
        كل عملية يقوم بها أي مدير تُسجَّل هنا تلقائياً ولا يمكن حذفها أو تعديلها من الموقع. اضغط على أي سطر لرؤية التفاصيل.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          load();
        }}
        className="flex flex-wrap gap-2"
      >
        <select value={userId} onChange={(e) => setUserId(e.target.value)} className="lux-input rounded-xl px-3 py-2 text-sm">
          <option value="">كل المديرين</option>
          {admins.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.email})
            </option>
          ))}
        </select>
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="ابحث برقم شحنة، اسم تاجر، نوع العملية..."
            className="lux-input w-full rounded-xl py-2 pl-3 pr-9 text-sm"
          />
        </div>
        <button type="submit" className="lux-btn-gold rounded-xl px-4 py-2 text-sm cursor-pointer">
          بحث
        </button>
      </form>

      <div className="lux-card overflow-x-auto rounded-2xl">
        <table className="w-full text-right text-xs">
          <thead className="border-b border-white/10 text-slate-400">
            <tr>
              <th className="px-4 py-3">الوقت</th>
              <th className="px-4 py-3">المدير</th>
              <th className="px-4 py-3">العملية</th>
              <th className="px-4 py-3">على</th>
              <th className="px-4 py-3">IP</th>
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-500">
                  {loading ? 'جاري التحميل...' : 'لا توجد عمليات مسجلة'}
                </td>
              </tr>
            )}
            {entries.map((e) => (
              <React.Fragment key={e.id}>
                <tr
                  onClick={() => setOpenId(openId === e.id ? null : e.id)}
                  className={`border-b border-white/5 text-slate-300 ${e.details ? 'cursor-pointer hover:bg-white/5' : ''}`}
                >
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono" dir="ltr">{e.created_at}</td>
                  <td className="px-4 py-2.5">
                    <div className="font-bold text-white">{e.user_name}</div>
                    <div className="font-mono text-[11px] text-slate-500" dir="ltr">{e.user_email}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`rounded-full border px-2 py-0.5 font-bold ${
                        DANGER.has(e.action)
                          ? 'border-amber-400/30 bg-amber-400/15 text-amber-300'
                          : 'border-white/10 bg-white/5 text-slate-200'
                      }`}
                    >
                      {e.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-200">{e.target || '—'}</td>
                  <td className="px-4 py-2.5 font-mono" dir="ltr">{e.ip}</td>
                </tr>
                {openId === e.id && e.details && (
                  <tr className="border-b border-white/5">
                    <td colSpan={5} className="px-4 py-3">
                      <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-xl bg-black/40 p-3 text-[11px] text-slate-400" dir="ltr">
                        {prettyDetails(e.details)}
                      </pre>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
