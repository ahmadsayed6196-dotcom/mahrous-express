import React from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, AlertTriangle, PackageOpen, ShieldCheck } from 'lucide-react';
import { BarcodeSvg, QrMatrixSvg } from './BarcodeSvg';

// The QR opens this shipment on the public tracking page of the site the waybill was printed from
const trackingUrl = (tn) => `${window.location.origin}/track?n=${encodeURIComponent(tn)}`;
import { formatCurrency, formatDateTime } from '../lib/api';
import BrandMark from './BrandMark';

export function WaybillCard({ shipment, settings = {} }) {
  const companyName = settings.company_name || 'A&A للشحن';
  const companyTagline = settings.company_tagline || 'للشحن السريع وتوصيل الطلبات';
  const hotline = settings.company_hotline || '19850';
  const barcodeHeight = Number(settings.barcode_height) || 58;
  const barcodeWidth = Number(settings.barcode_bar_width) || 2;
  const showText = settings.barcode_show_text !== '0';
  const showQr = settings.barcode_show_qr !== '0';
  const footerNote = settings.waybill_footer_note || 'يرجى فحص الشحنة قبل التوقيع. شكراً لاختياركم A&A للشحن.';

  const sizeClass =
    settings.waybill_size === 'a6' || settings.waybill_size === 'a6x2'
      ? 'max-w-[440px] mx-auto'
      : settings.waybill_size === 'a5'
        ? 'max-w-[580px] mx-auto'
        : 'w-full';

  return (
    <div className={`${sizeClass} waybill-page rounded-xl border-2 border-black bg-white text-black overflow-hidden`}>
      {/* Header */}
      <div className="flex items-center justify-between border-b-2 border-black px-4 py-3">
        <div className="flex items-center gap-2.5">
          <BrandMark size={36} tile={false} mono />
          <div>
            <div className="text-base font-extrabold tracking-tight">{companyName}</div>
            <div className="text-[10px] text-black">
              {companyTagline} {hotline ? `• الخط الساخن ${hotline}` : ''}
            </div>
          </div>
        </div>
        <div className="text-left">
          <div className="inline-block rounded-lg border-2 border-black px-2.5 py-0.5 text-base font-black">{shipment.zone_name}</div>
        </div>
      </div>

      {/* Barcode gets the full width: wider bars scan reliably (QR moved next to the COD amount) */}
      <div className="border-b-2 border-black px-2 py-3">
        <BarcodeSvg
          value={shipment.tracking_number}
          height={barcodeHeight}
          barWidth={barcodeWidth}
          showText={showText}
          className="mx-auto block w-full max-h-28"
        />
      </div>

      {/* Sender & Recipient */}
      <div className="grid grid-cols-1 sm:grid-cols-2 border-b-2 border-black divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-black">
        <div className="p-3.5">
          <div className="text-[10px] font-bold uppercase text-black mb-1">بيانات المرسل (التاجر)</div>
          <div className="text-sm font-bold text-black">{shipment.merchant_store}</div>
          <div className="mt-1 text-xs text-black">الهاتف: {shipment.merchant_phone || '—'}</div>
          <div className="mt-0.5 text-[11px] text-black">تاريخ الإصدار: {formatDateTime(shipment.created_at)}</div>
        </div>
        <div className="p-3.5">
          <div className="text-[10px] font-bold uppercase text-black mb-1">بيانات المستلم (العميل)</div>
          <div className="text-sm font-bold text-black">{shipment.recipient_name}</div>
          <div className="mt-0.5 text-sm font-bold text-black tabular-nums" dir="ltr">
            {shipment.recipient_phone}
            {shipment.recipient_alt_phone ? ` / ${shipment.recipient_alt_phone}` : ''}
          </div>
          <div className="mt-1 text-xs font-semibold text-black">
            {shipment.zone_name} — {shipment.recipient_city}
          </div>
          <div className="mt-0.5 text-xs text-black leading-relaxed">{shipment.recipient_address}</div>
        </div>
      </div>

      {/* COD Highlight + Package Specs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border-b-2 border-black divide-y sm:divide-y-0 sm:divide-x sm:divide-x-reverse divide-black">
        <div className="sm:col-span-2 p-3.5">
          <div className="text-[10px] font-bold text-black mb-1">محتوى الشحنة والتعليمات</div>
          <div className="text-sm font-bold text-black">{shipment.item_description}</div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded border border-black px-2 py-0.5 font-semibold">الوزن: {shipment.weight_kg} كجم</span>
            <span className="rounded border border-black px-2 py-0.5 font-semibold">القطع: {shipment.pieces_count}</span>
            {shipment.allow_open ? (
              <span className="inline-flex items-center gap-1 rounded border border-black px-2 py-0.5 font-semibold">
                <PackageOpen className="h-3 w-3" />
                مسموح بالفتح
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded border border-black px-2 py-0.5 font-semibold">
                <ShieldCheck className="h-3 w-3" />
                ممنوع الفتح
              </span>
            )}
            {shipment.fragile ? (
              <span className="inline-flex items-center gap-1 rounded border-2 border-black px-2 py-0.5 font-extrabold">
                <AlertTriangle className="h-3 w-3" />
                قابل للكسر
              </span>
            ) : null}
          </div>
          {shipment.notes ? <div className="mt-2 rounded border border-black px-2 py-1 text-[11px] font-semibold">ملاحظات: {shipment.notes}</div> : null}
        </div>

        <div className="p-3.5 flex flex-col items-center justify-center text-center">
          <div className="text-[10px] font-semibold text-black">{shipment.payment_type === 'cod' ? 'المبلغ المطلوب تحصيله' : 'حالة الدفع'}</div>
          <div className="mt-1 rounded-lg border-2 border-black px-3 py-1 text-2xl font-black tabular-nums">
            {shipment.payment_type === 'cod' ? formatCurrency(shipment.cod_amount) : 'مدفوع مسبقاً'}
          </div>
          <div className="mt-0.5 text-[10px] text-black">شامل مصاريف الشحن</div>
          {showQr && (
            <div className="mt-2">
              <QrMatrixSvg value={trackingUrl(shipment.tracking_number)} size={76} />
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-[10px]">
        <span>{footerNote}</span>
        <span>توقيع المستلم: _________________</span>
      </div>
    </div>
  );
}

// cx: the light/dark merchant app look (its tokens come from the surrounding .cx); without it, the admin's dark look
export default function WaybillModal({ shipment, shipments, settings: saved = {}, onClose, cx = false }) {
  // one or two waybills per A4 sheet, chosen right here and remembered on this device
  const [twoUp, setTwoUp] = React.useState(() => {
    const pick = localStorage.getItem('waybill_two_up');
    return pick !== null ? pick === '1' : saved.waybill_size === 'a6x2';
  });
  const settings = { ...saved, waybill_size: twoUp ? 'a6x2' : saved.waybill_size === 'a6x2' ? 'a6' : saved.waybill_size || 'a6' };
  const choose = (v) => {
    setTwoUp(v);
    localStorage.setItem('waybill_two_up', v ? '1' : '0');
  };
  const list = Array.isArray(shipments) && shipments.length > 0 ? shipments : shipment ? [shipment] : [];
  const isOpen = list.length > 0;
  React.useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
  if (!isOpen) return null;

  const pages = list.map((item, i) => (
    // 'a6x2': two A6 waybills per A4 sheet, new page after every second one
    <div
      key={item.id || item.tracking_number}
      className={settings.waybill_size === 'a6x2' && i % 2 === 0 && i < list.length - 1 ? 'waybill-cut' : 'break-after-page'}
    >
      <WaybillCard shipment={item} settings={settings} />
    </div>
  ));

  const n = list.length.toLocaleString('ar-EG');
  const title = list.length > 1 ? `طباعة البوالص (${n})` : 'بوليصة الشحن';
  const sizeText = settings.waybill_size === 'a6x2' ? 'بوليصتين في ورقة A4' : `مقاس ${(settings.waybill_size || 'a6').toUpperCase()}`;
  const printSheet = createPortal(<div className={`print-sheet ${settings.waybill_size === 'a6x2' ? 'waybill-two-up' : ''}`}>{pages}</div>, document.body);

  if (cx)
    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wb-title"
      >
        <div
          className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl"
          style={{ background: 'var(--bg)', color: 'var(--text)' }}
        >
          <div className="no-print space-y-3 p-4" style={{ background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 id="wb-title" className="text-[19px] font-extrabold">
                  {title}
                </h2>
                <p className="text-[14px] t-2">{sizeText}</p>
              </div>
              <button onClick={onClose} aria-label="اقفل" className="cx-btn cx-btn--quiet !px-2">
                <X className="h-6 w-6" aria-hidden />
              </button>
            </div>
            <div className="cx-seg" role="radiogroup" aria-label="عدد البوالص في الورقة">
              {[
                [false, 'بوليصة في الورقة'],
                [true, 'بوليصتين في الورقة'],
              ].map(([v, label]) => (
                <button key={label} role="radio" aria-checked={twoUp === v} onClick={() => choose(v)}>
                  {label}
                </button>
              ))}
            </div>
            <button onClick={() => window.print()} className="cx-btn cx-btn--primary cx-btn--lg w-full">
              <Printer className="h-5 w-5" aria-hidden /> اطبع {list.length > 1 ? `(${n})` : 'البوليصة'}
            </button>
          </div>
          <div className="space-y-6 overflow-y-auto p-4" style={{ background: 'var(--surface-2)' }} tabIndex={0} aria-label="معاينة البوالص">
            {pages}
          </div>
        </div>
        {printSheet}
      </div>
    );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="lux-card max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl">
        {/* Top bar (hidden when printing) */}
        <div className="no-print sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#11151e] px-6 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-white">{list.length > 1 ? `طباعة جماعية لعدد ${list.length} بوليصة شحن` : 'بوليصة الشحن'}</h3>
            <p className="text-xs text-slate-400">
              باركود قياسي Code-128B قابل للمسح الضوئي •{' '}
              {settings.waybill_size === 'a6x2' ? 'بوليصتين في ورقة A4' : `مقاس ${(settings.waybill_size || 'a6').toUpperCase()}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-white/10 bg-white/5 p-1" role="radiogroup" aria-label="عدد البوالص في الورقة">
              {[
                [false, 'بوليصة في الورقة'],
                [true, 'بوليصتين في الورقة'],
              ].map(([v, label]) => (
                <button
                  key={label}
                  role="radio"
                  aria-checked={twoUp === v}
                  onClick={() => choose(v)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer ${twoUp === v ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-white/10'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button onClick={() => window.print()} className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm cursor-pointer">
              <Printer className="h-4 w-4" />
              طباعة {list.length > 1 ? `(${list.length})` : 'البوليصة'}
            </button>
            <button onClick={onClose} aria-label="إغلاق" className="rounded-xl p-2 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* On-screen preview */}
        <div className="bg-slate-200 p-6 space-y-6">{pages}</div>
      </div>
      {/* Printing a scrolling modal breaks pages, so the printer gets a copy placed directly in <body> */}
      {printSheet}
    </div>
  );
}
