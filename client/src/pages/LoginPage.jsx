import React, { useState } from 'react';
import { Zap, Shield, Store, Truck, Search, ArrowLeft, Lock, Mail, Sparkles } from 'lucide-react';
import { apiRequest, setToken } from '../lib/api';

const PORTAL_CONFIG = {
  admin: {
    badge: 'لوحة إدارة الشركة',
    title: 'A&A للشحن',
    subtitle: 'تسجيل دخول الإدارة والعمليات',
    defaultEmail: 'admin@barq.eg',
    icon: Zap,
    accentBox: 'from-amber-400 to-amber-500 text-slate-950',
  },
  merchant: {
    badge: 'تطبيق التجار والمتاجر',
    title: 'A&A للتاجر',
    subtitle: 'إصدار البوالص، استيراد إكسل، ومتابعة التحصيل',
    defaultEmail: 'merchant@barq.eg',
    icon: Store,
    accentBox: 'from-teal-400 to-teal-500 text-slate-950',
  },
  courier: {
    badge: 'تطبيق المناديب الميداني',
    title: 'A&A للمناديب',
    subtitle: 'خط السير، مسح الباركود، وتحصيل COD',
    defaultEmail: 'courier@barq.eg',
    icon: Truck,
    accentBox: 'from-amber-400 to-amber-500 text-slate-950',
  },
};

export default function LoginPage({ portalMode = 'admin', onLogin, onOpenPublicTrack, onSwitchPortal }) {
  const cfg = PORTAL_CONFIG[portalMode] || PORTAL_CONFIG.admin;
  const PortalIcon = cfg.icon;

  const [email, setEmail] = useState(cfg.defaultEmail);
  const [password, setPassword] = useState('123456');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function doLogin(targetEmail, targetPassword) {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        portal: portalMode,
        body: { email: targetEmail, password: targetPassword },
      });
      if (portalMode === 'courier' && data.user.role !== 'courier') {
        throw new Error('هذا التطبيق مخصص لحسابات المناديب فقط');
      }
      if (portalMode === 'merchant' && data.user.role !== 'merchant') {
        throw new Error('هذا التطبيق مخصص لحسابات التجار فقط');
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

            <button
              type="button"
              disabled={loading}
              onClick={() => doLogin(cfg.defaultEmail, '123456')}
              className="w-full rounded-xl border border-white/12 bg-white/5 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              دخول سريع بحساب تجريبي ({cfg.defaultEmail})
            </button>
          </form>

          <div className="flex items-center justify-center gap-4 text-xs text-slate-400">
            <button onClick={() => onSwitchPortal('admin')} className="hover:text-amber-300 cursor-pointer">
              لوحة الإدارة
            </button>
            <span>•</span>
            <button
              onClick={() => onSwitchPortal(portalMode === 'courier' ? 'merchant' : 'courier')}
              className="hover:text-teal-300 cursor-pointer"
            >
              {portalMode === 'courier' ? 'تطبيق التاجر' : 'تطبيق المندوب'}
            </button>
            <span>•</span>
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
            onClick={() => onSwitchPortal('merchant')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/30 bg-teal-400/10 px-3.5 py-2 text-xs font-bold text-teal-300 hover:bg-teal-400/20 cursor-pointer"
          >
            <Store className="h-4 w-4" />
            تطبيق التاجر
          </button>
          <button
            onClick={() => onSwitchPortal('courier')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/20 cursor-pointer"
          >
            <Truck className="h-4 w-4" />
            تطبيق المندوب
          </button>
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

          {/* 3 Separate Apps Launcher Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2">
            <div className="lux-card rounded-2xl border-amber-400/30 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-amber-300">
                <Shield className="h-4 w-4" />
                لوحة الإدارة
              </div>
              <div className="text-xs text-slate-400">إدارة الشحنات، المناديب، التجار، الباركود، والمالية</div>
            </div>

            <button
              type="button"
              onClick={() => onSwitchPortal('merchant')}
              className="lux-card rounded-2xl border-teal-400/30 p-4 space-y-2 text-right hover:border-teal-400/60 transition cursor-pointer"
            >
              <div className="flex items-center justify-between text-sm font-extrabold text-teal-300">
                <span className="inline-flex items-center gap-2">
                  <Store className="h-4 w-4" />
                  تطبيق التاجر
                </span>
                <ArrowLeft className="h-4 w-4" />
              </div>
              <div className="text-xs text-slate-400">رابط مستقل (/merchant) لإضافة البوالص وملفات Excel</div>
            </button>

            <button
              type="button"
              onClick={() => onSwitchPortal('courier')}
              className="lux-card rounded-2xl border-sky-400/30 p-4 space-y-2 text-right hover:border-sky-400/60 transition cursor-pointer"
            >
              <div className="flex items-center justify-between text-sm font-extrabold text-sky-300">
                <span className="inline-flex items-center gap-2">
                  <Truck className="h-4 w-4" />
                  تطبيق المندوب
                </span>
                <ArrowLeft className="h-4 w-4" />
              </div>
              <div className="text-xs text-slate-400">رابط مستقل (/courier) للموبايل والباركود وتوقيع العميل</div>
            </button>
          </div>
        </div>

        {/* Admin Auth Card */}
        <div className="lg:col-span-5 space-y-4">
          <form onSubmit={handleSubmit} className="lux-card rounded-3xl p-6 sm:p-7 space-y-5">
            <div>
              <h3 className="text-xl font-black text-white">دخول لوحة الإدارة</h3>
              <p className="mt-1 text-xs text-slate-400">أدخل بيانات المدير أو افتح تطبيق التاجر/المندوب المستقل</p>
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

            <button
              type="button"
              disabled={loading}
              onClick={() => doLogin('admin@barq.eg', '123456')}
              className="w-full rounded-xl border border-white/12 bg-white/5 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              دخول سريع كمدير النظام (admin@barq.eg)
            </button>
          </form>
        </div>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-6xl text-center text-xs text-slate-500">
        A&A للشحن • جميع الحقوق محفوظة
      </div>
    </div>
  );
}
