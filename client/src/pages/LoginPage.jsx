import React, { useState } from 'react';
import { Zap, Shield, Store, Truck, Search, ArrowLeft, Lock, Mail, Sparkles } from 'lucide-react';
import { apiRequest, setToken } from '../lib/api';

const DEMO_ACCOUNTS = [
  {
    role: 'admin',
    title: 'مدير النظام',
    subtitle: 'التحكم الكامل، الإكسل، الباركود، والمالية',
    email: 'admin@barq.eg',
    icon: Shield,
    accent: 'bg-amber-400/15 text-amber-300 border-amber-400/30',
  },
  {
    role: 'merchant',
    title: 'تاجر (نون ستور)',
    subtitle: 'رفع شحنات، طباعة بوالص، ومحفظة التاجر',
    email: 'merchant@barq.eg',
    icon: Store,
    accent: 'bg-teal-400/15 text-teal-300 border-teal-400/30',
  },
  {
    role: 'courier',
    title: 'تطبيق المندوب',
    subtitle: 'واجهة الموبايل، مسح باركود، وتوقيع العميل',
    email: 'courier@barq.eg',
    icon: Truck,
    accent: 'bg-sky-400/15 text-sky-300 border-sky-400/30',
  },
];

export default function LoginPage({ onLogin, onOpenPublicTrack }) {
  const [email, setEmail] = useState('admin@barq.eg');
  const [password, setPassword] = useState('123456');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function doLogin(targetEmail, targetPassword) {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { email: targetEmail, password: targetPassword },
      });
      setToken(data.token);
      onLogin(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    doLogin(email, password);
  }

  return (
    <div className="min-h-screen flex flex-col justify-between p-4 sm:p-8 relative overflow-hidden">
      {/* Ambient luxury glow */}
      <div className="pointer-events-none fixed -top-32 right-1/4 h-96 w-96 rounded-full bg-amber-400/10 blur-[120px]" />
      <div className="pointer-events-none fixed bottom-0 left-1/4 h-96 w-96 rounded-full bg-teal-400/10 blur-[120px]" />

      {/* Top Mini Bar */}
      <div className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-lg shadow-amber-500/25">
            <Zap className="h-6 w-6 fill-current" />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">محروس إكسبرس</h1>
            <p className="text-[11px] text-teal-400 font-semibold">منظومة الشحن الذكي وتحصيل COD</p>
          </div>
        </div>
        <button
          onClick={onOpenPublicTrack}
          className="inline-flex items-center gap-2 rounded-xl border border-teal-400/30 bg-teal-400/10 px-4 py-2 text-xs font-bold text-teal-300 hover:bg-teal-400/20 transition cursor-pointer"
        >
          <Search className="h-4 w-4" />
          تتبع شحنة برقم البوليصة
        </button>
      </div>

      {/* Main Split Grid */}
      <div className="relative z-10 mx-auto my-8 grid w-full max-w-6xl grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Hero Column */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-4 py-1.5 text-xs font-bold text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            الجيل الجديد من إدارة شركات الشحن السريع
          </div>

          <h2 className="text-3xl sm:text-5xl font-black leading-tight text-white">
            تحكّم كامل في{' '}
            <span className="bg-gradient-to-l from-amber-300 via-amber-400 to-teal-300 bg-clip-text text-transparent">
              محروس إكسبرس
            </span>{' '}
            من شاشة واحدة
          </h2>

          <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-xl">
            استيراد فوري من شيتات الإكسل، باركود Code-128B قابل للمسح الضوئي، تطبيق ميداني متكامل للمناديب بتوقيع العميل، ومحاسبة دقيقة لتحصيلات الدفع عند الاستلام.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
            {[
              { title: 'استيراد Excel جماعي', desc: 'رفع مئات الشحنات وطباعة بوالصها بضغطة واحدة', tone: 'text-amber-300' },
              { title: 'باركود Code-128B', desc: 'تخصيص كامل لصيغة البوليصة وقراءة فورية بالسكانر', tone: 'text-teal-300' },
              { title: 'تطبيق المناديب PWA', desc: 'كاميرا باركود، واتساب، خرائط، وتوقيع إلكتروني', tone: 'text-sky-300' },
            ].map((f) => (
              <div key={f.title} className="lux-card rounded-2xl p-4 space-y-1.5">
                <div className={`text-sm font-extrabold ${f.tone}`}>{f.title}</div>
                <div className="text-xs text-slate-400 leading-relaxed">{f.desc}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Auth Card Column */}
        <div className="lg:col-span-5 space-y-4">
          <form onSubmit={handleSubmit} className="lux-card rounded-3xl p-6 sm:p-7 space-y-5">
            <div>
              <h3 className="text-xl font-black text-white">تسجيل الدخول</h3>
              <p className="mt-1 text-xs text-slate-400">أدخل بياناتك أو اختر أحد الحسابات التجريبية بالأسفل</p>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-bold text-rose-300">
                {error}
              </div>
            )}

            <div className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-300">البريد الإلكتروني</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="lux-input w-full rounded-xl pr-10 pl-3.5 py-2.5 text-sm"
                    dir="ltr"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-300">كلمة المرور</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="lux-input w-full rounded-xl pr-10 pl-3.5 py-2.5 text-sm"
                    dir="ltr"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="lux-btn-gold w-full rounded-xl py-3 text-sm transition disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'جاري التحقق...' : 'دخول إلى المنصة'}
            </button>

            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400">
                <span>دخول سريع للتجربة</span>
                <span className="font-mono text-amber-400/80">123456</span>
              </div>
              <div className="space-y-2">
                {DEMO_ACCOUNTS.map((acc) => {
                  const Icon = acc.icon;
                  return (
                    <button
                      key={acc.role}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        setEmail(acc.email);
                        setPassword('123456');
                        doLogin(acc.email, '123456');
                      }}
                      className="flex w-full items-center gap-3 rounded-xl border border-white/8 bg-white/[0.03] p-2.5 text-right hover:border-amber-400/40 hover:bg-white/[0.06] transition cursor-pointer"
                    >
                      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${acc.accent}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-white">{acc.title}</div>
                        <div className="text-[11px] text-slate-400 truncate">{acc.subtitle}</div>
                      </div>
                      <ArrowLeft className="h-4 w-4 text-slate-500" />
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        </div>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-6xl text-center text-xs text-slate-500">
        محروس إكسبرس للشحن السريع • جميع الحقوق محفوظة
      </div>
    </div>
  );
}
