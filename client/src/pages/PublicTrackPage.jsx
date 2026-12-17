import React, { useEffect, useState } from 'react';
import {
  Search,
  Zap,
  Package,
  Truck,
  CheckCircle2,
  MapPin,
  Clock,
  Store,
  ArrowRight,
  Building2,
  PackageCheck,
} from 'lucide-react';
import { apiRequest, formatCurrency, formatDateTime } from '../lib/api';
import StatusBadge from '../components/StatusBadge';

const STEPS = [
  { key: 'pending', label: 'تم تسجيل الشحنة', icon: Package },
  { key: 'picked_up', label: 'تم الاستلام من التاجر', icon: PackageCheck },
  { key: 'in_hub', label: 'في مركز الفرز', icon: Building2 },
  { key: 'out_for_delivery', label: 'خرجت مع المندوب', icon: Truck },
  { key: 'delivered', label: 'تم التسليم', icon: CheckCircle2 },
];

export default function PublicTrackPage({ onBack, initialTracking = '', isLoggedIn }) {
  const [query, setQuery] = useState(initialTracking);
  const [shipment, setShipment] = useState(null);
  const [samples, setSamples] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/api/public/sample-trackings')
      .then((res) => setSamples(res.samples || []))
      .catch(() => {});
  }, []);

  async function searchTracking(code) {
    const clean = String(code || query).trim();
    if (!clean) return;
    setQuery(clean);
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(`/api/public/track/${encodeURIComponent(clean)}`);
      setShipment(res.shipment);
    } catch (err) {
      setShipment(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialTracking) searchTracking(initialTracking);
  }, [initialTracking]);

  const activeStepIndex = (() => {
    if (!shipment) return -1;
    const idx = STEPS.findIndex((st) => st.key === shipment.status);
    if (idx >= 0) return idx;
    if (shipment.status === 'postponed' || shipment.status === 'returned') return 3;
    return 0;
  })();

  return (
    <div className="min-h-screen">
      <header className="border-b border-white/10 bg-[#0b0e17]/85 backdrop-blur-xl sticky top-0 z-20">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-lg shadow-amber-500/20">
              <Zap className="h-5 w-5 fill-current" />
            </div>
            <div>
              <div className="text-lg font-black text-white">محروس إكسبرس</div>
              <div className="text-[11px] text-teal-400 font-semibold">تتبع الشحنات المباشر</div>
            </div>
          </div>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 transition cursor-pointer"
          >
            <ArrowRight className="h-4 w-4 text-amber-400" />
            {isLoggedIn ? 'العودة للوحة التحكم' : 'تسجيل الدخول'}
          </button>
        </div>
      </header>

      <section className="pt-12 pb-10 px-4">
        <div className="mx-auto max-w-3xl text-center space-y-5">
          <h1 className="text-3xl sm:text-5xl font-black text-white">
            تتبّع شحنتك{' '}
            <span className="bg-gradient-to-l from-amber-300 to-teal-300 bg-clip-text text-transparent">
              لحظة بلحظة
            </span>
          </h1>
          <p className="text-sm text-slate-400">
            أدخل رقم بوليصة الشحن لمعرفة الموقع الحالي وخط سير التوصيل الفوري
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              searchTracking();
            }}
            className="lux-card mx-auto flex max-w-xl flex-col sm:flex-row gap-2.5 rounded-2xl p-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="أدخل رقم التتبع مثال: BRQ-2026-104509"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="lux-input w-full rounded-xl pr-11 pl-4 py-3 text-sm font-mono font-bold"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="lux-btn-gold rounded-xl px-6 py-3 text-sm disabled:opacity-50 transition cursor-pointer"
            >
              {loading ? 'جاري البحث...' : 'تتبع الآن'}
            </button>
          </form>

          {samples.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs">
              <span className="text-slate-500">أرقام للتجربة:</span>
              {samples.map((sp) => (
                <button
                  key={sp.tracking_number}
                  type="button"
                  onClick={() => searchTracking(sp.tracking_number)}
                  className="rounded-lg border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-300 hover:bg-amber-400/20 cursor-pointer"
                >
                  {sp.tracking_number}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <main className="mx-auto max-w-4xl px-4 pb-16">
        {error && (
          <div className="lux-card rounded-2xl border-rose-500/30 p-6 text-center">
            <div className="text-base font-bold text-rose-300">{error}</div>
            <p className="mt-1 text-xs text-slate-400">تأكد من رقم التتبع أو اضغط على أحد الأرقام التجريبية بالأعلى</p>
          </div>
        )}

        {shipment && (
          <div className="space-y-5">
            <div className="lux-card rounded-3xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
                <div>
                  <div className="text-xs text-slate-400">رقم بوليصة الشحن</div>
                  <div className="mt-0.5 font-mono text-xl font-black text-amber-300">
                    {shipment.tracking_number}
                  </div>
                </div>
                <StatusBadge status={shipment.status} full />
              </div>

              <div className="grid grid-cols-5 gap-2">
                {STEPS.map((step, idx) => {
                  const Icon = step.icon;
                  const done = idx <= activeStepIndex;
                  const current = idx === activeStepIndex;
                  return (
                    <div key={step.key} className="flex flex-col items-center text-center">
                      <div
                        className={`flex h-11 w-11 items-center justify-center rounded-full border-2 transition ${
                          current
                            ? 'border-amber-400 bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/30'
                            : done
                            ? 'border-teal-400 bg-teal-400/15 text-teal-300'
                            : 'border-white/10 bg-white/5 text-slate-500'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div
                        className={`mt-2 text-[11px] font-bold leading-tight ${
                          done ? 'text-white' : 'text-slate-500'
                        }`}
                      >
                        {step.label}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-2xl border border-white/8 bg-white/[0.03] p-4 text-xs">
                <div>
                  <div className="flex items-center gap-1 text-slate-400">
                    <Store className="h-3.5 w-3.5 text-teal-400" />
                    المرسل
                  </div>
                  <div className="mt-1 font-bold text-white">{shipment.merchant_store}</div>
                </div>
                <div>
                  <div className="flex items-center gap-1 text-slate-400">
                    <MapPin className="h-3.5 w-3.5 text-amber-400" />
                    الوجهة
                  </div>
                  <div className="mt-1 font-bold text-white">
                    {shipment.zone_name} — {shipment.recipient_city}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">التحصيل عند الاستلام</div>
                  <div className="mt-1 font-extrabold text-amber-300 tabular-nums">
                    {shipment.payment_type === 'cod' ? formatCurrency(shipment.cod_amount) : 'مدفوع مسبقاً'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">مدة التوصيل المتوقعة</div>
                  <div className="mt-1 font-bold text-teal-300">{shipment.estimated_days}</div>
                </div>
              </div>
            </div>

            <div className="lux-card rounded-3xl p-6">
              <div className="mb-4 flex items-center gap-2 text-base font-extrabold text-white">
                <Clock className="h-5 w-5 text-teal-400" />
                سجل تحركات الشحنة
              </div>
              <div className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:right-[11px] before:w-0.5 before:bg-white/10">
                {(shipment.events || []).map((ev, i) => (
                  <div key={ev.id} className="relative pr-8">
                    <span
                      className={`absolute right-1.5 top-1.5 h-3.5 w-3.5 rounded-full ring-4 ring-[#11151e] ${
                        i === 0 ? 'bg-amber-400' : 'bg-teal-400/50'
                      }`}
                    />
                    <div className="rounded-xl border border-white/8 bg-white/[0.03] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StatusBadge status={ev.status} />
                        <span className="text-xs text-slate-400">{formatDateTime(ev.created_at)}</span>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-white">{ev.note}</p>
                      <div className="mt-1 text-xs text-slate-400">الموقع: {ev.location}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
