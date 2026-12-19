import React, { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

// Shows "install app" for the merchant/courier PWA; hidden once the app runs installed.
export default function InstallAppButton({ compact = false, className = '' }) {
  const [prompt, setPrompt] = useState(() => window.__installPrompt || null);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const sync = () => setPrompt(window.__installPrompt || null);
    window.addEventListener('installprompt-change', sync);
    return () => window.removeEventListener('installprompt-change', sync);
  }, []);

  if (isStandalone()) return null;

  async function install() {
    if (!prompt) return setHelp(true);
    prompt.prompt();
    await prompt.userChoice;
    window.__installPrompt = null;
    setPrompt(null);
  }

  return (
    <>
      <button
        type="button"
        onClick={install}
        title="تثبيت التطبيق"
        className={
          compact
            ? `inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-400/15 px-3 py-2 text-xs font-extrabold text-teal-300 hover:bg-teal-400/25 cursor-pointer ${className}`
            : `lux-btn-teal inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs cursor-pointer ${className}`
        }
      >
        <Download className="h-4 w-4" />
        {compact ? 'تثبيت' : 'تثبيت التطبيق على الهاتف'}
      </button>

      {help && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 sm:items-center" onClick={() => setHelp(false)}>
          <div className="lux-card w-full max-w-sm space-y-3 rounded-2xl p-5 text-right" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">تثبيت التطبيق على الهاتف</h3>
              <button onClick={() => setHelp(false)} className="rounded-lg p-1 text-slate-400 hover:bg-white/10 cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            {isIos() ? (
              <ol className="list-decimal space-y-1.5 pr-5 text-sm text-slate-300">
                <li>افتح الرابط من متصفح <strong className="text-white">Safari</strong></li>
                <li>اضغط زر المشاركة <strong className="text-white">⬆️</strong> أسفل الشاشة</li>
                <li>اختر <strong className="text-white">"إضافة إلى الشاشة الرئيسية"</strong></li>
                <li>اضغط <strong className="text-white">"إضافة"</strong></li>
              </ol>
            ) : (
              <ol className="list-decimal space-y-1.5 pr-5 text-sm text-slate-300">
                <li>افتح الرابط من متصفح <strong className="text-white">Chrome</strong></li>
                <li>اضغط القائمة <strong className="text-white">⋮</strong> أعلى الشاشة</li>
                <li>اختر <strong className="text-white">"تثبيت التطبيق"</strong> أو "إضافة إلى الشاشة الرئيسية"</li>
              </ol>
            )}
          </div>
        </div>
      )}
    </>
  );
}
