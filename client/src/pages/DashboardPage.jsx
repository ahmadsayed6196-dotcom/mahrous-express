import React, { useEffect, useState } from 'react';
import {
  Package,
  CheckCircle2,
  Truck,
  Wallet,
  TrendingUp,
  Plus,
  Printer,
  Eye,
  Store,
  MapPin,
  ArrowUpLeft,
} from 'lucide-react';
import { apiRequest, formatCurrency, formatShortDate, STATUS_META, displayStatus } from '../lib/api';
import StatusBadge from '../components/StatusBadge';

function StatCard({ title, value, subtitle, icon: Icon, tone = 'gold' }) {
  const tones = {
    gold: 'from-amber-400/20 to-amber-500/5 text-amber-300 border-amber-400/25',
    teal: 'from-teal-400/20 to-teal-500/5 text-teal-300 border-teal-400/25',
    sky: 'from-sky-400/20 to-sky-500/5 text-sky-300 border-sky-400/25',
    violet: 'from-violet-400/20 to-violet-500/5 text-violet-300 border-violet-400/25',
  };
  return (
    <div className="lux-card rounded-2xl p-5 relative overflow-hidden group hover:border-white/15 transition">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-slate-400">{title}</div>
          <div className="mt-2.5 text-2xl sm:text-3xl font-black text-white tabular-nums tracking-tight">
            {value}
          </div>
          {subtitle && <div className="mt-1.5 text-xs text-slate-400">{subtitle}</div>}
        </div>
        <div
          className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border bg-gradient-to-br ${tones[tone]}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage({ user, onOpenCreate, onSelectShipment, onPrintWaybill, onNavigate, refreshKey }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    apiRequest('/api/dashboard')
      .then((res) => alive && setData(res))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [refreshKey]);

  if (loading || !data) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl bg-white/5 border border-white/5" />
        ))}
      </div>
    );
  }

  const t = data.totals || {};
  const total = Number(t.total_shipments) || 0;
  const delivered = Number(t.delivered_count) || 0;
  const successRate = total > 0 ? Math.round((delivered / total) * 100) : 0;
  const maxDay = Math.max(1, ...(data.dailyTrend || []).map((d) => Number(d.total) || 0));

  return (
    <div className="space-y-6">
      {/* Luxury Command Hero Banner */}
      <div className="lux-card rounded-3xl p-6 relative overflow-hidden">
        <div className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="pointer-events-none absolute -right-16 -bottom-16 h-56 w-56 rounded-full bg-teal-400/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/25 bg-teal-400/10 px-3 py-0.5 text-[11px] font-bold text-teal-300 mb-2">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-400 animate-pulse" />
              مركز عمليات A&A للشحن المباشر
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              مرحباً، {user.role === 'merchant' ? user.store_name || user.name : user.name}
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              {user.role === 'admin' && 'متابعة لحظية للشحنات، المناديب، وتحصيلات الدفع عند الاستلام عبر جميع المحافظات'}
              {user.role === 'merchant' && 'إصدار البوالص، متابعة نسب التسليم، وكشف حساب متجرك المالي'}
              {user.role === 'courier' && 'نظرة سريعة على خط السير والعهدة النقدية الحالية'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(user.role === 'admin' || user.role === 'merchant') && (
              <button
                onClick={onOpenCreate}
                className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm transition cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                إصدار شحنة جديدة
              </button>
            )}
            <button
              onClick={() => onNavigate('shipments')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10 transition cursor-pointer"
            >
              إدارة الشحنات
              <ArrowUpLeft className="h-4 w-4 text-teal-400" />
            </button>
          </div>
        </div>
      </div>

      {/* Role KPI Cards */}
      {user.role === 'admin' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            title="إجمالي الشحنات"
            value={total}
            subtitle={`${t.pending_count || 0} جديدة • ${t.out_for_delivery_count || 0} مع المناديب`}
            icon={Package}
            tone="sky"
          />
          <StatCard
            title="تم التسليم بنجاح"
            value={delivered}
            subtitle={`نسبة النجاح ${successRate}% • ${t.returned_count || 0} مرتجع`}
            icon={CheckCircle2}
            tone="teal"
          />
          <StatCard
            title="تحصيلات COD المسلمة"
            value={formatCurrency(t.delivered_cod)}
            subtitle={`عهدة غير موردة: ${formatCurrency(t.courier_unsettled_cod)}`}
            icon={Wallet}
            tone="gold"
          />
          <StatCard
            title="إيرادات الشحن"
            value={formatCurrency((t.shipping_revenue || 0) + (t.return_revenue || 0))}
            subtitle={`صافي الربح: ${formatCurrency(
              (t.shipping_revenue || 0) + (t.return_revenue || 0) - (t.total_commissions || 0)
            )}`}
            icon={TrendingUp}
            tone="violet"
          />
        </div>
      )}

      {user.role === 'merchant' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard title="إجمالي شحنات المتجر" value={total} subtitle={`${t.out_for_delivery_count || 0} قيد التوصيل`} icon={Package} tone="sky" />
          <StatCard title="شحنات تم تسليمها" value={delivered} subtitle={`نسبة التسليم ${successRate}%`} icon={CheckCircle2} tone="teal" />
          <StatCard title="رصيد بانتظار التحويل" value={formatCurrency(t.merchant_pending_balance)} subtitle="جاهز للتسوية القادمة" icon={Wallet} tone="gold" />
          <StatCard title="إجمالي ما تم تحويله" value={formatCurrency(t.merchant_paid_balance)} subtitle={`${t.returned_count || 0} مرتجعات`} icon={TrendingUp} tone="violet" />
        </div>
      )}

      {user.role === 'courier' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard title="شحنات قيد التوصيل" value={(t.out_for_delivery_count || 0) + (t.processing_count || 0)} subtitle="في خط سيرك الحالي" icon={Truck} tone="sky" />
          <StatCard title="تم تسليمها" value={delivered} subtitle={`نسبة الإنجاز ${successRate}%`} icon={CheckCircle2} tone="teal" />
          <StatCard title="العهدة الحالية (COD)" value={formatCurrency(t.courier_unsettled_cod)} subtitle="مطلوب توريدها للخزينة" icon={Wallet} tone="gold" />
          <StatCard title="إجمالي عمولاتك" value={formatCurrency(t.total_commissions)} subtitle={`${t.postponed_count || 0} مؤجلة • ${t.returned_count || 0} مرتجع`} icon={TrendingUp} tone="violet" />
        </div>
      )}

      {/* Charts & Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Daily Shipments Bar Chart */}
        <div className="lg:col-span-2 lux-card rounded-2xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
            <div>
              <h3 className="text-base font-extrabold text-white">حركة الشحنات خلال الأيام الأخيرة</h3>
              <p className="text-xs text-slate-400">مقارنة حجم الشحنات اليومي مقابل الشحنات المسلمة</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 text-amber-300">
                <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" />
                الإجمالي
              </span>
              <span className="inline-flex items-center gap-1.5 text-teal-300">
                <span className="h-2.5 w-2.5 rounded-xs bg-teal-400" />
                تم التسليم
              </span>
            </div>
          </div>

          <div className="flex items-end justify-between gap-2 h-52 pt-4 border-b border-white/5 pb-3">
            {(data.dailyTrend || []).map((d) => {
              const totalPct = Math.max(10, Math.round((Number(d.total) / maxDay) * 100));
              const delPct = Number(d.delivered) > 0 ? Math.max(10, Math.round((Number(d.delivered) / maxDay) * 100)) : 0;
              return (
                <div key={d.day} className="flex min-w-0 flex-1 flex-col items-center gap-2 h-full justify-end">
                  <div className="flex items-end gap-1.5 h-36 w-full justify-center">
                    <div className="flex flex-col items-center h-full justify-end">
                      <span className="mb-1 text-[11px] font-bold text-amber-300 tabular-nums">{d.total}</span>
                      <div
                        className="w-3.5 sm:w-7 rounded-t-lg bg-gradient-to-t from-amber-500/80 to-amber-300 shadow-lg shadow-amber-500/15 transition-all"
                        style={{ height: `${totalPct}%` }}
                      />
                    </div>
                    {delPct > 0 && (
                      <div className="flex flex-col items-center h-full justify-end">
                        <span className="mb-1 text-[11px] font-bold text-teal-300 tabular-nums">{d.delivered}</span>
                        <div
                          className="w-3.5 sm:w-7 rounded-t-lg bg-gradient-to-t from-teal-600/80 to-teal-300 shadow-lg shadow-teal-500/15 transition-all"
                          style={{ height: `${delPct}%` }}
                        />
                      </div>
                    )}
                  </div>
                  <div className="text-center text-[11px] font-semibold leading-tight text-slate-400 sm:whitespace-nowrap">
                    {formatShortDate(d.day)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Status Distribution & Quick Links */}
        <div className="lux-card rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div>
            <h3 className="text-base font-extrabold text-white mb-4">توزيع حالات الشحنات</h3>
            <div className="space-y-3.5">
              {(data.byStatus || []).map((row) => {
                const meta = STATUS_META[row.status] || STATUS_META.pending;
                const pct = total > 0 ? Math.round((row.count / total) * 100) : 0;
                return (
                  <div key={row.status}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-bold text-slate-300">{meta.label}</span>
                      <span className="font-extrabold text-white tabular-nums">
                        {row.count} <span className="font-normal text-slate-500">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/8 overflow-hidden">
                      <div className={`h-full rounded-full ${meta.bar}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {user.role === 'admin' && data.counts && (
            <div className="grid grid-cols-3 gap-2.5 border-t border-white/10 pt-4 text-center">
              <button
                onClick={() => onNavigate('merchants')}
                className="rounded-xl border border-white/8 bg-white/[0.03] p-3 hover:border-teal-400/40 hover:bg-white/[0.06] transition cursor-pointer"
              >
                <Store className="mx-auto h-4 w-4 text-teal-400" />
                <div className="mt-1 text-base font-black text-white">{data.counts.merchants}</div>
                <div className="text-[10px] text-slate-400">التجار</div>
              </button>
              <button
                onClick={() => onNavigate('couriers')}
                className="rounded-xl border border-white/8 bg-white/[0.03] p-3 hover:border-sky-400/40 hover:bg-white/[0.06] transition cursor-pointer"
              >
                <Truck className="mx-auto h-4 w-4 text-sky-400" />
                <div className="mt-1 text-base font-black text-white">{data.counts.couriers}</div>
                <div className="text-[10px] text-slate-400">المناديب</div>
              </button>
              <button
                onClick={() => onNavigate('zones')}
                className="rounded-xl border border-white/8 bg-white/[0.03] p-3 hover:border-amber-400/40 hover:bg-white/[0.06] transition cursor-pointer"
              >
                <MapPin className="mx-auto h-4 w-4 text-amber-400" />
                <div className="mt-1 text-base font-black text-white">{data.counts.zones}</div>
                <div className="text-[10px] text-slate-400">المحافظات</div>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Recent Shipments Table */}
      <div className="lux-card rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
          <div>
            <h3 className="text-base font-extrabold text-white">أحدث الشحنات</h3>
            <p className="text-xs text-slate-400">آخر البوالص المسجلة وتحديثاتها الفورية</p>
          </div>
          <button
            onClick={() => onNavigate('shipments')}
            className="text-xs font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
          >
            عرض الكل ←
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="cards-sm w-full text-right text-sm">
            <thead className="bg-white/[0.03] text-xs font-bold text-slate-400 border-b border-white/8 max-md:hidden">
              <tr>
                <th className="px-6 py-3.5">رقم التتبع</th>
                <th className="px-4 py-3.5">المستلم والمنطقة</th>
                {user.role !== 'merchant' && <th className="px-4 py-3.5">التاجر</th>}
                <th className="px-4 py-3.5">المندوب</th>
                <th className="px-4 py-3.5">التحصيل (COD)</th>
                <th className="px-4 py-3.5">الحالة</th>
                <th className="px-4 py-3.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {(data.recentShipments || []).map((s) => (
                <tr key={s.id} className="hover:bg-white/[0.03] transition">
                  <td data-cell="tracking" className="px-6 py-3.5 font-mono text-xs font-extrabold text-amber-300">{s.tracking_number}</td>
                  <td data-cell="recipient" className="px-4 py-3.5">
                    <div className="font-bold text-white">{s.recipient_name}</div>
                    <div className="text-xs text-slate-400">
                      {s.zone_name} — {s.recipient_city}
                    </div>
                  </td>
                  {user.role !== 'merchant' && (
                    <td data-cell="merchant" className="px-4 py-3.5 text-xs font-semibold text-slate-300">{s.merchant_store}</td>
                  )}
                  <td data-cell="courier" className="px-4 py-3.5 text-xs text-slate-400">
                    {s.courier_name || <span className="text-slate-600">غير مسند</span>}
                  </td>
                  <td data-cell="amount" className="px-4 py-3.5 font-extrabold tabular-nums text-white">
                    {s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : <span className="text-xs text-teal-400">مدفوع مسبقاً</span>}
                  </td>
                  <td data-cell="status" className="px-4 py-3.5">
                    <StatusBadge status={displayStatus(s)} />
                  </td>
                  <td data-cell="actions" className="px-4 py-3.5">
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        onClick={() => onSelectShipment(s.id)}
                        title="التفاصيل"
                        aria-label={`تفاصيل ${s.tracking_number}`}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:border-teal-400/40 hover:text-teal-300 cursor-pointer"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => onPrintWaybill(s.id)}
                        title="طباعة البوليصة"
                        aria-label={`طباعة بوليصة ${s.tracking_number}`}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:border-amber-400/40 hover:text-amber-300 cursor-pointer"
                      >
                        <Printer className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
