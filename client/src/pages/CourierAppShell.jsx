import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardList,
  ScanBarcode,
  Wallet,
  User,
  Phone,
  MapPin,
  MessageCircle,
  Navigation,
  CheckCircle2,
  Clock,
  RotateCcw,
  Truck,
  PackageCheck,
  Camera,
  CameraOff,
  LogOut,
  Smartphone,
  RefreshCw,
  AlertCircle,
  X,
} from 'lucide-react';
import { apiRequest, formatCurrency, formatDateTime, displayStatus } from '../lib/api';
import StatusBadge from '../components/StatusBadge';
import SignaturePad from '../components/SignaturePad';
import InstallAppButton from '../components/InstallAppButton';
import NotificationsPrompt from '../components/NotificationsPrompt';
import BrandMark from '../components/BrandMark';

function buildWhatsAppLink(shipment) {
  const digits = String(shipment.recipient_phone || '').replace(/\D/g, '');
  const intl = digits.startsWith('0') ? `2${digits}` : digits;
  const text = encodeURIComponent(
    `مرحباً ${shipment.recipient_name}، أنا مندوب شركة A&A للشحن ومعي شحنتك رقم ${shipment.tracking_number} من ${shipment.merchant_store}. هل أنت متاح للاستلام الآن؟`
  );
  return `https://wa.me/${intl}?text=${text}`;
}

function buildMapsLink(shipment) {
  const q = encodeURIComponent(`${shipment.recipient_address}, ${shipment.recipient_city}, ${shipment.zone_name}`);
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

const RETURN_CHOICES = [
  { id: 'evaded', label: 'تهرب', hint: 'العميل مش بيرد أو مش موجود في العنوان' },
  { id: 'refused', label: 'رفض', hint: 'العميل رفض استلام الشحنة' },
  { id: 'paid_shipping', label: 'دفع شحن', hint: 'العميل رفض الشحنة ودفع مصاريف الشحن' },
];

export default function CourierAppShell({ user, onLogout, onSwitchToDesktop }) {
  const [tab, setTab] = useState('tasks');
  const [taskFilter, setTaskFilter] = useState('active');
  const [shipments, setShipments] = useState([]);
  const [finance, setFinance] = useState({ stats: {}, settlements: [] });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState('');

  const [deliverTarget, setDeliverTarget] = useState(null);
  const [signatureData, setSignatureData] = useState('');
  const [deliverNote, setDeliverNote] = useState('');

  const [reasonModal, setReasonModal] = useState(null);
  const [reasonText, setReasonText] = useState('');

  const [scanInput, setScanInput] = useState('');
  const [scannedShipment, setScannedShipment] = useState(null);
  const [scanError, setScanError] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraMsg, setCameraMsg] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);



  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  }

  async function loadAll() {
    setLoading(true);
    try {
      const [sRes, fRes] = await Promise.all([
        apiRequest('/api/shipments'),
        apiRequest('/api/finance/summary'),
      ]);
      setShipments(sRes.shipments || []);
      setFinance({ stats: fRes.stats || {}, settlements: fRes.settlements || [] });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (tab !== 'scan') stopCamera();
    return () => stopCamera();
  }, [tab]);

  function stopCamera() {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOn(false);
  }

  async function startCamera() {
    setCameraMsg('');
    setScanError('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraMsg('المتصفح لا يدعم فتح الكاميرا هنا، يمكنك استخدام القارئ أو إدخال الرقم يدوياً.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setCameraOn(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 80);

      if ('BarcodeDetector' in window) {
        const detector = new window.BarcodeDetector({
          formats: ['code_128', 'code_39', 'qr_code', 'ean_13'],
        });
        scanTimerRef.current = setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              const val = codes[0].rawValue.trim();
              stopCamera();
              lookupByBarcode(val);
            }
          } catch {}
        }, 400);
      } else {
        setCameraMsg('الكاميرا تعمل — إذا لم يقرأ المتصفح الباركود تلقائياً، امسح بقارئ البلوتوث أو اكتب الرقم بالأسفل.');
      }
    } catch {
      setCameraMsg('تعذر فتح الكاميرا (تأكد من منح إذن الكاميرا أو استخدام HTTPS على الهاتف).');
    }
  }

  async function lookupByBarcode(codeRaw) {
    const code = String(codeRaw || scanInput).trim();
    if (!code) return;
    setScanError('');
    setScannedShipment(null);
    try {
      const res = await apiRequest(`/api/shipments/by-tracking/${encodeURIComponent(code)}`);
      setScannedShipment(res.shipment);
      setScanInput('');
    } catch (err) {
      setScanError(err.message);
    }
  }

  async function updateShipmentStatus(shipment, status, note = '', sig = '', returnReason) {
    setBusyId(shipment.id);
    try {
      const res = await apiRequest(`/api/shipments/${shipment.id}/status`, {
        method: 'PATCH',
        body: {
          status,
          location: shipment.recipient_city,
          note,
          signature_data: sig || undefined,
          return_reason: returnReason || undefined,
        },
      });
      if (scannedShipment && scannedShipment.id === shipment.id) setScannedShipment(res.shipment);
      await loadAll();
      showToast(
        status === 'delivered'
          ? `تم تسليم البوليصة ${shipment.tracking_number} بنجاح`
          : `تم تحديث حالة ${shipment.tracking_number}`
      );
    } catch (err) {
      showToast(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const activeStatuses = ['pending', 'picked_up', 'in_hub', 'out_for_delivery', 'postponed'];
  const activeCount = shipments.filter((s) => activeStatuses.includes(s.status)).length;
  const deliveredCount = shipments.filter((s) => s.status === 'delivered').length;
  const returnedCount = shipments.filter((s) => s.status === 'returned').length;

  const visibleTasks = shipments.filter((s) =>
    taskFilter === 'active'
      ? activeStatuses.includes(s.status)
      : taskFilter === 'delivered'
      ? s.status === 'delivered'
      : s.status === 'returned'
  );

  return (
    <div className="min-h-screen flex justify-center bg-[#06080c]">
      <div className="flex min-h-screen w-full max-w-lg flex-col bg-[#0a0d14] border-x border-white/8 shadow-2xl relative">
        {/* Sticky App Topbar */}
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0d111b]/95 backdrop-blur-xl px-4 py-3.5 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <BrandMark size={36} className="shrink-0" />
              <div>
                <div className="text-sm font-black leading-tight">تطبيق A&A للشحن</div>
                <div className="text-[11px] text-teal-400 font-semibold">{user.name}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <InstallAppButton compact />
              <button
                onClick={() => setTab('wallet')}
                className="rounded-xl border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5 text-left cursor-pointer"
              >
                <div className="text-[9px] text-amber-300 font-bold">العهدة (COD)</div>
                <div className="text-xs font-black text-white tabular-nums">
                  {formatCurrency(finance.stats.cash_in_hand || 0)}
                </div>
              </button>
              <button
                onClick={loadAll}
                className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-300 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </header>

        {toast && (
          <div className="fixed top-16 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-teal-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 shadow-lg flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {toast}
          </div>
        )}

        <main className="flex-1 overflow-y-auto px-4 pt-4 pb-24 space-y-4">
          <NotificationsPrompt text="فعّل الإشعارات عشان يوصلك تنبيه أول ما تتسند لك شحنة جديدة" />
          {tab === 'tasks' && (
            <>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => setTaskFilter('active')}
                  className={`rounded-2xl p-3 text-center border transition cursor-pointer ${
                    taskFilter === 'active'
                      ? 'bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 border-amber-400 shadow-lg shadow-amber-500/20'
                      : 'lux-card text-slate-300'
                  }`}
                >
                  <div className="text-lg font-black">{activeCount}</div>
                  <div className="text-[11px] font-bold">قيد التوصيل</div>
                </button>
                <button
                  onClick={() => setTaskFilter('delivered')}
                  className={`rounded-2xl p-3 text-center border transition cursor-pointer ${
                    taskFilter === 'delivered'
                      ? 'bg-gradient-to-br from-teal-400 to-teal-500 text-slate-950 border-teal-400'
                      : 'lux-card text-slate-300'
                  }`}
                >
                  <div className="text-lg font-black">{deliveredCount}</div>
                  <div className="text-[11px] font-bold">تم التسليم</div>
                </button>
                <button
                  onClick={() => setTaskFilter('returned')}
                  className={`rounded-2xl p-3 text-center border transition cursor-pointer ${
                    taskFilter === 'returned'
                      ? 'bg-rose-500 text-white border-rose-500'
                      : 'lux-card text-slate-300'
                  }`}
                >
                  <div className="text-lg font-black">{returnedCount}</div>
                  <div className="text-[11px] font-bold">مرتجعات</div>
                </button>
              </div>

              {loading ? (
                <div className="py-16 text-center text-sm text-slate-500">جاري تحميل خط السير...</div>
              ) : visibleTasks.length === 0 ? (
                <div className="lux-card rounded-2xl py-14 text-center space-y-2">
                  <ClipboardList className="mx-auto h-10 w-10 text-slate-600" />
                  <div className="text-sm font-bold text-slate-400">لا توجد شحنات في هذه القائمة</div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {visibleTasks.map((s) => {
                    const isBusy = busyId === s.id;
                    return (
                      <div key={s.id} className="lux-card rounded-2xl p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono text-[11px] font-extrabold text-amber-300">{s.tracking_number}</div>
                            <h3 className="text-base font-extrabold text-white">{s.recipient_name}</h3>
                            <div className="text-[11px] text-slate-400">من: {s.merchant_store}</div>
                          </div>
                          <div className="text-left">
                            <StatusBadge status={displayStatus(s)} />
                            <div className="mt-1.5 rounded-lg border border-amber-400/30 bg-amber-400/15 px-2 py-0.5 text-xs font-black text-amber-300 tabular-nums">
                              {s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : 'مدفوع مسبقاً'}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-start gap-2 rounded-xl border border-white/8 bg-white/[0.03] p-2.5 text-xs text-slate-300">
                          <MapPin className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                          <div>
                            <span className="font-bold text-white">{s.zone_name} — {s.recipient_city}</span>
                            <div className="text-slate-400 mt-0.5">{s.recipient_address}</div>
                            <div className="text-[11px] text-slate-400 mt-1">
                              المحتوى: <strong className="text-slate-200">{s.item_description}</strong>
                            </div>
                          </div>
                        </div>

                        {s.notes && (
                          <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/20 bg-amber-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
                            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                            {s.notes}
                          </div>
                        )}

                        <div className="grid grid-cols-3 gap-2">
                          <a href={`tel:${s.recipient_phone}`} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-400/30 bg-teal-400/10 py-2 text-xs font-bold text-teal-300">
                            <Phone className="h-3.5 w-3.5" />
                            اتصال
                          </a>
                          <a href={buildWhatsAppLink(s)} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/30 bg-emerald-400/10 py-2 text-xs font-bold text-emerald-300">
                            <MessageCircle className="h-3.5 w-3.5" />
                            واتساب
                          </a>
                          <a href={buildMapsLink(s)} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-sky-400/10 py-2 text-xs font-bold text-sky-300">
                            <Navigation className="h-3.5 w-3.5" />
                            الخريطة
                          </a>
                        </div>

                        {activeStatuses.includes(s.status) && (
                          <div className="space-y-2 border-t border-white/8 pt-2.5">
                            {s.status === 'pending' && (
                              <button disabled={isBusy} onClick={() => updateShipmentStatus(s, 'picked_up', 'تم استلام الشحنة من التاجر')} className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-500 py-2.5 text-xs font-extrabold text-slate-950 cursor-pointer">
                                <PackageCheck className="h-4 w-4" />
                                تأكيد الاستلام من التاجر
                              </button>
                            )}
                            {s.status === 'picked_up' && (
                              <button disabled={isBusy} onClick={() => updateShipmentStatus(s, 'out_for_delivery', 'خرج المندوب للتوصيل')} className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2.5 text-xs font-extrabold text-slate-950 cursor-pointer">
                                <Truck className="h-4 w-4" />
                                بدء التوصيل للعميل
                              </button>
                            )}
                            <div className="grid grid-cols-3 gap-2">
                              <button
                                disabled={isBusy}
                                onClick={() => {
                                  setDeliverTarget(s);
                                  setSignatureData('');
                                  setDeliverNote('');
                                }}
                                className="lux-btn-teal inline-flex items-center justify-center gap-1 rounded-xl py-2.5 text-xs cursor-pointer"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                تسليم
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
                                  setReasonModal({ shipment: s, status: 'returned', reason: null });
                                  setReasonText('');
                                }}
                                className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-500/35 bg-rose-500/15 py-2.5 text-xs font-bold text-rose-300 cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                مرتجع
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'scan' && (
            <div className="space-y-4">
              <div className="lux-card rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-extrabold text-white">ماسح الباركود السريع</h2>
                    <p className="text-xs text-slate-400">امسح البوليصة بالكاميرا أو القارئ للاستلام أو التسليم الفوري</p>
                  </div>
                  <button
                    onClick={cameraOn ? stopCamera : startCamera}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer ${
                      cameraOn ? 'bg-rose-500 text-white' : 'lux-btn-gold'
                    }`}
                  >
                    {cameraOn ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
                    {cameraOn ? 'إيقاف' : 'فتح الكاميرا'}
                  </button>
                </div>

                {cameraOn && (
                  <div className="relative overflow-hidden rounded-2xl bg-black aspect-video border border-white/10">
                    <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
                    <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-amber-400/80">
                      <div className="absolute inset-x-4 top-1/2 h-0.5 bg-teal-400 animate-pulse" />
                    </div>
                  </div>
                )}

                {cameraMsg && (
                  <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">{cameraMsg}</div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    lookupByBarcode();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    placeholder="امسح أو اكتب رقم الباركود..."
                    value={scanInput}
                    onChange={(e) => setScanInput(e.target.value)}
                    className="lux-input flex-1 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold"
                  />
                  <button type="submit" className="lux-btn-teal rounded-xl px-4 py-2.5 text-xs cursor-pointer">
                    بحث
                  </button>
                </form>

                {scanError && <div className="rounded-xl bg-rose-500/15 p-3 text-xs font-bold text-rose-300">{scanError}</div>}
              </div>

              {scannedShipment && (
                <div className="lux-card rounded-2xl border-amber-400/50 p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-mono text-xs font-black text-amber-300">{scannedShipment.tracking_number}</div>
                      <h3 className="text-base font-extrabold text-white">{scannedShipment.recipient_name}</h3>
                      <div className="text-xs text-slate-400">{scannedShipment.zone_name} — {scannedShipment.recipient_city}</div>
                    </div>
                    <StatusBadge status={displayStatus(scannedShipment)} />
                  </div>
                  <div className="rounded-xl bg-white/[0.03] border border-white/8 p-3 text-xs space-y-1 text-slate-300">
                    <div>التاجر: <strong className="text-white">{scannedShipment.merchant_store}</strong></div>
                    <div>العنوان: {scannedShipment.recipient_address}</div>
                    <div>
                      التحصيل:{' '}
                      <strong className="text-amber-300">
                        {scannedShipment.payment_type === 'cod' ? formatCurrency(scannedShipment.cod_amount) : 'مدفوع مسبقاً'}
                      </strong>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => updateShipmentStatus(scannedShipment, 'picked_up', 'تم مسح الباركود واستلام الشحنة')} className="rounded-xl bg-sky-500 py-2.5 text-xs font-extrabold text-slate-950 cursor-pointer">
                      استلام من التاجر
                    </button>
                    <button onClick={() => updateShipmentStatus(scannedShipment, 'out_for_delivery', 'تم مسح الباركود وبدء التوصيل')} className="lux-btn-gold rounded-xl py-2.5 text-xs cursor-pointer">
                      خارج للتوصيل
                    </button>
                    <button
                      onClick={() => {
                        setDeliverTarget(scannedShipment);
                        setSignatureData('');
                        setDeliverNote('');
                      }}
                      className="col-span-2 lux-btn-teal rounded-xl py-3 text-xs cursor-pointer"
                    >
                      تأكيد التسليم وتحصيل COD + توقيع العميل
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'wallet' && (
            <div className="space-y-4">
              <div className="lux-card rounded-2xl border-amber-400/30 p-5 space-y-3">
                <div className="text-xs text-amber-300 font-bold">العهدة النقدية الحالية (مطلوب توريدها)</div>
                <div className="text-3xl font-black text-white tabular-nums">
                  {formatCurrency(finance.stats.cash_in_hand || 0)}
                </div>
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-white/10 text-xs">
                  <div>
                    <div className="text-slate-400">عمولات قيد الصرف</div>
                    <div className="mt-0.5 text-base font-extrabold text-teal-300 tabular-nums">
                      {formatCurrency(finance.stats.pending_commission || 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">عمولات مصروفة</div>
                    <div className="mt-0.5 text-base font-extrabold text-white tabular-nums">
                      {formatCurrency(finance.stats.earned_commission || 0)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="lux-card rounded-2xl overflow-hidden">
                <div className="border-b border-white/10 px-4 py-3 text-sm font-extrabold text-white">سجل توريدات العهدة</div>
                <div className="divide-y divide-white/[0.06]">
                  {finance.settlements.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500">لا توجد توريدات سابقة بعد</div>
                  ) : (
                    finance.settlements.map((st) => (
                      <div key={st.id} className="flex items-center justify-between px-4 py-3 text-xs">
                        <div>
                          <div className="font-mono font-bold text-amber-300">{st.reference_no}</div>
                          <div className="text-slate-400">{st.shipments_count} شحنات • {formatDateTime(st.created_at)}</div>
                        </div>
                        <div className="text-left">
                          <div className="font-extrabold text-teal-300 tabular-nums">{formatCurrency(st.net_amount)}</div>
                          <div className="text-[11px] text-slate-500">عمولتك: {formatCurrency(st.total_commissions)}</div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="space-y-4">
              <div className="lux-card rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-400/15 text-amber-300 font-black text-lg">
                    {user.name?.slice(0, 1)}
                  </div>
                  <div>
                    <div className="text-base font-extrabold text-white">{user.name}</div>
                    <div className="text-xs text-slate-400" dir="ltr">{user.email}</div>
                  </div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/8 p-3 text-xs text-slate-400 space-y-1">
                  <div>رقم الهاتف: <strong className="text-white">{user.phone || '—'}</strong></div>
                  <div>الصلاحية: <strong className="text-teal-300">مندوب توصيل ميداني</strong></div>
                </div>
              </div>

              <div className="lux-card rounded-2xl border-teal-400/25 p-5 space-y-3">
                <div className="flex items-center gap-2 text-sm font-extrabold text-teal-300">
                  <Smartphone className="h-5 w-5" />
                  تثبيت تطبيق A&A للشحن على الهاتف
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  يمكن تثبيت هذه الواجهة كتطبيق مستقل على شاشة الهاتف:
                  <br />• أندرويد (Chrome): القائمة ⋮ ← "تثبيت التطبيق / إضافة إلى الشاشة الرئيسية".
                  <br />• آيفون (Safari): زر المشاركة ← "إضافة إلى الشاشة الرئيسية".
                </p>
                <InstallAppButton />
              </div>

              <div className="space-y-2">
                {onSwitchToDesktop && (
                  <button onClick={onSwitchToDesktop} className="w-full rounded-xl border border-white/15 bg-white/5 py-3 text-xs font-bold text-slate-200 cursor-pointer">
                    التبديل إلى وضع الشاشة الكاملة
                  </button>
                )}
                <button onClick={onLogout} className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/15 py-3 text-xs font-extrabold text-rose-300 cursor-pointer">
                  <LogOut className="h-4 w-4" />
                  تسجيل الخروج
                </button>
              </div>
            </div>
          )}
        </main>

        {/* Bottom Dark Glass Navigation (with iPhone safe-area support) */}
        <nav className="fixed bottom-0 left-1/2 z-30 w-full max-w-lg -translate-x-1/2 border-t border-white/10 bg-[#0d111b]/95 backdrop-blur-xl px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
          <div className="grid grid-cols-4 gap-1">
            {[
              { id: 'tasks', label: 'خط السير', icon: ClipboardList, badge: activeCount },
              { id: 'scan', label: 'باركود', icon: ScanBarcode },
              { id: 'wallet', label: 'العهدة', icon: Wallet },
              { id: 'profile', label: 'حسابي', icon: User },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold transition cursor-pointer ${
                    active ? 'bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950' : 'text-slate-400 hover:bg-white/5'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{item.label}</span>
                  {item.badge > 0 && (
                    <span className="absolute top-1 right-4 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Delivery Confirmation Modal */}
        {deliverTarget && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 backdrop-blur-xs">
            <div className="lux-card w-full max-w-md rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-extrabold text-white">تأكيد تسليم الشحنة</h3>
                  <div className="font-mono text-xs text-amber-300">{deliverTarget.tracking_number}</div>
                </div>
                <button onClick={() => setDeliverTarget(null)} className="rounded-lg p-1 text-slate-400">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-xl border border-teal-400/30 bg-teal-400/10 p-3.5 text-center">
                <div className="text-xs font-bold text-teal-200">
                  {deliverTarget.payment_type === 'cod'
                    ? 'تأكد من تحصيل المبلغ التالي نقداً من العميل:'
                    : 'هذه الشحنة مدفوعة مسبقاً (لا يوجد تحصيل نقدي)'}
                </div>
                {deliverTarget.payment_type === 'cod' && (
                  <div className="mt-1 text-2xl font-black text-amber-300 tabular-nums">
                    {formatCurrency(deliverTarget.cod_amount)}
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-white p-3 text-slate-900">
                <SignaturePad onChange={setSignatureData} />
              </div>

              <input
                type="text"
                placeholder="ملاحظة التسليم (مثلاً: استلمها المستلم بنفسه)"
                value={deliverNote}
                onChange={(e) => setDeliverNote(e.target.value)}
                className="lux-input w-full rounded-xl px-3.5 py-2 text-xs"
              />

              <div className="flex gap-2">
                <button onClick={() => setDeliverTarget(null)} className="flex-1 rounded-xl border border-white/15 py-2.5 text-xs font-bold text-slate-300 cursor-pointer">
                  إلغاء
                </button>
                <button
                  disabled={busyId === deliverTarget.id}
                  onClick={async () => {
                    const target = deliverTarget;
                    setDeliverTarget(null);
                    await updateShipmentStatus(target, 'delivered', deliverNote, signatureData);
                  }}
                  className="flex-2 lux-btn-teal rounded-xl py-2.5 text-xs cursor-pointer"
                >
                  اعتماد التسليم والتحصيل
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Postpone / Return Modal */}
        {reasonModal && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 backdrop-blur-xs">
            <div className="lux-card w-full max-w-md rounded-2xl p-5 space-y-4">
              <h3 className="text-base font-extrabold text-white">
                {reasonModal.status === 'postponed' ? 'تأجيل الشحنة' : 'تسجيل الشحنة كمرتجع'}
              </h3>
              {reasonModal.status === 'returned' && (
                <div className="space-y-2" role="radiogroup" aria-label="سبب المرتجع">
                  <div className="text-xs font-bold text-slate-300">سبب المرتجع</div>
                  {RETURN_CHOICES.map((c) => {
                    const on = reasonModal.reason === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setReasonModal({ ...reasonModal, reason: c.id })}
                        className={`w-full rounded-xl border p-3 text-right cursor-pointer ${
                          on ? 'border-amber-400 bg-amber-400/15' : 'border-white/10 bg-white/[0.03] hover:bg-white/5'
                        }`}
                      >
                        <div className={`text-sm font-extrabold ${on ? 'text-amber-300' : 'text-white'}`}>{c.label}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">{c.hint}</div>
                      </button>
                    );
                  })}
                  {reasonModal.reason === 'paid_shipping' && (
                    <div className="rounded-xl border border-teal-400/30 bg-teal-400/10 p-3 text-sm font-bold text-teal-200">
                      حصّل من العميل: {formatCurrency(reasonModal.shipment.shipping_fee)} (مصاريف الشحن)، وهتتضاف لعهدتك.
                    </div>
                  )}
                </div>
              )}
              <textarea
                rows={reasonModal.status === 'returned' ? 2 : 3}
                value={reasonText}
                placeholder={reasonModal.status === 'returned' ? 'ملاحظات (اختياري)' : ''}
                onChange={(e) => setReasonText(e.target.value)}
                className="lux-input w-full rounded-xl p-3 text-sm"
              />
              <div className="flex gap-2">
                <button onClick={() => setReasonModal(null)} className="flex-1 rounded-xl border border-white/15 py-2.5 text-xs font-bold text-slate-300 cursor-pointer">
                  إلغاء
                </button>
                <button
                  disabled={reasonModal.status === 'returned' && !reasonModal.reason}
                  onClick={async () => {
                    const target = reasonModal;
                    setReasonModal(null);
                    await updateShipmentStatus(target.shipment, target.status, reasonText, '', target.reason);
                  }}
                  className="flex-1 lux-btn-gold rounded-xl py-2.5 text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  تأكيد
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
