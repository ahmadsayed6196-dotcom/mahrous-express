import React, { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Search,
  Plus,
  Printer,
  Eye,
  Filter,
  RefreshCw,
  FileSpreadsheet,
  Download,
  ScanBarcode,
} from 'lucide-react';
import { apiRequest, formatCurrency, STATUS_META, displayStatus } from '../lib/api';
import StatusBadge from '../components/StatusBadge';

const STATUS_TABS = [
  { key: 'all', label: 'الكل' },
  { key: 'pending', label: 'جديدة' },
  { key: 'picked_up', label: 'تم الاستلام' },
  { key: 'in_hub', label: 'في المخزن' },
  { key: 'out_for_delivery', label: 'مع المندوب' },
  { key: 'delivered', label: 'تم التسليم' },
  { key: 'postponed', label: 'مؤجلة' },
  { key: 'returned', label: 'مرتجعة' },
  { key: 'returned_to_merchant', label: 'اتسلّمت للتاجر' },
];

const PAGE_SIZE = 100;

export default function ShipmentsPage({
  user,
  zones = [],
  couriers = [],
  onOpenCreate,
  onOpenExcelImport,
  onSelectShipment,
  onPrintWaybill,
  onBulkPrintWaybills,
  refreshKey,
  onDataChanged,
  initialStatus,
}) {
  const [shipments, setShipments] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(initialStatus || 'all');
  const [zoneId, setZoneId] = useState('');
  const [courierId, setCourierId] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [scanCode, setScanCode] = useState('');
  const [scanMsg, setScanMsg] = useState('');

  function filterQuery() {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (status !== 'all') qs.set('status', status);
    if (zoneId) qs.set('zone_id', zoneId);
    if (courierId) qs.set('courier_id', courierId);
    return qs;
  }

  // loads the first page; "عرض المزيد" appends the next one; `keep` reloads as many rows as are shown (after an edit)
  async function loadShipments(more = false, keep = false) {
    setLoading(true);
    try {
      const qs = filterQuery();
      qs.set('limit', more || !keep ? PAGE_SIZE : Math.max(PAGE_SIZE, shipments.length));
      qs.set('offset', more ? shipments.length : 0);
      const data = await apiRequest(`/api/shipments?${qs.toString()}`);
      setShipments((list) => (more ? [...list, ...(data.shipments || [])] : data.shipments || []));
      setTotal(data.total || 0);
      if (!more) setSelectedIds([]);
    } finally {
      setLoading(false);
    }
  }

  const filtersKey = [search, status, zoneId, courierId].join('|');
  const lastFilters = useRef(null);
  useEffect(() => {
    const keep = lastFilters.current === filtersKey; // same filters: a data refresh, so keep the rows already shown
    lastFilters.current = filtersKey;
    const t = setTimeout(() => loadShipments(false, keep), 150);
    return () => clearTimeout(t);
  }, [filtersKey, refreshKey]);

  async function quickAssign(shipmentId, newCourierId) {
    await apiRequest(`/api/shipments/${shipmentId}/assign`, {
      method: 'PATCH',
      body: { courier_id: newCourierId ? Number(newCourierId) : null },
    });
    if (onDataChanged) onDataChanged(); // refreshes this list too, keeping the rows shown
    else loadShipments(false, true);
  }

  async function handleBarcodeScan(e) {
    e.preventDefault();
    const code = scanCode.trim();
    if (!code) return;
    setScanMsg('');
    try {
      const res = await apiRequest(`/api/shipments/by-tracking/${encodeURIComponent(code)}`);
      setScanCode('');
      onSelectShipment(res.shipment.id);
    } catch (err) {
      setScanMsg(err.message);
    }
  }

  function toggleSelect(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function toggleSelectAll() {
    if (selectedIds.length === shipments.length) setSelectedIds([]);
    else setSelectedIds(shipments.map((s) => s.id));
  }

  async function exportToExcel() {
    // every shipment matching the filters, not only the loaded page
    const { shipments: all = [] } = await apiRequest(`/api/shipments?${filterQuery().toString()}`);
    const rows = all.map((s) => ({
      'رقم البوليصة': s.tracking_number,
      'التاجر': s.merchant_store,
      'اسم المستلم': s.recipient_name,
      'رقم الهاتف': s.recipient_phone,
      'المحافظة': s.zone_name,
      'المدينة': s.recipient_city,
      'العنوان': s.recipient_address,
      'المحتوى': s.item_description,
      'التحصيل (COD)': s.cod_amount,
      'رسوم الشحن': s.shipping_fee,
      'المندوب': s.courier_name || '',
      'الحالة': STATUS_META[displayStatus(s)]?.label || s.status,
      'تاريخ الإنشاء': s.created_at,
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'الشحنات');
    XLSX.writeFile(wb, `شحنات_AA_للشحن_${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">إدارة الشحنات والبوالص</h1>
          <p className="mt-0.5 text-sm text-slate-400">
            بحث سريع، استيراد إكسل، مسح باركود، وطباعة جماعية ({total} شحنة)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <button
              onClick={() => {
                const chosen = shipments.filter((s) => selectedIds.includes(s.id));
                onBulkPrintWaybills?.(chosen);
              }}
              className="lux-btn-teal inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              طباعة المحدد ({selectedIds.length})
            </button>
          )}
          <button
            onClick={exportToExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            <Download className="h-4 w-4 text-slate-400" />
            تصدير إكسل
          </button>
          {(user.role === 'admin' || user.role === 'merchant') && (
            <button
              onClick={onOpenExcelImport}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-400/12 px-3.5 py-2.5 text-xs font-extrabold text-teal-300 hover:bg-teal-400/20 cursor-pointer"
            >
              <FileSpreadsheet className="h-4 w-4" />
              استيراد من إكسل
            </button>
          )}
          <button
            onClick={() => loadShipments()}
            title="تحديث"
            className="inline-flex items-center rounded-xl border border-white/12 bg-white/5 p-2.5 text-slate-300 hover:bg-white/10 cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          {(user.role === 'admin' || user.role === 'merchant') && (
            <button
              onClick={onOpenCreate}
              className="lux-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              إضافة شحنة
            </button>
          )}
        </div>
      </div>

      {/* Fast Barcode Scanner Bar */}
      <form
        onSubmit={handleBarcodeScan}
        className="lux-card flex flex-wrap items-center gap-3 rounded-2xl border-teal-400/20 px-4 py-3"
      >
        <div className="flex items-center gap-2 text-xs font-extrabold text-teal-300">
          <ScanBarcode className="h-4.5 w-4.5" />
          مسح باركود سريع:
        </div>
        <input
          type="text"
          placeholder="امسح الباركود بالقارئ أو اكتب رقم التتبع واضغط Enter..."
          value={scanCode}
          onChange={(e) => setScanCode(e.target.value)}
          className="lux-input flex-1 min-w-[220px] rounded-xl px-3.5 py-2 text-xs font-mono font-bold"
        />
        <button
          type="submit"
          className="lux-btn-teal rounded-xl px-4 py-2 text-xs cursor-pointer"
        >
          بحث بالباركود
        </button>
        {scanMsg && <span className="text-xs font-bold text-rose-400">{scanMsg}</span>}
      </form>

      {/* Status Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {STATUS_TABS.map((tab) => {
          const active = status === tab.key;
          return (
            <button
              key={tab.key}
              onClick={() => setStatus(tab.key)}
              className={`rounded-xl px-4 py-2 text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-gradient-to-l from-amber-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                  : 'border border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Search & Filter Row */}
      <div className="lux-card grid grid-cols-1 sm:grid-cols-4 gap-3 rounded-2xl p-4">
        <div className="sm:col-span-2 relative">
          <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="ابحث برقم التتبع، اسم العميل، الهاتف، أو المتجر..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="lux-input w-full rounded-xl pr-10 pl-3.5 py-2 text-sm"
          />
        </div>

        <div className="relative">
          <Filter className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <select
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            className="lux-input w-full rounded-xl pr-9 pl-3 py-2 text-sm"
          >
            <option value="">كل المحافظات</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name}
              </option>
            ))}
          </select>
        </div>

        {user.role === 'admin' && (
          <select
            value={courierId}
            onChange={(e) => setCourierId(e.target.value)}
            className="lux-input w-full rounded-xl px-3 py-2 text-sm"
          >
            <option value="">كل المناديب</option>
            {couriers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Wide Spacious Shipments Table */}
      <div className="lux-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="cards-sm w-full text-right text-sm">
            <thead className="bg-white/[0.03] text-xs font-bold text-slate-400 border-b border-white/10">
              <tr>
                <th className="px-4 py-3.5 w-10">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shipments.length > 0 && selectedIds.length === shipments.length}
                      onChange={toggleSelectAll}
                      aria-label="تحديد الكل"
                      className="h-4 w-4 accent-amber-400 rounded"
                    />
                    <span className="md:hidden">تحديد الكل</span>
                  </label>
                </th>
                <th className="px-4 py-3.5">رقم البوليصة</th>
                <th className="px-4 py-3.5">العميل المستلم</th>
                <th className="px-4 py-3.5">المنطقة</th>
                {user.role !== 'merchant' && <th className="px-4 py-3.5">التاجر</th>}
                <th className="px-4 py-3.5">المندوب</th>
                <th className="px-4 py-3.5">التحصيل / الشحن</th>
                <th className="px-4 py-3.5">الحالة</th>
                <th className="px-4 py-3.5 text-center">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {loading && shipments.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center text-sm text-slate-500">
                    جاري تحميل الشحنات...
                  </td>
                </tr>
              ) : shipments.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-14 text-center text-sm text-slate-500">
                    لا توجد شحنات مطابقة لمعايير البحث الحالية
                  </td>
                </tr>
              ) : (
                shipments.map((s) => (
                  <tr key={s.id} className="hover:bg-white/[0.03] transition">
                    <td data-cell="check" className="px-4 py-3.5">
                      <input
                        type="checkbox"
                        aria-label={`تحديد ${s.tracking_number}`}
                        checked={selectedIds.includes(s.id)}
                        onChange={() => toggleSelect(s.id)}
                        className="h-4 w-4 accent-amber-400 rounded"
                      />
                    </td>
                    <td data-cell="tracking" className="px-4 py-3.5">
                      <button
                        onClick={() => onSelectShipment(s.id)}
                        className="font-mono text-xs font-extrabold text-amber-300 hover:underline cursor-pointer"
                      >
                        {s.tracking_number}
                      </button>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[180px]">{s.item_description}</div>
                    </td>
                    <td data-cell="recipient" className="px-4 py-3.5">
                      <div className="font-bold text-white">{s.recipient_name}</div>
                      <div className="text-xs text-slate-400 tabular-nums" dir="ltr">
                        {s.recipient_phone}
                      </div>
                    </td>
                    <td data-cell="zone" className="px-4 py-3.5">
                      <div className="text-xs font-bold text-slate-200">{s.zone_name}</div>
                      <div className="text-[11px] text-slate-400">{s.recipient_city}</div>
                    </td>
                    {user.role !== 'merchant' && (
                      <td data-cell="merchant" className="px-4 py-3.5 text-xs font-semibold text-slate-300">{s.merchant_store}</td>
                    )}
                    <td data-cell="courier" className="px-4 py-3.5">
                      {user.role === 'admin' && !['delivered', 'returned', 'cancelled'].includes(s.status) ? (
                        <select
                          value={s.courier_id || ''}
                          onChange={(e) => quickAssign(s.id, e.target.value)}
                          aria-label={`مندوب ${s.tracking_number}`}
                          className="lux-input rounded-lg px-2 py-1 text-xs font-medium"
                        >
                          <option value="">غير مسند</option>
                          {couriers.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-slate-300">{s.courier_name || '—'}</span>
                      )}
                    </td>
                    <td data-cell="amount" className="px-4 py-3.5">
                      <div className="font-extrabold text-white tabular-nums">
                        {s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : <span className="text-teal-400 text-xs">مدفوع مسبقاً</span>}
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        شحن: {formatCurrency(s.shipping_fee)}
                      </div>
                    </td>
                    <td data-cell="status" className="px-4 py-3.5">
                      <StatusBadge status={displayStatus(s)} />
                    </td>
                    <td data-cell="actions" className="px-4 py-3.5">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => onSelectShipment(s.id)}
                          className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:border-teal-400/40 hover:text-teal-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          تفاصيل
                        </button>
                        <button
                          onClick={() => onPrintWaybill(s.id)}
                          title="طباعة البوليصة"
                          aria-label={`طباعة بوليصة ${s.tracking_number}`}
                          className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:border-amber-400/50 hover:bg-amber-400/15 hover:text-amber-300 transition cursor-pointer"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {shipments.length < total && (
          <div className="flex flex-col items-center gap-2 border-t border-white/10 p-4">
            <span className="text-xs text-slate-400">معروض {shipments.length} من {total} شحنة</span>
            <button
              onClick={() => loadShipments(true)}
              disabled={loading}
              className="rounded-xl border border-white/12 bg-white/5 px-6 py-2.5 text-sm font-bold text-slate-200 hover:bg-white/10 cursor-pointer disabled:opacity-50"
            >
              {loading ? 'جاري التحميل...' : 'عرض المزيد'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
