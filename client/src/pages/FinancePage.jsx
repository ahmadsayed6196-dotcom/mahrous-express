import React, { useEffect, useState } from 'react';
import {
  Wallet,
  Banknote,
  TrendingUp,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Printer,
  X,
  Receipt,
} from 'lucide-react';
import { apiRequest, formatCurrency, formatDateTime } from '../lib/api';

function ReceiptModal({ settlement, onClose }) {
  if (!settlement) return null;
  const isCourier = settlement.type === 'courier_handover';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="lux-card w-full max-w-lg rounded-2xl overflow-hidden">
        <div className="no-print flex items-center justify-between border-b border-white/10 px-6 py-4">
          <h3 className="text-base font-extrabold text-white">إيصال تسوية مالية</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="lux-btn-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              طباعة الإيصال
            </button>
            <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
        {/* Printable area remains crisp white for thermal/A4 printers */}
        <div id="printable-area" className="bg-white p-6 text-slate-900">
          <div className="rounded-xl border-2 border-slate-900 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-lg font-extrabold text-slate-900">محروس إكسبرس للشحن</div>
                <div className="text-xs text-slate-500">
                  {isCourier ? 'إيصال استلام وتوريد عهدة مندوب' : 'سند تسوية وتحويل مستحقات تاجر'}
                </div>
              </div>
              <div className="text-left">
                <div className="font-mono text-sm font-black text-slate-900">{settlement.reference_no}</div>
                <div className="text-[11px] text-slate-500">{formatDateTime(settlement.created_at)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500">{isCourier ? 'اسم المندوب:' : 'اسم المتجر / التاجر:'}</span>
                <div className="mt-0.5 text-sm font-bold text-slate-900">{settlement.entity_name}</div>
              </div>
              <div>
                <span className="text-slate-500">طريقة السداد / التحويل:</span>
                <div className="mt-0.5 text-sm font-bold text-slate-900">{settlement.payment_method}</div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">عدد الشحنات المشمولة</span>
                <strong className="tabular-nums">{settlement.shipments_count} شحنة</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">إجمالي تحصيلات COD</span>
                <strong className="tabular-nums">{formatCurrency(settlement.total_cod)}</strong>
              </div>
              {isCourier ? (
                <div className="flex justify-between text-rose-700">
                  <span>خصم عمولة المندوب</span>
                  <strong className="tabular-nums">- {formatCurrency(settlement.total_commissions)}</strong>
                </div>
              ) : (
                <>
                  <div className="flex justify-between text-rose-700">
                    <span>خصم مصاريف الشحن</span>
                    <strong className="tabular-nums">- {formatCurrency(settlement.total_shipping_fees)}</strong>
                  </div>
                  {Number(settlement.total_return_fees) > 0 && (
                    <div className="flex justify-between text-rose-700">
                      <span>خصم رسوم المرتجعات</span>
                      <strong className="tabular-nums">- {formatCurrency(settlement.total_return_fees)}</strong>
                    </div>
                  )}
                </>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold text-slate-900">
                <span>{isCourier ? 'صافي المبلغ المورد للخزينة' : 'صافي المبلغ المحول للتاجر'}</span>
                <span className="text-emerald-700 tabular-nums">{formatCurrency(settlement.net_amount)}</span>
              </div>
            </div>

            {settlement.notes && (
              <div className="text-xs text-slate-600">
                <strong>ملاحظات:</strong> {settlement.notes}
              </div>
            )}

            <div className="flex justify-between border-t border-slate-200 pt-3 text-[11px] text-slate-500">
              <span>اعتماد المحاسب: {settlement.created_by}</span>
              <span>التوقيع والختم: ______________</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function FinancePage({ user, refreshKey, onDataChanged }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('couriers');
  const [busyKey, setBusyKey] = useState('');
  const [receipt, setReceipt] = useState(null);
  const [flash, setFlash] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/finance/summary');
      setData(res);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [refreshKey]);

  async function handleCourierHandover(c) {
    setBusyKey(`c-${c.id}`);
    setFlash('');
    try {
      const res = await apiRequest('/api/finance/courier-handover', {
        method: 'POST',
        body: {
          courier_id: c.id,
          payment_method: 'كاش',
          notes: `توريد عهدة ${c.shipments_count} شحنات مسلمة`,
        },
      });
      setReceipt(res.settlement);
      setFlash(`تم اعتماد توريد عهدة المندوب ${c.name} بمبلغ ${formatCurrency(res.settlement.net_amount)}`);
      await load();
      onDataChanged?.();
    } finally {
      setBusyKey('');
    }
  }

  async function handleMerchantPayout(m) {
    setBusyKey(`m-${m.id}`);
    setFlash('');
    try {
      const res = await apiRequest('/api/finance/merchant-payout', {
        method: 'POST',
        body: {
          merchant_id: m.id,
          payment_method: m.payout_method || 'انستاباي',
          notes: `تحويل عبر ${m.payout_method} (${m.payout_account || 'حساب التاجر'})`,
        },
      });
      setReceipt(res.settlement);
      setFlash(`تم إصدار تسوية متجر ${m.store_name} بصافي ${formatCurrency(res.settlement.net_amount)}`);
      await load();
      onDataChanged?.();
    } finally {
      setBusyKey('');
    }
  }

  if (loading || !data) {
    return <div className="py-12 text-center text-sm text-slate-500">جاري تحميل التقارير المالية...</div>;
  }

  if (user.role !== 'admin') {
    const s = data.stats || {};
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-black text-white">
            {user.role === 'merchant' ? 'محفظة التاجر والتسويات' : 'العهدة والعمولات المالية'}
          </h1>
          <p className="mt-0.5 text-sm text-slate-400">كشف حساب فوري للمستحقات والتحصيلات وسجل الإيصالات</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {user.role === 'merchant' ? (
            <>
              <div className="lux-card rounded-2xl border-amber-400/25 p-5">
                <div className="text-xs font-bold text-amber-300">مستحقات بانتظار التحويل</div>
                <div className="mt-2 text-2xl font-black text-white tabular-nums">{formatCurrency(s.pending_payout)}</div>
              </div>
              <div className="lux-card rounded-2xl border-teal-400/25 p-5">
                <div className="text-xs font-bold text-teal-300">إجمالي ما تم تحويله</div>
                <div className="mt-2 text-2xl font-black text-white tabular-nums">{formatCurrency(s.settled_payout)}</div>
              </div>
              <div className="lux-card rounded-2xl p-5">
                <div className="text-xs font-bold text-slate-400">إجمالي مصاريف الشحن والمرتجعات</div>
                <div className="mt-2 text-2xl font-black text-white tabular-nums">
                  {formatCurrency((s.total_shipping_fees || 0) + (s.total_return_fees || 0))}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="lux-card rounded-2xl border-amber-400/25 p-5">
                <div className="text-xs font-bold text-amber-300">العهدة الحالية المطلوب توريدها</div>
                <div className="mt-2 text-2xl font-black text-white tabular-nums">{formatCurrency(s.cash_in_hand)}</div>
              </div>
              <div className="lux-card rounded-2xl border-sky-400/25 p-5">
                <div className="text-xs font-bold text-sky-300">عمولات قيد الصرف</div>
                <div className="mt-2 text-2xl font-black text-white tabular-nums">{formatCurrency(s.pending_commission)}</div>
              </div>
              <div className="lux-card rounded-2xl border-teal-400/25 p-5">
                <div className="text-xs font-bold text-teal-300">عمولات مصروفة سابقاً</div>
                <div className="mt-2 text-2xl font-black text-white tabular-nums">{formatCurrency(s.earned_commission)}</div>
              </div>
            </>
          )}
        </div>

        <div className="lux-card rounded-2xl overflow-hidden">
          <div className="border-b border-white/10 px-5 py-4 font-extrabold text-white">سجل التسويات السابقة</div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-white/[0.03] text-xs font-bold text-slate-400">
                <tr>
                  <th className="px-5 py-3">رقم المرجع</th>
                  <th className="px-4 py-3">التاريخ</th>
                  <th className="px-4 py-3">الشحنات</th>
                  <th className="px-4 py-3">الطريقة</th>
                  <th className="px-4 py-3">الصافي</th>
                  <th className="px-4 py-3 text-center">إيصال</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(data.settlements || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">لا توجد تسويات مسجلة بعد</td>
                  </tr>
                ) : (
                  data.settlements.map((st) => (
                    <tr key={st.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3 font-mono text-xs font-bold text-amber-300">{st.reference_no}</td>
                      <td className="px-4 py-3 text-xs text-slate-400">{formatDateTime(st.created_at)}</td>
                      <td className="px-4 py-3 font-bold text-white">{st.shipments_count}</td>
                      <td className="px-4 py-3 text-xs text-slate-300">{st.payment_method}</td>
                      <td className="px-4 py-3 font-extrabold text-teal-300 tabular-nums">{formatCurrency(st.net_amount)}</td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => setReceipt(st)}
                          className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:border-amber-400/40 hover:text-amber-300 cursor-pointer"
                        >
                          <Receipt className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        <ReceiptModal settlement={receipt} onClose={() => setReceipt(null)} />
      </div>
    );
  }

  const ov = data.overview || {};
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-white">المحاسبة وتحصيلات الدفع عند الاستلام (COD)</h1>
        <p className="mt-0.5 text-sm text-slate-400">
          استلام عهد المناديب، إصدار تسويات التجار، ومراقبة صافي إيرادات وأرباح محروس إكسبرس
        </p>
      </div>

      {flash && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-400/35 bg-teal-400/15 px-4 py-3 text-xs font-bold text-teal-200">
          <CheckCircle2 className="h-4 w-4" />
          {flash}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="lux-card rounded-2xl border-amber-400/25 p-5">
          <div className="flex items-center justify-between text-xs font-bold text-amber-300">
            <span>عهدة مناديب غير موردة</span>
            <ArrowDownLeft className="h-4 w-4" />
          </div>
          <div className="mt-2.5 text-2xl font-black text-white tabular-nums">
            {formatCurrency(ov.unremitted_courier_cash)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">{data.courierBalances?.length || 0} مناديب للتوريد</div>
        </div>

        <div className="lux-card rounded-2xl border-sky-400/25 p-5">
          <div className="flex items-center justify-between text-xs font-bold text-sky-300">
            <span>مستحقات تجار قيد التسوية</span>
            <ArrowUpRight className="h-4 w-4" />
          </div>
          <div className="mt-2.5 text-2xl font-black text-white tabular-nums">
            {formatCurrency(ov.pending_merchant_payouts)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">{data.merchantBalances?.length || 0} متاجر جاهزة للتسوية</div>
        </div>

        <div className="lux-card rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400">
            <span>إجمالي إيرادات الشحن</span>
            <Banknote className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-2.5 text-2xl font-black text-white tabular-nums">
            {formatCurrency((ov.gross_shipping_revenue || 0) + (ov.gross_return_revenue || 0))}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">عمولات المناديب: {formatCurrency(ov.total_courier_commissions)}</div>
        </div>

        <div className="lux-card rounded-2xl border-teal-400/30 p-5">
          <div className="flex items-center justify-between text-xs font-bold text-teal-300">
            <span>صافي ربح الشركة</span>
            <TrendingUp className="h-4 w-4" />
          </div>
          <div className="mt-2.5 text-2xl font-black text-teal-300 tabular-nums">
            {formatCurrency(ov.net_company_profit)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400">إجمالي COD: {formatCurrency(ov.total_cod_collected)}</div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: 'couriers', label: `توريد عهدة المناديب (${data.courierBalances?.length || 0})` },
          { key: 'merchants', label: `تسوية حسابات التجار (${data.merchantBalances?.length || 0})` },
          { key: 'ledger', label: `سجل التسويات والإيصالات (${data.settlements?.length || 0})` },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-xl px-4 py-2.5 text-xs font-bold transition cursor-pointer ${
              tab === t.key
                ? 'bg-gradient-to-l from-amber-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'couriers' && (
        <div className="lux-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-white/[0.03] text-xs font-bold text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-5 py-3.5">المندوب</th>
                  <th className="px-4 py-3.5">شحنات مسلمة (COD)</th>
                  <th className="px-4 py-3.5">إجمالي التحصيل</th>
                  <th className="px-4 py-3.5">عمولة المندوب</th>
                  <th className="px-4 py-3.5">صافي التوريد للخزينة</th>
                  <th className="px-4 py-3.5 text-center">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(data.courierBalances || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">جميع عهد المناديب تم توريدها للخزينة</td>
                  </tr>
                ) : (
                  data.courierBalances.map((c) => (
                    <tr key={c.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3.5">
                        <div className="font-bold text-white">{c.name}</div>
                        <div className="text-xs text-slate-400">{c.phone} • {c.vehicle_type}</div>
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-200">{c.shipments_count} شحنات</td>
                      <td className="px-4 py-3.5 font-bold text-white tabular-nums">{formatCurrency(c.total_cod)}</td>
                      <td className="px-4 py-3.5 text-rose-400 font-semibold tabular-nums">- {formatCurrency(c.total_commission)}</td>
                      <td className="px-4 py-3.5 text-base font-black text-teal-300 tabular-nums">{formatCurrency(c.net_handover)}</td>
                      <td className="px-4 py-3.5 text-center">
                        <button
                          disabled={busyKey === `c-${c.id}`}
                          onClick={() => handleCourierHandover(c)}
                          className="lux-btn-teal inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs disabled:opacity-50 cursor-pointer"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          {busyKey === `c-${c.id}` ? 'جاري الاعتماد...' : 'استلام العهدة وإصدار إيصال'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'merchants' && (
        <div className="lux-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-white/[0.03] text-xs font-bold text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-5 py-3.5">المتجر / التاجر</th>
                  <th className="px-4 py-3.5">الشحنات</th>
                  <th className="px-4 py-3.5">إجمالي COD</th>
                  <th className="px-4 py-3.5">رسوم الشحن والمرتجع</th>
                  <th className="px-4 py-3.5">صافي المستحق للتاجر</th>
                  <th className="px-4 py-3.5 text-center">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(data.merchantBalances || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500">لا توجد مستحقات معلقة للتجار حالياً</td>
                  </tr>
                ) : (
                  data.merchantBalances.map((m) => (
                    <tr key={m.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3.5">
                        <div className="font-bold text-white">{m.store_name}</div>
                        <div className="text-xs text-slate-400">{m.payout_method}: {m.payout_account || '—'}</div>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <span className="font-bold text-teal-400">{m.delivered_count} مسلمة</span>
                        {m.returned_count > 0 && <span className="mr-2 font-bold text-rose-400">• {m.returned_count} مرتجع</span>}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-white tabular-nums">{formatCurrency(m.total_cod)}</td>
                      <td className="px-4 py-3.5 text-rose-400 font-semibold tabular-nums">
                        - {formatCurrency(Number(m.total_shipping_fees) + Number(m.total_return_fees))}
                      </td>
                      <td className="px-4 py-3.5 text-base font-black text-amber-300 tabular-nums">{formatCurrency(m.net_payout)}</td>
                      <td className="px-4 py-3.5 text-center">
                        <button
                          disabled={busyKey === `m-${m.id}`}
                          onClick={() => handleMerchantPayout(m)}
                          className="lux-btn-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs disabled:opacity-50 cursor-pointer"
                        >
                          <Banknote className="h-3.5 w-3.5" />
                          {busyKey === `m-${m.id}` ? 'جاري التحويل...' : 'إصدار تسوية وتحويل'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="lux-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-white/[0.03] text-xs font-bold text-slate-400 border-b border-white/10">
                <tr>
                  <th className="px-5 py-3.5">المرجع</th>
                  <th className="px-4 py-3.5">النوع</th>
                  <th className="px-4 py-3.5">الجهة</th>
                  <th className="px-4 py-3.5">الشحنات</th>
                  <th className="px-4 py-3.5">طريقة السداد</th>
                  <th className="px-4 py-3.5">الصافي</th>
                  <th className="px-4 py-3.5">التاريخ</th>
                  <th className="px-4 py-3.5 text-center">إيصال</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(data.settlements || []).map((st) => (
                  <tr key={st.id} className="hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5 font-mono text-xs font-extrabold text-amber-300">{st.reference_no}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          st.type === 'courier_handover'
                            ? 'border-teal-400/30 bg-teal-400/15 text-teal-300'
                            : 'border-amber-400/30 bg-amber-400/15 text-amber-300'
                        }`}
                      >
                        {st.type === 'courier_handover' ? 'توريد مندوب' : 'تسوية تاجر'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-white">{st.entity_name}</td>
                    <td className="px-4 py-3.5 text-slate-300">{st.shipments_count}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-400">{st.payment_method}</td>
                    <td className="px-4 py-3.5 font-extrabold text-white tabular-nums">{formatCurrency(st.net_amount)}</td>
                    <td className="px-4 py-3.5 text-xs text-slate-400">{formatDateTime(st.created_at)}</td>
                    <td className="px-4 py-3.5 text-center">
                      <button
                        onClick={() => setReceipt(st)}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:border-amber-400/40 hover:text-amber-300 cursor-pointer"
                      >
                        <Receipt className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ReceiptModal settlement={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
}
