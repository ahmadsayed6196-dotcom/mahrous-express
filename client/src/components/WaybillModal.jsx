import React from 'react';
import { X, Printer, Zap, AlertTriangle, PackageOpen, ShieldCheck } from 'lucide-react';
import { BarcodeSvg, QrMatrixSvg } from './BarcodeSvg';

// The QR opens this shipment on the public tracking page of the site the waybill was printed from
const trackingUrl = (tn) => `${window.location.origin}/track?n=${encodeURIComponent(tn)}`;
import { formatCurrency, formatDateTime } from '../lib/api';

export function WaybillCard({ shipment, settings = {} }) {
  const companyName = settings.company_name || 'A&A للشحن';
  const companyTagline = settings.company_tagline || 'للشحن السريع وتوصيل الطلبات';
  const hotline = settings.company_hotline || '19850';
  const barcodeHeight = Number(settings.barcode_height) || 58;
  const barcodeWidth = Number(settings.barcode_bar_width) || 2;
  const showText = settings.barcode_show_text !== '0';
  const showQr = settings.barcode_show_qr !== '0';
  const footerNote =
    settings.waybill_footer_note || 'يرجى فحص الشحنة قبل التوقيع. شكراً لاختياركم A&A للشحن.';

  const sizeClass =
    settings.waybill_size === 'a6'
      ? 'max-w-[440px] mx-auto'
      : settings.waybill_size === 'a5'
      ? 'max-w-[580px] mx-auto'
      : 'w-full';

  return (
    <div className={`${sizeClass} waybill-page rounded-xl border-2 border-slate-900 bg-white text-slate-900 overflow-hidden`}>
      {/* Header */}
      <div className="flex items-center justify-between border-b-2 border-slate-900 bg-slate-900 px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-400 text-slate-900">
            <Zap className="h-5 w-5 fill-current" />
          </div>
          <div>
            <div className="text-base font-extrabold tracking-tight">{companyName}</div>
            <div className="text-[10px] text-slate-300">
              {companyTagline} {hotline ? `• الخط الساخن ${hotline}` : ''}
            </div>
          </div>
        </div>
        <div className="text-left">
          <div className="inline-block rounded-lg bg-white px-2.5 py-0.5 text-lg font-black tracking-widest text-slate-900">
            {shipment.zone_code || 'EGY'}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-300">{shipment.zone_name}</div>
        </div>
      </div>

      {/* Standard Code-128 Barcode + Optional QR */}
      <div
        className={`grid items-center gap-3 border-b-2 border-slate-900 p-3.5 ${
          showQr ? 'grid-cols-1 sm:grid-cols-4' : 'grid-cols-1'
        }`}
      >
        <div className={showQr ? 'sm:col-span-3 flex flex-col items-center' : 'flex flex-col items-center'}>
          <BarcodeSvg
            value={shipment.tracking_number}
            height={barcodeHeight}
            barWidth={barcodeWidth}
            showText={showText}
            className="w-full max-w-md max-h-24"
          />
        </div>
        {showQr && (
          <div className="flex justify-center sm:justify-end">
            <QrMatrixSvg value={trackingUrl(shipment.tracking_number)} size={88} />
          </div>
        )}
      </div>

      {/* Sender & Recipient */}
      <div className="grid grid-cols-1 sm:grid-cols-2 border-b-2 border-slate-900 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-900">
        <div className="p-3.5">
          <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">بيانات المرسل (التاجر)</div>
          <div className="text-sm font-bold text-slate-900">{shipment.merchant_store}</div>
          <div className="mt-1 text-xs text-slate-600">الهاتف: {shipment.merchant_phone || '—'}</div>
          <div className="mt-0.5 text-[11px] text-slate-600">
            تاريخ الإصدار: {formatDateTime(shipment.created_at)}
          </div>
        </div>
        <div className="p-3.5 bg-slate-50/70">
          <div className="text-[10px] font-bold uppercase text-slate-500 mb-1">بيانات المستلم (العميل)</div>
          <div className="text-sm font-bold text-slate-900">{shipment.recipient_name}</div>
          <div className="mt-0.5 text-sm font-bold text-slate-800 tabular-nums" dir="ltr">
            {shipment.recipient_phone}
            {shipment.recipient_alt_phone ? ` / ${shipment.recipient_alt_phone}` : ''}
          </div>
          <div className="mt-1 text-xs font-semibold text-slate-700">
            {shipment.zone_name} — {shipment.recipient_city}
          </div>
          <div className="mt-0.5 text-xs text-slate-600 leading-relaxed">{shipment.recipient_address}</div>
        </div>
      </div>

      {/* COD Highlight + Package Specs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border-b-2 border-slate-900 divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-slate-900">
        <div className="sm:col-span-2 p-3.5">
          <div className="text-[10px] font-bold text-slate-500 mb-1">محتوى الشحنة والتعليمات</div>
          <div className="text-sm font-bold text-slate-900">{shipment.item_description}</div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-semibold">
              الوزن: {shipment.weight_kg} كجم
            </span>
            <span className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-semibold">
              القطع: {shipment.pieces_count}
            </span>
            {shipment.allow_open ? (
              <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                <PackageOpen className="h-3 w-3" />
                مسموح بالفتح
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                <ShieldCheck className="h-3 w-3" />
                ممنوع الفتح
              </span>
            )}
            {shipment.fragile ? (
              <span className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-2 py-0.5 font-semibold text-rose-800">
                <AlertTriangle className="h-3 w-3" />
                قابل للكسر
              </span>
            ) : null}
          </div>
          {shipment.notes ? (
            <div className="mt-2 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-900 border border-amber-200">
              ملاحظات: {shipment.notes}
            </div>
          ) : null}
        </div>

        <div className="p-3.5 flex flex-col items-center justify-center bg-slate-900 text-white text-center">
          <div className="text-[10px] font-semibold text-slate-300">
            {shipment.payment_type === 'cod' ? 'المبلغ المطلوب تحصيله (COD)' : 'حالة الدفع'}
          </div>
          <div className="mt-1 text-xl font-black tabular-nums text-amber-400">
            {shipment.payment_type === 'cod' ? formatCurrency(shipment.cod_amount) : 'مدفوع مسبقاً'}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-300">شامل مصاريف الشحن</div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[10px] text-slate-600 bg-slate-50">
        <span>{footerNote}</span>
        <span>توقيع المستلم: _________________</span>
      </div>
    </div>
  );
}

export default function WaybillModal({ shipment, shipments, settings = {}, onClose }) {
  const list = Array.isArray(shipments) && shipments.length > 0 ? shipments : shipment ? [shipment] : [];
  if (list.length === 0) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="lux-card max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl">
        {/* Top bar (hidden when printing) */}
        <div className="no-print sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#11151e] px-6 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-white">
              {list.length > 1 ? `طباعة جماعية لعدد ${list.length} بوليصة شحن` : 'بوليصة الشحن'}
            </h3>
            <p className="text-xs text-slate-400">
              باركود قياسي Code-128B قابل للمسح الضوئي • مقاس {(settings.waybill_size || 'a6').toUpperCase()}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              طباعة {list.length > 1 ? `(${list.length})` : 'البوليصة'}
            </button>
            <button
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Printable Waybills (pure crisp white for printing) */}
        <div id="printable-area" className="bg-slate-200 p-6 space-y-6">
          {list.map((item) => (
            <div key={item.id || item.tracking_number} className="break-after-page">
              <WaybillCard shipment={item} settings={settings} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
