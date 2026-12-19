import React, { useEffect, useMemo, useState } from 'react';
import { ScanBarcode, Save, Printer, CheckCircle2, Settings2, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { WaybillCard } from '../components/WaybillModal';

export default function BarcodeSettingsPage({ settings: initialSettings, onSaved, onSelectShipment }) {
  const [form, setForm] = useState({
    company_name: 'A&A للشحن',
    company_tagline: 'للشحن السريع وتوصيل الطلبات',
    company_hotline: '19850',
    barcode_prefix: 'AA',
    barcode_include_year: '1',
    barcode_separator: '-',
    barcode_digits: '6',
    barcode_next_seq: '104600',
    barcode_height: '58',
    barcode_bar_width: '2',
    barcode_show_text: '1',
    barcode_show_qr: '1',
    waybill_size: 'a6',
    waybill_footer_note: 'يرجى فحص الشحنة قبل التوقيع. شكراً لاختياركم A&A للشحن.',
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [scanInput, setScanInput] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState('');

  useEffect(() => {
    if (initialSettings && Object.keys(initialSettings).length > 0) {
      setForm((prev) => ({ ...prev, ...initialSettings }));
    }
  }, [initialSettings]);

  const previewTracking = useMemo(() => {
    const prefix = (form.barcode_prefix || 'MHR').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'MHR';
    const sep = form.barcode_separator ?? '-';
    const digits = Math.min(10, Math.max(8, Number(form.barcode_digits) || 8));
    const seq = '48271590736'.slice(0, digits); // example only: real numbers are random
    const parts = [prefix];
    if (form.barcode_include_year === '1') parts.push(String(new Date().getFullYear()));
    parts.push(seq);
    return parts.join(sep);
  }, [form.barcode_prefix, form.barcode_include_year, form.barcode_separator, form.barcode_digits]);

  const demoShipment = useMemo(
    () => ({
      tracking_number: previewTracking,
      zone_code: 'CAI',
      zone_name: 'القاهرة',
      merchant_store: 'متجر نون ستور للأزياء',
      merchant_phone: '01015554321',
      recipient_name: 'أحمد محمد علي',
      recipient_phone: '01098877665',
      recipient_city: 'مدينة نصر',
      recipient_address: 'شارع عباس العقاد، عمارة 18، الدور الرابع',
      item_description: 'طقم ملابس شتوي مقاس L',
      weight_kg: 1.5,
      pieces_count: 1,
      allow_open: 1,
      fragile: 0,
      payment_type: 'cod',
      cod_amount: 950,
      notes: 'الاتصال قبل الوصول بنصف ساعة',
      created_at: new Date().toISOString(),
    }),
    [previewTracking]
  );

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    try {
      const res = await apiRequest('/api/settings', { method: 'PUT', body: form });
      onSaved?.(res.settings);
      setSavedMsg('تم حفظ إعدادات الباركود والبوليصة بنجاح، وستطبق فوراً على جميع البوالص.');
    } finally {
      setSaving(false);
    }
  }

  async function handleTestScan(e) {
    e.preventDefault();
    const code = scanInput.trim();
    if (!code) return;
    setScanError('');
    setScanResult(null);
    try {
      const res = await apiRequest(`/api/shipments/by-tracking/${encodeURIComponent(code)}`);
      setScanResult(res.shipment);
      setScanInput('');
    } catch (err) {
      setScanError(err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">إعدادات الباركود وتصميم البوليصة</h1>
          <p className="mt-0.5 text-sm text-slate-400">
            تحكم كامل في صيغة أرقام التتبع، مقاس وسمك الباركود القياسي Code-128B، وهوية البوليصة الحرارية
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
        >
          <Printer className="h-4 w-4 text-amber-400" />
          طباعة بوليصة تجريبية
        </button>
      </div>

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-400/35 bg-teal-400/15 px-4 py-3 text-xs font-bold text-teal-200">
          <CheckCircle2 className="h-4 w-4" />
          {savedMsg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSave} className="xl:col-span-6 lux-card space-y-5 rounded-2xl p-6">
          <div className="flex items-center gap-2 text-sm font-extrabold text-amber-300 border-b border-white/10 pb-3">
            <Settings2 className="h-4 w-4" />
            1. صيغة رقم التتبع والتسلسل
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">البادئة (Prefix)</label>
              <input maxLength={6} value={form.barcode_prefix} onChange={(e) => setForm({ ...form, barcode_prefix: e.target.value.toUpperCase() })} className="lux-input w-full rounded-xl px-3 py-2 text-sm font-mono font-bold" dir="ltr" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">الفاصل</label>
              <select value={form.barcode_separator} onChange={(e) => setForm({ ...form, barcode_separator: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm font-mono">
                <option value="-">شرطة (-)</option>
                <option value="">بدون فاصل</option>
                <option value="/">شرطة مائلة (/)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">عدد الأرقام العشوائية</label>
              <select value={String(Math.max(8, Number(form.barcode_digits) || 8))} onChange={(e) => setForm({ ...form, barcode_digits: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm">
                <option value="8">8 أرقام</option>
                <option value="9">9 أرقام</option>
                <option value="10">10 أرقام</option>
              </select>
            </div>
            <div className="col-span-2 rounded-xl border border-teal-400/25 bg-teal-400/10 p-3 text-[11px] leading-relaxed text-teal-200">
              أرقام الشحنات الجديدة بتتعمل <strong>عشوائياً</strong> (مش بالترتيب)، عشان محدش يقدر يخمّن أرقام شحنات غيره من رقم بوليصة واحدة.
              الشحنات القديمة بتفضل بأرقامها.
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
                <input type="checkbox" checked={form.barcode_include_year === '1'} onChange={(e) => setForm({ ...form, barcode_include_year: e.target.checked ? '1' : '0' })} className="accent-amber-400" />
                تضمين السنة
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-amber-400/25 bg-amber-400/10 px-4 py-3 text-center">
            <div className="text-[11px] text-amber-200/70">شكل رقم البوليصة (مثال، الأرقام الفعلية عشوائية)</div>
            <div className="mt-0.5 font-mono text-lg font-black tracking-widest text-amber-300">{previewTracking}</div>
          </div>

          <div className="flex items-center gap-2 text-sm font-extrabold text-teal-300 border-b border-white/10 pb-3 pt-2">
            <ScanBarcode className="h-4 w-4" />
            2. معايرة شكل الباركود ومقاس البوليصة
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-300 mb-1">
                <span>ارتفاع الباركود</span>
                <span className="font-mono text-amber-300">{form.barcode_height}px</span>
              </div>
              <input type="range" min="36" max="90" value={form.barcode_height} onChange={(e) => setForm({ ...form, barcode_height: e.target.value })} className="w-full accent-amber-400" />
            </div>
            <div>
              <div className="flex justify-between text-xs font-bold text-slate-300 mb-1">
                <span>سمك خطوط الباركود</span>
                <span className="font-mono text-amber-300">{form.barcode_bar_width}x</span>
              </div>
              <input type="range" min="1" max="3" step="0.5" value={form.barcode_bar_width} onChange={(e) => setForm({ ...form, barcode_bar_width: e.target.value })} className="w-full accent-amber-400" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">مقاس الطباعة</label>
              <select value={form.waybill_size} onChange={(e) => setForm({ ...form, waybill_size: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm">
                <option value="a6">A6 حراري (10×15)</option>
                <option value="a6x2">بوليصتين في ورقة A4</option>
                <option value="a5">A5 متوسط</option>
                <option value="a4">A4 كامل</option>
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
                <input type="checkbox" checked={form.barcode_show_text === '1'} onChange={(e) => setForm({ ...form, barcode_show_text: e.target.checked ? '1' : '0' })} className="accent-amber-400" />
                إظهار الرقم
              </label>
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
                <input type="checkbox" checked={form.barcode_show_qr === '1'} onChange={(e) => setForm({ ...form, barcode_show_qr: e.target.checked ? '1' : '0' })} className="accent-amber-400" />
                إظهار رمز QR
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">اسم الشركة</label>
              <input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">الخط الساخن</label>
              <input value={form.company_hotline} onChange={(e) => setForm({ ...form, company_hotline: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-300">الشعار الفرعي</label>
              <input value={form.company_tagline} onChange={(e) => setForm({ ...form, company_tagline: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-bold text-slate-300">ملاحظة أسفل البوليصة</label>
              <input value={form.waybill_footer_note} onChange={(e) => setForm({ ...form, waybill_footer_note: e.target.value })} className="lux-input w-full rounded-xl px-3 py-2 text-sm" />
            </div>
          </div>

          <button type="submit" disabled={saving} className="lux-btn-gold w-full inline-flex items-center justify-center gap-2 rounded-xl py-3 text-sm disabled:opacity-50 cursor-pointer">
            <Save className="h-4 w-4" />
            {saving ? 'جاري الحفظ...' : 'حفظ إعدادات الباركود والبوليصة'}
          </button>
        </form>

        <div className="xl:col-span-6 space-y-5">
          <div className="lux-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">معاينة حية للبوليصة والباركود</h3>
              <span className="rounded-full border border-teal-400/30 bg-teal-400/15 px-2.5 py-0.5 text-[11px] font-bold text-teal-300">
                Code-128B قياسي
              </span>
            </div>
            <div id="printable-area" className="rounded-xl bg-slate-200/90 p-4">
              <WaybillCard shipment={demoShipment} settings={form} />
            </div>
          </div>

          <div className="lux-card rounded-2xl border-teal-400/25 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-extrabold text-teal-300">
              <ScanBarcode className="h-4 w-4" />
              اختبار قارئ الباركود (USB / Bluetooth Scanner)
            </div>
            <p className="text-xs text-slate-400">
              ضع المؤشر داخل الحقل وامسح أي بوليصة بجهاز الباركود (أو اكتب <span className="font-mono font-bold text-amber-300">BRQ-2026-104509</span>):
            </p>
            <form onSubmit={handleTestScan} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  placeholder="امسح الباركود هنا..."
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  className="lux-input w-full rounded-xl pr-9 pl-3 py-2.5 text-sm font-mono font-bold"
                />
              </div>
              <button type="submit" className="lux-btn-teal rounded-xl px-4 py-2.5 text-xs cursor-pointer">
                فحص
              </button>
            </form>
            {scanError && <div className="text-xs font-bold text-rose-400">{scanError}</div>}
            {scanResult && (
              <div className="flex items-center justify-between rounded-xl border border-teal-400/30 bg-teal-400/10 p-3 text-xs">
                <div>
                  <div className="font-mono font-extrabold text-amber-300">{scanResult.tracking_number}</div>
                  <div className="font-bold text-white">
                    {scanResult.recipient_name} — {scanResult.zone_name} ({scanResult.merchant_store})
                  </div>
                </div>
                <button
                  onClick={() => onSelectShipment?.(scanResult.id)}
                  className="lux-btn-gold rounded-lg px-3 py-1.5 text-xs cursor-pointer"
                >
                  فتح الشحنة
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
