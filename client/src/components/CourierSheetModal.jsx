import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer } from 'lucide-react';
import { apiRequest, formatCurrency } from '../lib/api';
import BrandMark from './BrandMark';

// Shipments still out with the courier (not yet delivered, returned or cancelled)
const DONE = new Set(['delivered', 'returned', 'cancelled']);

const STATUS_SHORT = {
  pending: 'جديدة',
  picked_up: 'مستلمة من التاجر',
  in_hub: 'في المخزن',
  out_for_delivery: 'خرجت للتوصيل',
  postponed: 'مؤجلة',
};

export default function CourierSheetModal({ courier, companyName = 'A&A للشحن', onClose }) {
  const [shipments, setShipments] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest(`/api/shipments?courier_id=${courier.id}`)
      .then((res) => setShipments((res.shipments || []).filter((s) => !DONE.has(s.status))))
      .catch((err) => setError(err.message));
  }, [courier.id]);

  // Group by area so the courier's route reads in order
  const rows = useMemo(
    () =>
      [...(shipments || [])].sort(
        (a, b) => (a.zone_name || '').localeCompare(b.zone_name || '', 'ar') || (a.recipient_city || '').localeCompare(b.recipient_city || '', 'ar')
      ),
    [shipments]
  );
  const totalCod = rows.reduce((sum, s) => sum + (s.payment_type === 'cod' ? Number(s.cod_amount) : 0), 0);
  const printedAt = new Date().toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });

  const sheet = rows.length > 0 && (
    <div className="courier-sheet mx-auto bg-white p-6 text-slate-900" dir="rtl">
      <header className="mb-4 flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
        <div className="flex items-center gap-3">
          <BrandMark size={44} />
          <div>
            <div className="text-lg font-black">{companyName}</div>
            <div className="text-sm font-bold">شيت شحنات المندوب</div>
          </div>
        </div>
        <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 text-xs">
          <dt className="text-slate-500">المندوب</dt>
          <dd className="font-bold">{courier.name}</dd>
          <dt className="text-slate-500">الموبايل</dt>
          <dd className="font-mono" dir="ltr">{courier.phone}</dd>
          <dt className="text-slate-500">المنطقة</dt>
          <dd>{courier.zone_name || 'عام'}</dd>
          <dt className="text-slate-500">تاريخ الطباعة</dt>
          <dd>{printedAt}</dd>
        </dl>
      </header>

      <table className="w-full border-collapse text-[11px] leading-snug">
        <thead>
          <tr className="bg-slate-100">
            {['م', 'رقم البوليصة', 'المستلم', 'العنوان', 'المحتوى', 'التحصيل', 'النتيجة', 'ملاحظات المندوب'].map((h) => (
              <th key={h} className="border border-slate-400 px-1.5 py-1.5 text-right font-extrabold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((s, i) => (
            <tr key={s.id} className="break-inside-avoid align-top">
              <td className="border border-slate-400 px-1.5 py-1.5 text-center font-bold">{i + 1}</td>
              <td className="border border-slate-400 px-1.5 py-1.5">
                <div className="whitespace-nowrap font-mono font-bold" dir="ltr">{s.tracking_number}</div>
                <div className="max-w-[9rem] truncate text-[10px] text-slate-500">{s.merchant_store}</div>
                {s.status !== 'out_for_delivery' && <div className="text-[10px] font-bold">{STATUS_SHORT[s.status] || s.status}</div>}
              </td>
              <td className="border border-slate-400 px-1.5 py-1.5">
                <div className="font-bold">{s.recipient_name}</div>
                <div className="font-mono" dir="ltr">{s.recipient_phone}</div>
                {s.recipient_alt_phone && <div className="font-mono text-slate-500" dir="ltr">{s.recipient_alt_phone}</div>}
              </td>
              <td className="border border-slate-400 px-1.5 py-1.5">
                <div className="font-bold">{[...new Set([s.zone_name, s.recipient_city].filter(Boolean))].join(' — ')}</div>
                <div>{s.recipient_address}</div>
              </td>
              <td className="border border-slate-400 px-1.5 py-1.5">
                <div>{s.item_description}</div>
                <div className="text-[10px]">
                  {[s.pieces_count > 1 && `${s.pieces_count} قطع`, s.fragile ? 'قابل للكسر' : null, s.allow_open ? 'مسموح بالفتح' : 'ممنوع الفتح'].filter(Boolean).join(' • ')}
                </div>
                {s.notes && <div className="text-[10px] font-bold">{s.notes}</div>}
              </td>
              <td className="border border-slate-400 px-1.5 py-1.5 whitespace-nowrap font-black">
                {s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : 'مدفوع'}
              </td>
              <td className="border border-slate-400 px-1.5 py-1.5 whitespace-nowrap text-[10px]">
                <div className="grid grid-cols-2 gap-x-2">
                  {['تم', 'تأجيل', 'تهرب', 'رفض', 'دفع شحن'].map((o) => (
                    <div key={o}>☐ {o}</div>
                  ))}
                </div>
              </td>
              <td className="min-w-[90px] border border-slate-400 px-1.5 py-1.5" />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-slate-100 font-black">
            <td colSpan={5} className="border border-slate-400 px-1.5 py-2">
              عدد الشحنات: {rows.length} • منها تحصيل: {rows.filter((s) => s.payment_type === 'cod').length}
            </td>
            <td className="border border-slate-400 px-1.5 py-2 whitespace-nowrap">{formatCurrency(totalCod)}</td>
            <td colSpan={2} className="border border-slate-400 px-1.5 py-2">إجمالي المطلوب تحصيله لو اتسلمت كلها</td>
          </tr>
        </tfoot>
      </table>

      <footer className="mt-6 grid grid-cols-3 gap-6 text-xs break-inside-avoid">
        <div>
          <div className="font-bold">استلمت الشحنات دي (توقيع المندوب)</div>
          <div className="mt-8 border-b border-slate-900" />
        </div>
        <div>
          <div className="font-bold">المبلغ اللي اتسلّم آخر اليوم</div>
          <div className="mt-8 border-b border-slate-900" />
        </div>
        <div>
          <div className="font-bold">توقيع المسؤول</div>
          <div className="mt-8 border-b border-slate-900" />
        </div>
      </footer>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      {/* Printing a scrolling modal breaks pages, so the printer gets a copy placed directly in <body> */}
      {sheet && createPortal(<div className="print-sheet">{sheet}</div>, document.body)}
      <div className="lux-card flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl">
        <div className="no-print flex items-center justify-between border-b border-white/10 bg-[#11151e] px-6 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-white">شيت شحنات المندوب</h3>
            <p className="text-xs text-slate-400">
              {courier.name} — {shipments ? `${rows.length} شحنة معاه دلوقتي` : 'جاري التحميل...'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              disabled={!shipments || rows.length === 0}
              className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm cursor-pointer disabled:opacity-40"
            >
              <Printer className="h-4 w-4" />
              طباعة الشيت
            </button>
            <button onClick={onClose} aria-label="إغلاق" className="rounded-lg p-2 text-slate-400 hover:bg-white/10 cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="overflow-auto bg-slate-200 p-4">
          {error && <div className="no-print rounded-xl bg-rose-500/15 p-3 text-sm font-bold text-rose-700">{error}</div>}
          {shipments && rows.length === 0 && (
            <div className="no-print rounded-xl bg-white p-8 text-center text-sm text-slate-600">
              مفيش شحنات مع المندوب ده دلوقتي. أسند له شحنات من صفحة الشحنات وبعدين اطبع الشيت.
            </div>
          )}
          {rows.length > 0 && sheet}
        </div>
      </div>
    </div>
  );
}
