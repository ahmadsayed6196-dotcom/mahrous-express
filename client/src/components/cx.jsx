import React from 'react';
import { ChevronRight, Inbox } from 'lucide-react';

// Building blocks of the light "cx" phone apps (courier, merchant). Styles live in index.css under .cx.
export function TopBar({ title, onBack, children }) {
  return (
    <header
      className="sticky top-0 z-30 flex min-h-[60px] items-center gap-2 border-b px-3"
      style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
    >
      {onBack && (
        <button onClick={onBack} aria-label="رجوع" className="cx-btn cx-btn--quiet !px-2">
          <ChevronRight className="h-6 w-6" />
        </button>
      )}
      <h1 data-focus-title tabIndex={-1} className="min-w-0 flex-1 truncate text-lg font-extrabold outline-none">
        {title}
      </h1>
      {children}
    </header>
  );
}

export function Empty({ title, text, action }) {
  return (
    <div className="cx-card flex flex-col items-center gap-2 px-6 py-10 text-center">
      <Inbox className="h-10 w-10 t-3" aria-hidden />
      <div className="text-[17px] font-extrabold">{title}</div>
      {text && <div className="text-[15px] t-2">{text}</div>}
      {action}
    </div>
  );
}

export function BottomBar({ children, width = 'max-w-lg' }) {
  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-30 mx-auto ${width} border-t px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]`}
      style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
    >
      <div className="flex flex-col gap-2">{children}</div>
    </div>
  );
}
