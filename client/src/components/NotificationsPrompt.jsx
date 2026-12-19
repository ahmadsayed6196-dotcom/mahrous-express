import React, { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { apiRequest } from '../lib/api';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

function keyToBytes(base64) {
  const b = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
}

async function subscribe() {
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await apiRequest('/api/push/key');
  const sub =
    (await reg.pushManager.getSubscription()) ||
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }));
  await apiRequest('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
}

// Called before logout (token still valid) so a shared phone stops getting this account's alerts.
export async function unsubscribePush() {
  try {
    if (!supported()) return;
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) return;
    await apiRequest('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
    await sub.unsubscribe();
  } catch {
    /* logout must not fail because of push */
  }
}

export default function NotificationsPrompt({ text }) {
  const [perm, setPerm] = useState(() => (supported() ? Notification.permission : 'unsupported'));
  const [error, setError] = useState('');

  useEffect(() => {
    if (perm === 'granted') subscribe().catch(() => {}); // re-sync this device on every visit
  }, [perm]);

  async function enable() {
    setError('');
    try {
      const p = await Notification.requestPermission();
      setPerm(p);
      if (p === 'granted') await subscribe();
    } catch {
      setError('تعذر تفعيل الإشعارات على هذا الجهاز');
    }
  }

  if (perm === 'granted') return null;

  if (perm === 'unsupported') {
    if (!isIos()) return null;
    return (
      <div className="lux-card flex items-center gap-3 rounded-2xl border-amber-400/25 p-3 text-xs text-slate-300">
        <Bell className="h-5 w-5 shrink-0 text-amber-300" />
        لاستقبال الإشعارات على الآيفون: ثبّت التطبيق على الشاشة الرئيسية أولاً، ثم افتحه من أيقونته.
      </div>
    );
  }

  if (perm === 'denied') {
    return (
      <div className="lux-card flex items-center gap-3 rounded-2xl border-rose-500/25 p-3 text-xs text-slate-300">
        <BellOff className="h-5 w-5 shrink-0 text-rose-300" />
        الإشعارات مقفولة. افتح إعدادات المتصفح ← إعدادات الموقع ← الإشعارات، واسمح بها لهذا الموقع.
      </div>
    );
  }

  return (
    <div className="lux-card flex flex-wrap items-center gap-3 rounded-2xl border-teal-400/30 p-3">
      <Bell className="h-5 w-5 shrink-0 text-teal-300" />
      <div className="min-w-0 flex-1 text-xs font-bold text-slate-200">{text}</div>
      <button onClick={enable} className="lux-btn-teal rounded-xl px-4 py-2 text-xs cursor-pointer">
        تفعيل الإشعارات
      </button>
      {error && <div className="w-full text-xs font-bold text-rose-300">{error}</div>}
    </div>
  );
}
