import React, { useEffect, useState } from 'react';
import {
  Phone,
  MapPin,
  CheckCircle2,
  Clock,
  RotateCcw,
  Truck,
  Wallet,
  PackageCheck,
  AlertCircle,
} from 'lucide-react';
import { apiRequest, formatCurrency, displayStatus } from '../lib/api';
import StatusBadge from '../components/StatusBadge';

export default function CourierPortalPage({ onSelectShipment, refreshKey, onDataChanged }) {
  const [shipments, setShipments] = useState([]);
  const [finance, setFinance] = useState(null);
  const [filter, setFilter] = useState('active');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [reasonModal, setReasonModal] = useState(null);
  const [reasonText, setReasonText] = useState('');

  async function loadData() {
    setLoading(true);
    try {
      const [sRes, fRes] = await Promise.all([
        apiRequest('/api/shipments'),
        apiRequest('/api/finance/summary'),
      ]);
      setShipments(sRes.shipments || []);
      setFinance(fRes.stats || {});
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [refreshKey]);

  async function updateStatus(shipment, status, customNote = '') {
    setBusyId(shipment.id);
    try {
      await apiRequest(`/api/shipments/${shipment.id}/status`, {
        method: 'PATCH',
        body: { status, location: shipment.recipient_city, note: customNote },
      });
      await loadData();
      onDataChanged?.();
    } finally {
      setBusyId(null);
    }
  }

  const activeStatuses = ['pending', 'picked_up', 'in_hub', 'out_for_delivery', 'postponed'];
  const visible = shipments.filter((s) =>
    filter === 'active'
      ? activeStatuses.includes(s.status)
      : filter === 'delivered'
      ? s.status === 'delivered'
      : s.status === 'returned'
  );

  return (
    <div className="space-y-6">
      <div className="lux-card rounded-3xl border-amber-400/20 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold text-amber-300">بوابة المندوب — A&A للشحن</div>
            <h1 className="mt-1 text-2xl font-black text-white">خط السير وتحصيل الطلبات</h1>
            <p className="mt-1 text-xs text-slate-400">حدّث حالة كل شحنة فور التسليم لتسجيل التحصيل لحظياً</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="rounded-2xl border border-amber-400/25 bg-amber-400/10 px-4 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-amber-300 font-bold">
                <Wallet className="h-3.5 w-3.5" />
                العهدة الحالية (COD)
              </div>
              <div className="mt-1 text-xl font-black text-white tabular-nums">
                {formatCurrency(finance?.cash_in_hand || 0)}
              </div>
            </div>
            <div className="rounded-2xl border border-teal-400/25 bg-teal-400/10 px-4 py-3">
              <div className="text-[11px] text-teal-300 font-bold">عمولتك قيد الصرف</div>
              <div className="mt-1 text-xl font-black text-white tabular-nums">
                {formatCurrency(finance?.pending_commission || 0)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {[
          { key: 'active', label: `قيد التنفيذ (${shipments.filter((s) => activeStatuses.includes(s.status)).length})` },
          { key: 'delivered', label: `تم تسليمها (${shipments.filter((s) => s.status === 'delivered').length})` },
          { key: 'returned', label: `مرتجعة (${shipments.filter((s) => s.status === 'returned').length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setFilter(tab.key)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
              filter === tab.key
                ? 'bg-gradient-to-l from-amber-400 to-amber-500 text-slate-950'
                : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">جاري تحميل خط السير...</div>
      ) : visible.length === 0 ? (
        <div className="lux-card rounded-2xl py-14 text-center text-sm text-slate-500">لا توجد شحنات في هذه القائمة حالياً</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map((s) => {
            const isBusy = busyId === s.id;
            return (
              <div key={s.id} className="lux-card flex flex-col justify-between rounded-2xl p-5 space-y-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <button onClick={() => onSelectShipment(s.id)} className="font-mono text-xs font-extrabold text-amber-300 hover:underline cursor-pointer">
                        {s.tracking_number}
                      </button>
                      <h3 className="mt-0.5 text-base font-extrabold text-white">{s.recipient_name}</h3>
                    </div>
                    <StatusBadge status={displayStatus(s)} />
                  </div>

                  <div className="flex items-start gap-2 rounded-xl border border-white/8 bg-white/[0.03] p-3 text-xs text-slate-300">
                    <MapPin className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                    <div>
                      <div className="font-bold text-white">{s.zone_name} — {s.recipient_city}</div>
                      <div className="mt-0.5 text-slate-400">{s.recipient_address}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">المحتوى: <strong className="text-slate-200">{s.item_description}</strong></span>
                    <span className="rounded-lg border border-amber-400/30 bg-amber-400/15 px-2.5 py-1 font-extrabold text-amber-300 tabular-nums">
                      {s.payment_type === 'cod' ? `تحصيل: ${formatCurrency(s.cod_amount)}` : 'مدفوع مسبقاً'}
                    </span>
                  </div>

                  {s.notes && (
                    <div className="flex items-center gap-1.5 text-xs text-amber-200 bg-amber-400/10 rounded-lg px-3 py-1.5">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {s.notes}
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-white/8 pt-3">
                  <div className="flex items-center gap-2">
                    <a href={`tel:${s.recipient_phone}`} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-teal-400/30 bg-teal-400/10 py-2 text-xs font-bold text-teal-300">
                      <Phone className="h-3.5 w-3.5" />
                      {s.recipient_phone}
                    </a>
                    {s.status === 'picked_up' && (
                      <button disabled={isBusy} onClick={() => updateStatus(s, 'out_for_delivery', 'خرج المندوب للتوصيل')} className="lux-btn-gold inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs cursor-pointer">
                        <Truck className="h-3.5 w-3.5" />
                        بدء التوصيل
                      </button>
                    )}
                    {s.status === 'pending' && (
                      <button disabled={isBusy} onClick={() => updateStatus(s, 'picked_up', 'تم استلام الشحنة')} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2 text-xs font-extrabold text-slate-950 cursor-pointer">
                        <PackageCheck className="h-3.5 w-3.5" />
                        استلام
                      </button>
                    )}
                  </div>

                  {activeStatuses.includes(s.status) && (
                    <div className="grid grid-cols-3 gap-2">
                      <button disabled={isBusy} onClick={() => updateStatus(s, 'delivered')} className="lux-btn-teal inline-flex items-center justify-center gap-1 rounded-xl py-2.5 text-xs cursor-pointer">
                        <CheckCircle2 className="h-4 w-4" />
                        تم التسليم
                      </button>
                      <button
                        disabled={isBusy}
                        onClick={() => {
                          setReasonModal({ shipment: s, status: 'postponed' });
                          setReasonText('العميل طلب التأجيل للغد');
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-orange-400/30 bg-orange-400/15 py-2.5 text-xs font-bold text-orange-300 cursor-pointer"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        تأجيل
                      </button>
                      <button
                        disabled={isBusy}
                        onClick={() => {
                          setReasonModal({ shipment: s, status: 'returned' });
                          setReasonText('العميل لا يرد / رفض الاستلام');
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/15 py-2.5 text-xs font-bold text-rose-300 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        مرتجع
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {reasonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="lux-card w-full max-w-md rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-extrabold text-white">
              {reasonModal.status === 'postponed' ? 'تأجيل تسليم الشحنة' : 'تسجيل الشحنة كمرتجع'}
            </h3>
            <textarea rows={3} value={reasonText} onChange={(e) => setReasonText(e.target.value)} className="lux-input w-full rounded-xl p-3 text-sm" />
            <div className="flex justify-end gap-2">
              <button onClick={() => setReasonModal(null)} className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-slate-300 cursor-pointer">إلغاء</button>
              <button
                onClick={async () => {
                  const target = reasonModal;
                  setReasonModal(null);
                  await updateStatus(target.shipment, target.status, reasonText);
                }}
                className="lux-btn-gold rounded-xl px-5 py-2 text-xs cursor-pointer"
              >
                تأكيد
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
