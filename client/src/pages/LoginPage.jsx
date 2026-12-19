import React, { useState } from 'react';
import { Zap, Store, Truck, Search, Lock, Mail, Sparkles, ShieldCheck } from 'lucide-react';
import { apiRequest, setToken } from '../lib/api';
import InstallAppButton from '../components/InstallAppButton';

const PORTAL_CONFIG = {
  admin: {
    badge: 'لوحة إدارة الشركة',
    title: 'A&A للشحن',
    subtitle: 'تسجيل دخول الإدارة والعمليات',
    icon: Zap,
    accentBox: 'from-amber-400 to-amber-500 text-slate-950',
  },
  merchant: {
    badge: 'تطبيق التجار والمتاجر',
    title: 'A&A للتاجر',
    subtitle: 'إصدار البوالص، استيراد إكسل، ومتابعة التحصيل',
    icon: Store,
    accentBox: 'from-teal-400 to-teal-500 text-slate-950',
  },
  courier: {
    badge: 'تطبيق المناديب الميداني',
    title: 'A&A للمناديب',
    subtitle: 'خط السير، مسح الباركود، وتحصيل COD',
    icon: Truck,
    accentBox: 'from-amber-400 to-amber-500 text-slate-950',
  },
};

export default function LoginPage({ portalMode = 'admin', onLogin, onOpenPublicTrack }) {
  const cfg = PORTAL_CONFIG[portalMode] || PORTAL_CONFIG.admin;
  const PortalIcon = cfg.icon;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [challenge, setChallenge] = useState(null); // set when the password was right and an authenticator code is needed
  const [code, setCode] = useState('');

  async function submitCode(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/2fa/verify', { method: 'POST', portal: portalMode, body: { challenge, code } });
      setToken(data.token, portalMode);
      onLogin(data.user);
    } catch (err) {
      if (err.data?.code === 'CHALLENGE_EXPIRED') {
        setChallenge(null);
        setCode('');
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function doLogin(targetEmail, targetPassword) {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        portal: portalMode,
        body: { email: targetEmail, password: targetPassword },
      });
      if (data.two_factor_required) {
        if (portalMode !== 'admin') throw new Error(portalMode === 'courier' ? 'هذا التطبيق مخصص لحسابات المناديب فقط' : 'هذا التطبيق مخصص لحسابات التجار فقط');
        setChallenge(data.challenge);
        setCode('');
        return;
      }
      if (portalMode === 'courier' && data.user.role !== 'courier') {
        throw new Error('هذا التطبيق مخصص لحسابات المناديب فقط');
      }
      if (portalMode === 'merchant' && data.user.role !== 'merchant') {
        throw new Error('هذا التطبيق مخصص لحسابات التجار فقط');
      }
      if (portalMode === 'admin' && data.user.role !== 'admin') {
        throw new Error('لوحة الإدارة مخصصة لحسابات المديرين فقط');
      }
      setToken(data.token, portalMode);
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

  // Dedicated Compact Mobile-App Login for /courier and /merchant
  if (portalMode === 'courier' || portalMode === 'merchant') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-[#080a0f]">
        <div className="w-full max-w-md space-y-5">
          <div className="text-center space-y-3">
            <div
              className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br ${cfg.accentBox} shadow-xl`}
            >
              <PortalIcon className="h-8 w-8" />
            </div>
            <div>
              <span className="inline-block rounded-full border border-white/15 bg-white/5 px-3 py-0.5 text-[11px] font-bold text-amber-300">
                {cfg.badge}
              </span>
              <h1 className="mt-2 text-2xl font-black text-white">{cfg.title}</h1>
              <p className="mt-1 text-xs text-slate-400">{cfg.subtitle}</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="lux-card rounded-3xl p-6 space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-bold text-rose-300">
                {error}
              </div>
            )}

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

            <button
              type="submit"
              disabled={loading}
              className={`${portalMode === 'merchant' ? 'lux-btn-teal' : 'lux-btn-gold'} w-full rounded-xl py-3 text-sm transition disabled:opacity-50 cursor-pointer`}
            >
              {loading ? 'جاري الدخول...' : `دخول إلى ${cfg.title}`}
            </button>
          </form>

          <InstallAppButton />

          <div className="flex items-center justify-center gap-4 text-xs text-slate-400">
            <button onClick={onOpenPublicTrack} className="hover:text-white cursor-pointer">
              تتبع شحنة
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Main Admin / Hub Login Screen
  return (
    <div className="min-h-screen flex flex-col justify-between p-4 sm:p-8 relative overflow-hidden">
      <div className="pointer-events-none fixed -top-32 right-1/4 h-96 w-96 rounded-full bg-amber-400/10 blur-[120px]" />
      <div className="pointer-events-none fixed bottom-0 left-1/4 h-96 w-96 rounded-full bg-teal-400/10 blur-[120px]" />

      {/* Top Mini Bar */}
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-lg shadow-amber-500/25">
            <Zap className="h-6 w-6 fill-current" />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tight text-white">A&A للشحن</h1>
            <p className="text-[11px] text-teal-400 font-semibold">منظومة الشحن الذكي وتحصيل COD</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onOpenPublicTrack}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            <Search className="h-4 w-4" />
            تتبع شحنة
          </button>
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="relative z-10 mx-auto my-8 grid w-full max-w-6xl grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-4 py-1.5 text-xs font-bold text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            3 تطبيقات متصلة في منصة واحدة
          </div>

          <h2 className="text-3xl sm:text-5xl font-black leading-tight text-white">
            تحكّم كامل في{' '}
            <span className="bg-gradient-to-l from-amber-300 via-amber-400 to-teal-300 bg-clip-text text-transparent">
              A&A للشحن
            </span>{' '}
            من شاشة واحدة
          </h2>

          <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-xl">
            لوحة إدارة متكاملة للشركة، تطبيق مستقل للتجار، وتطبيق ميداني مستقل للمناديب — متصلة جميعها لحظياً بقاعدة بيانات واحدة.
          </p>
        </div>

        {/* Admin Auth Card */}
        <div className="lg:col-span-5 space-y-4">
          {challenge ? (
          <form onSubmit={submitCode} className="lux-card rounded-3xl p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-teal-400/30 bg-teal-400/15 text-teal-300">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-xl font-black text-white">كود التأكيد</h3>
                <p className="mt-0.5 text-xs text-slate-400">افتح تطبيق المصادقة على موبايلك واكتب الكود المكوّن من 6 أرقام</p>
              </div>
            </div>
            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-3 text-xs font-bold text-rose-300">{error}</div>
            )}
            <input
              autoFocus
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={9}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="000000"
              className="lux-input w-full rounded-xl px-3.5 py-3 text-center font-mono text-2xl tracking-[0.4em]"
              dir="ltr"
            />
            <button type="submit" disabled={loading} className="lux-btn-gold w-full rounded-xl py-3 text-sm cursor-pointer">
              {loading ? 'جاري التحقق...' : 'تأكيد الدخول'}
            </button>
            <p className="text-[11px] leading-relaxed text-slate-500">
              موبايلك مش معاك؟ اكتب واحد من الأكواد الاحتياطية (زي ABCD-EFGH) بدل الكود.
            </p>
            <button
              type="button"
              onClick={() => {
                setChallenge(null);
                setError('');
              }}
              className="w-full text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
            >
              رجوع
            </button>
          </form>
          ) : (
          <form onSubmit={handleSubmit} className="lux-card rounded-3xl p-6 sm:p-7 space-y-5">
            <div>
              <h3 className="text-xl font-black text-white">دخول لوحة الإدارة</h3>
              <p className="mt-1 text-xs text-slate-400">أدخل بيانات حساب الإدارة</p>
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
              {loading ? 'جاري التحقق...' : 'دخول إلى لوحة الإدارة'}
            </button>
          </form>
          )}
        </div>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-6xl text-center text-xs text-slate-500">
        A&A للشحن • جميع الحقوق محفوظة
      </div>
    </div>
  );
}
