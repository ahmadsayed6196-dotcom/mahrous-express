import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  Printer,
} from 'lucide-react';
import { apiRequest, formatCurrency } from '../lib/api';

const HEADER_ALIASES = {
  recipient_name: ['اسم المستلم', 'المستلم', 'اسم العميل', 'العميل', 'الاسم', 'recipient_name', 'name', 'customer'],
  recipient_phone: ['رقم الهاتف', 'الهاتف', 'الموبايل', 'تليفون', 'رقم الموبايل', 'recipient_phone', 'phone', 'mobile'],
  recipient_alt_phone: ['هاتف بديل', 'رقم بديل', 'recipient_alt_phone', 'alt_phone'],
  zone_name: ['المحافظة', 'المنطقة', 'محافظة', 'zone', 'zone_name', 'governorate'],
  recipient_city: ['المدينة', 'الحي', 'المنطقة الفرعية', 'city', 'recipient_city'],
  recipient_address: ['العنوان', 'العنوان بالتفصيل', 'address', 'recipient_address'],
  item_description: ['وصف الشحنة', 'المحتوى', 'المنتج', 'الوصف', 'item_description', 'item', 'description'],
  cod_amount: ['مبلغ التحصيل', 'التحصيل', 'المبلغ', 'السعر', 'cod', 'cod_amount', 'amount'],
  payment_type: ['طريقة الدفع', 'نوع الدفع', 'الدفع', 'payment_type', 'payment'],
  weight_kg: ['الوزن', 'الوزن كجم', 'weight', 'weight_kg'],
  pieces_count: ['عدد القطع', 'القطع', 'pieces', 'pieces_count', 'qty'],
  notes: ['ملاحظات', 'ملاحظة', 'notes', 'note'],
};

export function normalizeKey(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

export function mapRawRow(rawObj) {
  const result = {};
  const entries = Object.entries(rawObj || {});
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const normAliases = aliases.map(normalizeKey);
    const match = entries.find(([k]) => normAliases.includes(normalizeKey(k)));
    if (match) result[field] = match[1];
  }
  return {
    recipient_name: String(result.recipient_name || '').trim(),
    recipient_phone: cleanPhone(result.recipient_phone),
    recipient_alt_phone: cleanPhone(result.recipient_alt_phone),
    zone_name: String(result.zone_name || '').trim(),
    recipient_city: String(result.recipient_city || '').trim(),
    recipient_address: String(result.recipient_address || '').trim(),
    item_description: String(result.item_description || 'طرد شحن').trim(),
    cod_amount: Number(String(result.cod_amount || '0').replace(/[^\d.]/g, '')) || 0,
    payment_type:
      String(result.payment_type || '').includes('مدفوع') ||
      String(result.payment_type || '').toLowerCase() === 'prepaid'
        ? 'prepaid'
        : 'cod',
    weight_kg: Number(result.weight_kg) || 1,
    pieces_count: Number(result.pieces_count) || 1,
    notes: String(result.notes || '').trim(),
  };
}

// Excel stores phones as numbers and drops the leading 0 (1012345678); +20 / 0020 prefixes too
export function cleanPhone(v) {
  const d = String(v ?? '').replace(/\D/g, '').replace(/^(00)?20(?=1\d{9}$)/, '');
  return /^1\d{9}$/.test(d) ? `0${d}` : d || String(v ?? '').trim();
}
const PHONE_OK = /^(01[0125]\d{8}|0[2-9]\d{7,8})$/; // mobile, or a landline with its area code

export function matchZone(zones, val) {
  const raw = String(val || '').trim();
  if (!raw) return null;
  const norm = normalizeKey(raw);
  return (
    zones.find((z) => z.code.toLowerCase() === raw.toLowerCase()) ||
    zones.find((z) => normalizeKey(z.name) === norm) ||
    zones.find((z) => normalizeKey(z.name).includes(norm) || norm.includes(normalizeKey(z.name))) ||
    null
  );
}

export function rowIssues(r, zone) {
  const issues = [];
  if (!r.recipient_name) issues.push('اسم العميل فاضي');
  if (!r.recipient_phone) issues.push('الموبايل فاضي');
  else if (!PHONE_OK.test(r.recipient_phone)) issues.push('الموبايل لازم ١١ رقم يبدأ بـ 01');
  if (!r.recipient_address) issues.push('العنوان فاضي');
  if (!zone) issues.push(r.zone_name ? `المحافظة مش معروفة (${r.zone_name})` : 'المحافظة فاضية');
  return issues;
}

export function downloadTemplate(zones) {
  const sampleZone1 = zones[0]?.name || 'القاهرة';
  const sampleZone2 = zones[1]?.name || 'الجيزة';
  const sampleZone3 = zones[2]?.name || 'الإسكندرية';

  const templateData = [
    {
      'اسم المستلم': 'محمد سمير عبدالله',
      'رقم الهاتف': '01012345678',
      'المحافظة': sampleZone1,
      'المدينة': 'مدينة نصر',
      'العنوان': 'شارع مكرم عبيد عمارة 12 الدور 4',
      'وصف الشحنة': 'طقم ملابس قطن مقاس L',
      'مبلغ التحصيل': 750,
      'طريقة الدفع': 'دفع عند الاستلام',
      'الوزن': 1.2,
      'عدد القطع': 1,
      'ملاحظات': 'الاتصال قبل الوصول بنصف ساعة',
    },
    {
      'اسم المستلم': 'نورهان أحمد علي',
      'رقم الهاتف': '01198765432',
      'المحافظة': sampleZone2,
      'المدينة': 'المهندسين',
      'العنوان': 'شارع شهاب برج النيل شقة 9',
      'وصف الشحنة': 'شنطة جلد طبيعي + محفظة',
      'مبلغ التحصيل': 1200,
      'طريقة الدفع': 'دفع عند الاستلام',
      'الوزن': 1,
      'عدد القطع': 2,
      'ملاحظات': 'مسموح بالفتح والمعاينة',
    },
    {
      'اسم المستلم': 'كريم محمود حسن',
      'رقم الهاتف': '01233445566',
      'المحافظة': sampleZone3,
      'المدينة': 'سموحة',
      'العنوان': 'شارع فوزي معاذ عمارة 7',
      'وصف الشحنة': 'سماعة بلوتوث لاسلكية',
      'مبلغ التحصيل': 0,
      'طريقة الدفع': 'مدفوع مسبقاً',
      'الوزن': 0.5,
      'عدد القطع': 1,
      'ملاحظات': 'قابل للكسر',
    },
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(templateData);
  ws['!cols'] = [
    { wch: 22 }, { wch: 15 }, { wch: 16 }, { wch: 14 }, { wch: 32 },
    { wch: 24 }, { wch: 14 }, { wch: 16 }, { wch: 10 }, { wch: 10 }, { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'الشحنات');

  const zonesSheet = XLSX.utils.json_to_sheet(
    zones.map((z) => ({
      'اسم المحافظة المعتمد': z.name,
      'الكود': z.code,
      'سعر الشحن': z.shipping_fee,
      'مدة التوصيل': z.estimated_days,
    }))
  );
  XLSX.utils.book_append_sheet(wb, zonesSheet, 'المحافظات المتاحة');
  XLSX.writeFile(wb, 'قالب_استيراد_شحنات_AA_للشحن.xlsx');
}


export default function ExcelImportModal({
  open,
  onClose,
  user,
  zones = [],
  merchants = [],
  couriers = [],
  onImported,
  onBulkPrint,
}) {
  const [merchantId, setMerchantId] = useState(
    user?.role === 'merchant' ? String(user.merchant_id) : merchants[0]?.id ? String(merchants[0].id) : ''
  );
  const [courierId, setCourierId] = useState('');
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const evaluatedRows = useMemo(() => {
    return rows.map((r, i) => {
      const zone = matchZone(zones, r.zone_name);
      const issues = rowIssues(r, zone);
      return { ...r, _index: i + 2, _zone: zone, _issues: issues, _valid: issues.length === 0 };
    });
  }, [rows, zones]);

  const validCount = evaluatedRows.filter((r) => r._valid).length;
  const totalCod = evaluatedRows.reduce(
    (acc, r) => acc + (r._valid && r.payment_type === 'cod' ? Number(r.cod_amount) || 0 : 0),
    0
  );

  if (!open) return null;

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setResult(null);
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = new Uint8Array(ev.target.result);
        const wb = XLSX.read(data, { type: 'array' });
        const sheetName = wb.SheetNames[0];
        const rawJson = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '' });
        if (!rawJson.length) {
          setError('الملف فارغ أو لا يحتوي على صفوف بيانات.');
          setRows([]);
          return;
        }
        setRows(rawJson.map(mapRawRow));
      } catch {
        setError('تعذر قراءة الملف، يرجى التأكد أنه ملف Excel (.xlsx / .xls) أو CSV سليم.');
        setRows([]);
      }
    };
    reader.readAsArrayBuffer(file);
  }

  async function handleImport() {
    if (validCount === 0) return;
    setImporting(true);
    setError('');
    try {
      const payloadRows = evaluatedRows
        .filter((r) => r._valid)
        .map((r) => ({ ...r, zone_id: r._zone?.id }));
      const res = await apiRequest('/api/shipments/bulk', {
        method: 'POST',
        body: {
          rows: payloadRows,
          default_merchant_id: user.role === 'merchant' ? user.merchant_id : Number(merchantId),
          default_courier_id: courierId ? Number(courierId) : null,
        },
      });
      setResult(res);
      onImported?.(res.created || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  function resetAndClose() {
    setRows([]);
    setFileName('');
    setResult(null);
    setError('');
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="lux-card max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-teal-400/30 bg-teal-400/15 text-teal-300">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-white">استيراد الشحنات من شيت إكسل (Excel / CSV)</h3>
              <p className="text-xs text-slate-400">ارفع عشرات الشحنات دفعة واحدة مع توليد الباركود والطباعة الجماعية</p>
            </div>
          </div>
          <button onClick={resetAndClose} className="rounded-xl p-2 text-slate-400 hover:bg-white/10 cursor-pointer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 py-3 text-xs font-bold text-rose-300">
              {error}
            </div>
          )}

          {result ? (
            <div className="rounded-2xl border border-teal-400/30 bg-teal-400/10 p-6 text-center space-y-4">
              <CheckCircle2 className="mx-auto h-12 w-12 text-teal-300" />
              <div>
                <h4 className="text-xl font-black text-white">
                  تم استيراد {result.total_imported} شحنة وإصدار الباركود بنجاح!
                </h4>
                <p className="mt-1 text-xs text-teal-200/80">
                  يمكنك طباعة جميع بوالص الشحنات المستوردة الآن دفعة واحدة
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  onClick={() => {
                    const list = result.created || [];
                    resetAndClose();
                    onBulkPrint?.(list);
                  }}
                  className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm cursor-pointer"
                >
                  <Printer className="h-4 w-4" />
                  طباعة جميع البوالص ({result.total_imported})
                </button>
                <button
                  onClick={resetAndClose}
                  className="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex flex-col justify-between gap-2">
                  <div className="text-xs font-bold text-slate-300">1. حمّل قالب الإكسل الجاهز</div>
                  <button
                    type="button"
                    onClick={() => downloadTemplate(zones)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-teal-400/35 bg-teal-400/15 px-3.5 py-2.5 text-xs font-extrabold text-teal-300 hover:bg-teal-400/25 cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    تحميل قالب Excel (.xlsx)
                  </button>
                </div>

                {user?.role === 'admin' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">2. التاجر المالك للشحنات *</label>
                    <select value={merchantId} onChange={(e) => setMerchantId(e.target.value)} className="lux-input w-full rounded-xl px-3 py-2.5 text-xs font-semibold">
                      {merchants.map((m) => (
                        <option key={m.id} value={m.id}>{m.store_name}</option>
                      ))}
                    </select>
                  </div>
                )}

                {user?.role === 'admin' && (
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-slate-300">3. إسناد لمندوب (اختياري)</label>
                    <select value={courierId} onChange={(e) => setCourierId(e.target.value)} className="lux-input w-full rounded-xl px-3 py-2.5 text-xs font-semibold">
                      <option value="">بدون إسناد حالياً</option>
                      {couriers.map((c) => (
                        <option key={c.id} value={c.id}>{c.name} ({c.zone_name || 'عام'})</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-white/15 bg-white/[0.02] p-7 text-center hover:border-amber-400/50 hover:bg-white/[0.04] transition cursor-pointer">
                <Upload className="h-8 w-8 text-amber-400" />
                <div className="text-sm font-bold text-white">
                  {fileName ? `الملف المحدد: ${fileName}` : 'اضغط لاختيار ملف Excel (.xlsx / .xls) أو CSV'}
                </div>
                <div className="text-xs text-slate-400">
                  يتعرف النظام تلقائياً على الأعمدة العربية والإنجليزية ويطابق المحافظات تلقائياً
                </div>
                <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
              </label>

              {evaluatedRows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="rounded-lg border border-teal-400/30 bg-teal-400/15 px-2.5 py-1 font-bold text-teal-300">
                        صالحة للاستيراد: {validCount}
                      </span>
                      {evaluatedRows.length - validCount > 0 && (
                        <span className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 font-bold text-rose-300">
                          بها أخطاء: {evaluatedRows.length - validCount}
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-slate-300">
                      إجمالي COD المتوقع: <span className="text-amber-300 tabular-nums">{formatCurrency(totalCod)}</span>
                    </div>
                  </div>

                  <div className="max-h-64 overflow-auto rounded-xl border border-white/10">
                    <table className="w-full text-right text-xs">
                      <thead className="sticky top-0 bg-[#161c2a] font-bold text-slate-400">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">المستلم</th>
                          <th className="px-3 py-2">الهاتف</th>
                          <th className="px-3 py-2">المحافظة</th>
                          <th className="px-3 py-2">المحتوى</th>
                          <th className="px-3 py-2">التحصيل</th>
                          <th className="px-3 py-2">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {evaluatedRows.map((r) => (
                          <tr key={r._index} className={r._valid ? 'bg-white/[0.01]' : 'bg-rose-500/10'}>
                            <td className="px-3 py-2 font-mono text-slate-500">{r._index}</td>
                            <td className="px-3 py-2 font-bold text-white">{r.recipient_name || '—'}</td>
                            <td className="px-3 py-2 text-slate-300 tabular-nums" dir="ltr">{r.recipient_phone || '—'}</td>
                            <td className="px-3 py-2">
                              {r._zone ? <span className="font-semibold text-teal-300">{r._zone.name}</span> : <span className="text-rose-400">{r.zone_name || 'غير محدد'}</span>}
                            </td>
                            <td className="px-3 py-2 text-slate-300 truncate max-w-[150px]">{r.item_description}</td>
                            <td className="px-3 py-2 font-bold text-amber-300 tabular-nums">
                              {r.payment_type === 'cod' ? formatCurrency(r.cod_amount) : 'مدفوع'}
                            </td>
                            <td className="px-3 py-2">
                              {r._valid ? (
                                <span className="inline-flex items-center gap-1 text-teal-300 font-bold">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  جاهز
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-rose-400 font-bold">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  {r._issues.join('، ')}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-3">
                <button type="button" onClick={resetAndClose} className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold text-slate-300 hover:bg-white/5 cursor-pointer">
                  إلغاء
                </button>
                <button type="button" disabled={importing || validCount === 0} onClick={handleImport} className="lux-btn-teal rounded-xl px-6 py-2.5 text-xs disabled:opacity-50 cursor-pointer">
                  {importing ? 'جاري الاستيراد...' : `استيراد ${validCount} شحنة الآن`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
