import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Phone,
  MessageCircle,
  Navigation,
  Check,
  X,
  Clock,
  ScanBarcode,
  Wallet,
  User,
  ClipboardList,
  RefreshCw,
  WifiOff,
  AlertTriangle,
  Hourglass,
  Camera,
  CameraOff,
  LogOut,
  PhoneOff,
  Hand,
  Banknote,
  Inbox,
} from 'lucide-react';
import { apiRequest, formatCurrency, formatDateTime } from '../lib/api';
import SignaturePad from '../components/SignaturePad';
import InstallAppButton from '../components/InstallAppButton';
import NotificationsPrompt from '../components/NotificationsPrompt';

// Courier app: one big action per screen, outcomes recorded through a local outbox so they survive
// a dead connection, and a 10-second undo before anything is sent (couriers tapped "delivered" by mistake).
const UNDO_MS = 10000;
const WITH_ME = ['picked_up', 'in_hub', 'out_for_delivery'];
const PICKABLE = ['pending', 'picked_up', 'in_hub'];
const DONE = ['delivered', 'returned', 'cancelled'];

const RETURN_CHOICES = [
  { id: 'evaded', label: 'تهرب', hint: 'مش بيرد أو مش موجود في العنوان', Icon: PhoneOff },
  { id: 'refused', label: 'رفض', hint: 'رفض يستلم الشحنة', Icon: Hand },
  { id: 'paid_shipping', label: 'دفع شحن', hint: 'رفض الشحنة بس دفع مصاريف الشحن', Icon: Banknote },
];
const POSTPONE_CHOICES = ['العميل طلب ميعاد تاني', 'العميل مش موجود دلوقتي', 'العنوان غلط أو ناقص'];
const STATUS_TEXT = {
  pending: ['لسه مستلمتهاش', ''],
  picked_up: ['معاك', ''],
  in_hub: ['في المخزن', ''],
  out_for_delivery: ['معاك', ''],
  postponed: ['متأجلة', 'warn'],
  delivered: ['اتسلّمت', 'ok'],
  returned: ['مرتجع', 'bad'],
  cancelled: ['ملغية', ''],
};

const readJson = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};
const money = (s) => (s.payment_type === 'cod' ? formatCurrency(s.cod_amount) : 'مدفوعة');
// Arabic counting: 1 شحنة واحدة, 2 شحنتين, 3-10 شحنات, 11+ شحنة
const count = (n, one, two, few) => (n === 1 ? `${one} واحدة` : n === 2 ? two : `${n} ${n <= 10 ? few : one}`);
const ships = (n) => count(n, 'شحنة', 'شحنتين', 'شحنات');
const ops = (n) => count(n, 'عملية', 'عمليتين', 'عمليات');
const today = () => new Date().toLocaleDateString('en-CA');
const timeOf = (ms) => (ms ? new Date(ms).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' }) : '');

function whatsappLink(s) {
  const digits = String(s.recipient_phone || '').replace(/\D/g, '');
  const intl = digits.startsWith('0') ? `2${digits}` : digits;
  const text = encodeURIComponent(`أهلاً ${s.recipient_name}، أنا مندوب A&A للشحن ومعايا شحنتك من ${s.merchant_store}. ينفع أوصّلها دلوقتي؟`);
  return `https://wa.me/${intl}?text=${text}`;
}
const mapsLink = (s) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.recipient_address}, ${s.recipient_city}, ${s.zone_name}`)}`;

// ---------- pieces (top level so the 1-second countdown re-render keeps their state) ----------
function TopBar({ title, onBack, children }) {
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

function StatusPill({ s, now }) {
  if (s._wait) {
    const left = Math.ceil((s._wait.sendAt - now) / 1000);
    return (
      <span className="cx-pill cx-pill--warn">
        <Hourglass className="h-3.5 w-3.5" aria-hidden />
        {left > 0 ? `هتتبعت بعد ${left} ث` : 'مستنية النت'}
      </span>
    );
  }
  const [text, tone] = STATUS_TEXT[s.status] || [s.status, ''];
  return <span className={`cx-pill ${tone ? `cx-pill--${tone}` : ''}`}>{text}</span>;
}

function ShipCard({ s, next, now, onOpen }) {
  return (
    <button className={`cx-card ${next ? 'cx-card--strong' : ''} block p-4`} onClick={onOpen}>
      {next && <div className="mb-1 text-[13px] font-bold t-3">الجاية</div>}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`${next ? 't-title' : 'text-[17px] font-extrabold'} truncate`}>{s.recipient_name}</div>
          <div className="truncate text-[15px] t-2">
            {s.zone_name}
            {s.recipient_city && s.recipient_city !== s.zone_name ? ` — ${s.recipient_city}` : ''}
          </div>
          {next && <div className="mt-0.5 line-clamp-2 text-[15px] t-2">{s.recipient_address}</div>}
        </div>
        <div className={`t-money shrink-0 ${next ? 'text-[22px]' : 'text-[17px]'}`}>{money(s)}</div>
      </div>
      {(s._wait || !WITH_ME.includes(s.status) || s.notes) && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {(s._wait || !WITH_ME.includes(s.status)) && <StatusPill s={s} now={now} />}
          {s.notes && <span className="cx-pill">{s.notes}</span>}
        </div>
      )}
    </button>
  );
}

function Empty({ title, text, action }) {
  return (
    <div className="cx-card flex flex-col items-center gap-2 px-6 py-10 text-center">
      <Inbox className="h-10 w-10 t-3" aria-hidden />
      <div className="text-[17px] font-extrabold">{title}</div>
      {text && <div className="text-[15px] t-2">{text}</div>}
      {action}
    </div>
  );
}

function BottomBar({ children }) {
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]"
      style={{ background: 'var(--surface)', borderColor: 'var(--line)' }}
    >
      <div className="flex flex-col gap-2">{children}</div>
    </div>
  );
}

function DeliverScreen({ s, back, done }) {
  const [sig, setSig] = useState('');
  const cod = s.payment_type === 'cod';
  return (
    <>
      <TopBar title="تأكيد التسليم" onBack={back} />
      <main className="space-y-3 px-4 pt-6 pb-48 text-center">
        <div className="text-[17px] font-bold">{cod ? `استلمت من ${s.recipient_name}` : `${s.recipient_name} استلم الشحنة`}</div>
        {cod ? (
          <>
            <div className="t-money text-[42px] leading-tight">{formatCurrency(s.cod_amount)}</div>
            <div className="text-[15px] t-2">عدّ الفلوس قبل ما تأكد</div>
          </>
        ) : (
          <div className="cx-banner cx-banner--info justify-center text-[16px]">الشحنة مدفوعة — متحصّلش أي فلوس</div>
        )}
        <div className="rounded-2xl bg-white p-3 text-right text-slate-900">
          <SignaturePad onChange={setSig} />
        </div>
      </main>
      <BottomBar>
        <button
          className="cx-btn cx-btn--ok cx-btn--lg"
          onClick={() => {
            done(
              { status: 'delivered', note: 'تم التسليم', signature_data: sig || undefined },
              `اتسلّمت ${s.recipient_name}${cod ? ` — ${formatCurrency(s.cod_amount)}` : ''}`,
            );
          }}
        >
          <Check className="h-5 w-5" aria-hidden />
          {cod ? `أيوه، استلمت ${formatCurrency(s.cod_amount)}` : 'أيوه، اتسلّمت'}
        </button>
        <button onClick={back} className="cx-btn cx-btn--line">
          لأ، رجوع
        </button>
      </BottomBar>
    </>
  );
}

function ReturnScreen({ s, preset, back, done }) {
  const [reason, setReason] = useState(preset || null);
  const [note, setNote] = useState('');
  return (
    <>
      <TopBar title="العميل مستلمش" onBack={back} />
      <main className="space-y-3 px-4 pt-4 pb-40">
        <div className="text-[17px] font-extrabold" id="cx-reason-label">
          ليه؟
        </div>
        <div role="radiogroup" aria-labelledby="cx-reason-label" className="space-y-2">
          {RETURN_CHOICES.map(({ id, label, hint, Icon }) => (
            <button key={id} role="radio" aria-checked={reason === id} className="cx-choice" onClick={() => setReason(id)}>
              <span className="cx-ico">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <span>
                {label}
                <span className="block text-[14px] font-semibold t-2">{hint}</span>
              </span>
            </button>
          ))}
        </div>
        {reason === 'paid_shipping' && <div className="cx-banner cx-banner--ok">حصّل {formatCurrency(s.shipping_fee)} مصاريف الشحن، وهتتضاف لعهدتك.</div>}
        <label className="block text-[15px] font-bold">
          ملاحظة (اختياري)
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="cx-input mt-1" />
        </label>
      </main>
      <BottomBar>
        <button
          disabled={!reason}
          className="cx-btn cx-btn--bad cx-btn--lg"
          onClick={() => {
            const label = RETURN_CHOICES.find((c) => c.id === reason).label;
            done({ status: 'returned', return_reason: reason, note }, `اتسجّل مرتجع (${label}): ${s.recipient_name}`);
          }}
        >
          {reason ? 'سجّل مرتجع' : 'اختار السبب الأول'}
        </button>
      </BottomBar>
    </>
  );
}

function PostponeScreen({ s, back, done }) {
  const [choice, setChoice] = useState(POSTPONE_CHOICES[0]);
  const [other, setOther] = useState('');
  const note = choice === 'other' ? other.trim() : choice;
  return (
    <>
      <TopBar title="تأجيل الشحنة" onBack={back} />
      <main className="space-y-2 px-4 pt-4 pb-40">
        <div className="text-[17px] font-extrabold" id="cx-pp-label">
          ليه هتتأجل؟
        </div>
        <div role="radiogroup" aria-labelledby="cx-pp-label" className="space-y-2">
          {[...POSTPONE_CHOICES, 'other'].map((c) => (
            <button key={c} role="radio" aria-checked={choice === c} className="cx-choice !min-h-14 !text-[16px]" onClick={() => setChoice(c)}>
              {c === 'other' ? 'سبب تاني' : c}
            </button>
          ))}
        </div>
        {choice === 'other' && (
          <input autoFocus value={other} onChange={(e) => setOther(e.target.value)} placeholder="اكتب السبب" aria-label="السبب" className="cx-input" />
        )}
      </main>
      <BottomBar>
        <button
          disabled={!note}
          className="cx-btn cx-btn--primary cx-btn--lg"
          onClick={() => {
            done({ status: 'postponed', note }, `اتأجلت: ${s.recipient_name}`);
          }}
        >
          أجّل الشحنة
        </button>
      </BottomBar>
    </>
  );
}

function PickupScreen({ shipments, toPickup, back, onDone }) {
  const [code, setCode] = useState('');
  const [picked, setPicked] = useState([]);
  const [log, setLog] = useState([]);
  const [camera, setCamera] = useState('off'); // off | on | denied | unsupported
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  const lastRef = useRef({ code: '', at: 0 });
  const scanRef = useRef(null);

  const say = (ok, tn, text) => {
    setLog((l) => [{ key: `${tn}-${Date.now()}`, ok, tn, text }, ...l].slice(0, 30));
    navigator.vibrate?.(ok ? 60 : [80, 60, 80]);
  };
  const add = (s, text = s.recipient_name) => {
    setPicked((p) => [...p, s]);
    say(true, s.tracking_number, text);
  };

  async function scan(raw) {
    const tn = String(raw || '')
      .replace(/\s/g, '')
      .toUpperCase();
    if (!tn) return;
    if (pickedRef.current.some((p) => p.tracking_number.toUpperCase() === tn)) return say(false, tn, 'ممسوحة قبل كده');
    const mine = shipments.find((s) => s.tracking_number.toUpperCase() === tn);
    if (mine) {
      if (PICKABLE.includes(mine.status)) return add(mine);
      return say(false, tn, DONE.includes(mine.status) ? 'الشحنة دي خلصت' : 'معاك أصلاً');
    }
    if (!navigator.onLine) return say(false, tn, 'مش في شحناتك. جرّب تاني لما النت يرجع');
    try {
      const { shipment } = await apiRequest(`/api/shipments/by-tracking/${encodeURIComponent(tn)}`);
      if (!PICKABLE.includes(shipment.status)) return say(false, tn, 'الشحنة دي مش جاهزة للاستلام');
      add(shipment, `${shipment.recipient_name}${shipment.courier_id ? '' : ' — هتتسجّل عليك'}`);
    } catch (err) {
      say(false, tn, err.status === 403 ? 'مش عليك — كلّم المكتب' : err.status === 404 ? 'الرقم ده مش موجود' : 'النت ضعيف — جرّب تاني');
    }
  }

  scanRef.current = scan;

  function stop() {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }
  useEffect(() => stop, []);

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia || !('BarcodeDetector' in window)) return setCamera('unsupported');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
      streamRef.current = stream;
      setCamera('on');
      requestAnimationFrame(() => {
        if (!videoRef.current) return;
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      });
      const detector = new window.BarcodeDetector({ formats: ['code_128', 'qr_code'] });
      const tick = async () => {
        if (!streamRef.current) return;
        try {
          const v = videoRef.current;
          if (v && v.readyState >= 2) {
            const [hit] = await detector.detect(v);
            const val = hit?.rawValue?.trim();
            // the same label stays in view for a while: count it once
            if (val && (val !== lastRef.current.code || Date.now() - lastRef.current.at > 2500)) {
              lastRef.current = { code: val, at: Date.now() };
              scanRef.current(val.split('/').pop());
            }
          }
        } catch {
          /* a frame that fails to decode is normal */
        }
        setTimeout(tick, 350);
      };
      tick();
    } catch {
      setCamera('denied');
    }
  }

  return (
    <>
      <TopBar title="استلام شحنات" onBack={back} />
      <main className="space-y-3 px-4 pt-4 pb-44">
        {camera === 'on' ? (
          <div className="relative overflow-hidden rounded-2xl bg-black">
            <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
            <div className="pointer-events-none absolute inset-8 rounded-xl border-4 border-white/85" />
            <button
              onClick={() => {
                stop();
                setCamera('off');
              }}
              className="cx-btn cx-btn--line absolute bottom-3 left-3 !min-h-10 !px-3 text-sm"
            >
              <CameraOff className="h-4 w-4" aria-hidden /> قفل الكاميرا
            </button>
          </div>
        ) : (
          <button onClick={startCamera} className="cx-btn cx-btn--brand cx-btn--lg w-full">
            <Camera className="h-5 w-5" aria-hidden /> افتح الكاميرا وامسح
          </button>
        )}
        {camera === 'denied' && (
          <div className="cx-banner cx-banner--warn">الكاميرا مقفولة. من إعدادات المتصفح ← إعدادات الموقع ← الكاميرا، اسمح بيها. أو اكتب الرقم تحت.</div>
        )}
        {camera === 'unsupported' && <div className="cx-banner cx-banner--warn">الموبايل ده مش بيقرا الباركود بالكاميرا. اكتب رقم البوليصة تحت.</div>}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            scan(code);
            setCode('');
          }}
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            placeholder="أو اكتب رقم البوليصة"
            aria-label="رقم البوليصة"
            className="cx-input flex-1"
            dir="ltr"
          />
          <button type="submit" className="cx-btn cx-btn--line shrink-0">
            إضافة
          </button>
        </form>
        <div>
          <div className="flex items-baseline justify-between text-[17px] font-extrabold">
            <span>
              اتمسح {picked.length}
              {toPickup.length ? ` من ${Math.max(toPickup.length, picked.length)}` : ''}
            </span>
          </div>
          {toPickup.length > 0 && (
            <div className="mt-1 h-2.5 overflow-hidden rounded-full" style={{ background: 'var(--surface-2)' }}>
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.min(100, (picked.length / Math.max(toPickup.length, picked.length)) * 100)}%`, background: 'var(--ok)' }}
              />
            </div>
          )}
        </div>
        <ul className="space-y-2" aria-live="polite">
          {log.map((r) => (
            <li key={r.key} className={`cx-banner ${r.ok ? 'cx-banner--ok' : 'cx-banner--bad'}`}>
              {r.ok ? <Check className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> : <X className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />}
              <span>
                <span dir="ltr" className="font-mono">
                  {r.tn}
                </span>{' '}
                — {r.text}
              </span>
            </li>
          ))}
        </ul>
      </main>
      <BottomBar>
        <button
          disabled={!picked.length}
          className="cx-btn cx-btn--primary cx-btn--lg"
          onClick={() => {
            stop();
            onDone(picked);
          }}
        >
          خارج للتوصيل{picked.length ? ` (${ships(picked.length)})` : ''}
        </button>
      </BottomBar>
    </>
  );
}

export default function CourierAppShell({ user, onLogout, onSwitchToDesktop }) {
  const keys = { box: `cx_outbox_${user.id}`, cache: `cx_cache_${user.id}` };
  const [theme, setTheme] = useState(() => localStorage.getItem('cx_theme') || 'light');
  const [tab, setTab] = useState('route');
  const [filter, setFilter] = useState('todo');
  const [stack, setStack] = useState([]);
  const [data, setData] = useState(() => readJson(keys.cache, null));
  const [phase, setPhase] = useState(() => (readJson(keys.cache, null) ? 'ready' : 'loading')); // loading | ready | failed
  const [syncIssue, setSyncIssue] = useState(null); // null | 'offline' | 'server'
  const [refreshing, setRefreshing] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const [outbox, setOutbox] = useState(() => readJson(keys.box, []));
  const [rejected, setRejected] = useState([]);
  const [expired, setExpired] = useState(false);
  const [toast, setToast] = useState(null);
  const [now, setNow] = useState(Date.now());

  const stackRef = useRef(stack);
  stackRef.current = stack;
  const outboxRef = useRef(outbox);
  outboxRef.current = outbox;
  const flushing = useRef(false);
  const retryAt = useRef(0);

  useEffect(() => localStorage.setItem(keys.box, JSON.stringify(outbox)), [outbox]);
  useEffect(() => localStorage.setItem('cx_theme', theme), [theme]);

  async function refresh() {
    setRefreshing(true);
    try {
      const [s, f] = await Promise.all([apiRequest('/api/shipments'), apiRequest('/api/finance/summary')]);
      const next = { shipments: s.shipments || [], finance: { stats: f.stats || {}, settlements: f.settlements || [] }, at: Date.now() };
      setData(next);
      localStorage.setItem(keys.cache, JSON.stringify(next));
      setPhase('ready');
      setSyncIssue(null);
    } catch (err) {
      if (err.status === 401) setExpired(true);
      setSyncIssue(err.status ? 'server' : 'offline');
      setPhase((p) => (p === 'loading' ? 'failed' : p));
    } finally {
      setRefreshing(false);
    }
  }

  // Sends due outbox entries in order. Network trouble keeps them for later; a refusal drops one and says why.
  async function flush(force = false) {
    if (flushing.current || (!force && Date.now() < retryAt.current)) return;
    flushing.current = true;
    let changed = false;
    try {
      for (const e of outboxRef.current.filter((x) => x.sendAt <= Date.now())) {
        try {
          await apiRequest(`/api/shipments/${e.id}/status`, { method: 'PATCH', body: e.body });
        } catch (err) {
          if (!err.status || err.status >= 500) {
            retryAt.current = Date.now() + 15000;
            setSyncIssue(err.status ? 'server' : 'offline');
            break;
          }
          if (err.status === 401) {
            setExpired(true);
            break;
          }
          // the first try may have reached the server even though its answer was lost: then this is not an error
          const fresh = await apiRequest(`/api/shipments/${e.id}`)
            .then((r) => r.shipment)
            .catch(() => null);
          if (!fresh || fresh.status !== e.body.status) {
            setRejected((r) => [...r, { key: e.key, tn: e.tn, name: e.name, error: err.message }]);
          }
        }
        setOutbox((list) => list.filter((x) => x.key !== e.key));
        changed = true;
      }
    } finally {
      flushing.current = false;
    }
    if (changed) refresh();
  }

  useEffect(() => {
    refresh().then(() => flush(true));
    const goOnline = () => {
      setOnline(true);
      flush(true);
      refresh();
    };
    const goOffline = () => setOnline(false);
    const onPop = (e) => setStack((st) => st.slice(0, e.state?.cx || 0));
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  // one-second tick drives the undo countdown and sends entries whose undo time ran out
  useEffect(() => {
    if (!outbox.length && !toast) return undefined;
    const t = setInterval(() => {
      setNow(Date.now());
      flush();
    }, 1000);
    return () => clearInterval(t);
  }, [outbox.length, !!toast]);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), toast.until ? toast.until - Date.now() : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // --- navigation: screens stack over the tabs and follow the phone's back button ---
  function open(screen) {
    const next = [...stackRef.current, screen];
    window.history.pushState({ cx: next.length }, '');
    setStack(next);
  }
  function replaceTop(screen) {
    setStack((st) => [...st.slice(0, -1), screen]);
  }
  const back = () => window.history.back();
  function closeAll() {
    const n = stackRef.current.length;
    if (n) window.history.go(-n);
    setStack([]);
  }
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && stackRef.current.length && back();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const top = stack[stack.length - 1];
  useEffect(() => {
    document.querySelector('.cx [data-focus-title]')?.focus();
  }, [top?.name, tab]);

  // --- data as the courier should see it: server rows with not-yet-sent actions applied ---
  const shipments = useMemo(
    () =>
      (data?.shipments || []).map((s) => {
        const e = [...outbox].reverse().find((x) => x.id === s.id);
        return e ? { ...s, status: e.body.status, return_reason: e.body.return_reason ?? s.return_reason, _wait: e } : s;
      }),
    [data, outbox],
  );
  const byId = (id) => shipments.find((s) => s.id === id);
  const toPickup = shipments.filter((s) => s.status === 'pending');
  const withMe = shipments.filter((s) => WITH_ME.includes(s.status));
  const later = shipments.filter((s) => s.status === 'postponed');
  const doneToday = shipments
    .filter((s) => DONE.includes(s.status) && (s._wait || String(s.updated_at).slice(0, 10) === today()))
    .sort((a, b) => (b._wait ? 1 : 0) - (a._wait ? 1 : 0) || String(b.updated_at).localeCompare(String(a.updated_at)));
  const openCount = withMe.length + later.length;
  const finance = data?.finance || { stats: {}, settlements: [] };

  function record(s, body, toastText, { undo = true } = {}) {
    const e = {
      key: `${s.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      id: s.id,
      tn: s.tracking_number,
      name: s.recipient_name,
      body: { location: s.recipient_city, ...body },
      sendAt: Date.now() + (undo ? UNDO_MS : 0),
    };
    setOutbox((list) => [...list, e]);
    if (toastText) setToast({ text: toastText, undoKey: undo ? e.key : null, until: undo ? e.sendAt : null });
    if (!undo) retryAt.current = 0;
  }
  function undo(key) {
    setOutbox((list) => list.filter((x) => !(x.key === key && x.sendAt > Date.now())));
    setToast({ text: 'اترجعت زي ما كانت' });
  }

  function logout() {
    if (outbox.length && !window.confirm(`فيه ${ops(outbox.length)} لسه متبعتتش. هتتبعت أول ما تدخل تاني من الموبايل ده.\nتخرج برضه؟`)) return;
    onLogout();
  }

  function banners() {
    const waiting = outbox.filter((x) => x.sendAt <= now).length;
    return (
      <>
        {expired && (
          <div className="cx-banner cx-banner--bad" role="alert">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div className="flex-1">
              الدخول انتهى. سجّل دخول تاني، والعمليات المحفوظة مش هتضيع.
              <button onClick={onLogout} className="cx-btn cx-btn--bad mt-2 w-full">
                تسجيل الدخول
              </button>
            </div>
          </div>
        )}
        {rejected.map((r) => (
          <div key={r.key} className="cx-banner cx-banner--bad" role="alert">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div className="flex-1">
              متسجّلش: {r.name} (<span dir="ltr">{r.tn}</span>). {r.error}
            </div>
            <button onClick={() => setRejected((l) => l.filter((x) => x.key !== r.key))} aria-label="إخفاء" className="cx-btn cx-btn--quiet !min-h-9 !px-1">
              <X className="h-5 w-5" />
            </button>
          </div>
        ))}
        {!online ? (
          <div className="cx-banner cx-banner--warn" role="status">
            <WifiOff className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div>
              من غير نت{data?.at ? ` — آخر تحديث ${timeOf(data.at)}` : ''}
              {waiting > 0 && <div className="font-semibold">{ops(waiting)} محفوظة وهتتبعت أول ما النت يرجع</div>}
            </div>
          </div>
        ) : syncIssue ? (
          <div className="cx-banner cx-banner--warn" role="status">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            <div className="flex-1">
              مقدرناش نحدّث دلوقتي{data?.at ? ` — اللي ظاهر من ${timeOf(data.at)}` : ''}
              {waiting > 0 && <div className="font-semibold">{ops(waiting)} مستنية تتبعت</div>}
            </div>
            <button
              onClick={() => {
                flush(true);
                refresh();
              }}
              className="cx-btn cx-btn--line !min-h-10 shrink-0 !px-3 text-sm"
            >
              حاول تاني
            </button>
          </div>
        ) : null}
      </>
    );
  }

  // ---------- tabs ----------
  function renderRoute() {
    if (phase === 'loading') {
      return (
        <div className="space-y-3" aria-busy="true" aria-label="بيحمّل خط السير">
          {[0, 1, 2].map((i) => (
            <div key={i} className="cx-card space-y-2 p-4">
              <div className="cx-skel h-5 w-2/5" />
              <div className="cx-skel h-4 w-3/5" />
              <div className="cx-skel h-4 w-1/4" />
            </div>
          ))}
        </div>
      );
    }
    if (phase === 'failed') {
      return (
        <Empty
          title={syncIssue === 'offline' ? 'مفيش نت' : 'مقدرناش نجيب خط السير'}
          text={syncIssue === 'offline' ? 'اتأكد إن النت شغال وجرّب تاني.' : 'السيرفر مش بيرد دلوقتي. جرّب كمان شوية.'}
          action={
            <button onClick={refresh} className="cx-btn cx-btn--primary mt-2">
              <RefreshCw className="h-5 w-5" aria-hidden /> حاول تاني
            </button>
          }
        />
      );
    }
    return (
      <div className="space-y-3">
        <div className="cx-seg" role="tablist" aria-label="الشحنات">
          <button role="tab" aria-selected={filter === 'todo'} onClick={() => setFilter('todo')}>
            لسه ({openCount})
          </button>
          <button role="tab" aria-selected={filter === 'done'} onClick={() => setFilter('done')}>
            خلصت النهارده ({doneToday.length})
          </button>
        </div>
        {filter === 'todo' ? (
          <>
            <button onClick={() => open({ name: 'pickup' })} className="cx-btn cx-btn--line w-full">
              <ScanBarcode className="h-5 w-5" aria-hidden />
              استلام شحنات{toPickup.length ? ` (${toPickup.length} مستنية)` : ''}
            </button>
            {!openCount && !toPickup.length && (
              <Empty
                title="مفيش شحنات عليك النهارده"
                text="أول ما المكتب يسجّل عليك شحنات هتظهر هنا."
                action={
                  <button onClick={refresh} className="cx-btn cx-btn--line mt-2">
                    <RefreshCw className="h-5 w-5" aria-hidden /> تحديث
                  </button>
                }
              />
            )}
            {!openCount && toPickup.length > 0 && (
              <div className="cx-banner cx-banner--info">عندك {ships(toPickup.length)} لسه مستلمتهاش. امسحها من «استلام شحنات» عشان تبدأ.</div>
            )}
            {withMe.map((s, i) => (
              <ShipCard key={s.id} s={s} next={i === 0} now={now} onOpen={() => open({ name: 'detail', id: s.id })} />
            ))}
            {later.length > 0 && <h2 className="pt-2 text-[15px] font-extrabold t-2">متأجلة ({later.length})</h2>}
            {later.map((s) => (
              <ShipCard key={s.id} s={s} now={now} onOpen={() => open({ name: 'detail', id: s.id })} />
            ))}
            {toPickup.length > 0 && openCount > 0 && <h2 className="pt-2 text-[15px] font-extrabold t-2">لسه مستلمتهاش ({toPickup.length})</h2>}
            {openCount > 0 && toPickup.map((s) => <ShipCard key={s.id} s={s} now={now} onOpen={() => open({ name: 'detail', id: s.id })} />)}
          </>
        ) : doneToday.length ? (
          doneToday.map((s) => <ShipCard key={s.id} s={s} now={now} onOpen={() => open({ name: 'detail', id: s.id })} />)
        ) : (
          <Empty title="لسه مخلّصتش ولا شحنة النهارده" />
        )}
      </div>
    );
  }

  function renderWallet() {
    const unsettled = (data?.shipments || []).filter((s) => !s.courier_settled && Number(s.cash_collected) > 0);
    const deliveries = unsettled.filter((s) => s.status === 'delivered').length;
    const paidShipping = unsettled.length - deliveries;
    return (
      <div className="space-y-3">
        <div className="cx-card cx-card--strong p-4">
          <div className="text-[15px] font-bold t-2">معاك دلوقتي (لازم تسلّمه)</div>
          <div className="t-money mt-1 text-[34px] leading-tight">{formatCurrency(finance.stats.cash_in_hand || 0)}</div>
          {unsettled.length > 0 && (
            <div className="text-[15px] t-2">
              من {deliveries} تسليم{paidShipping ? ` + ${paidShipping} دفع شحن` : ''}
            </div>
          )}
        </div>
        {outbox.length > 0 && (
          <div className="cx-banner cx-banner--warn">
            <Hourglass className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
            {ops(outbox.length)} لسه متبعتتش — الرقم ممكن يتغير.
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div className="cx-card p-3">
            <div className="text-[14px] t-2">عمولتك المستحقة</div>
            <div className="t-money text-[19px]">{formatCurrency(finance.stats.pending_commission || 0)}</div>
          </div>
          <div className="cx-card p-3">
            <div className="text-[14px] t-2">اتصرف لك</div>
            <div className="t-money text-[19px]">{formatCurrency(finance.stats.earned_commission || 0)}</div>
          </div>
        </div>
        <h2 className="pt-2 text-[17px] font-extrabold">التوريدات اللي فاتت</h2>
        {finance.settlements.length === 0 ? (
          <Empty title="لسه مسلّمتش عهدة قبل كده" />
        ) : (
          <ul className="cx-card divide-y" style={{ borderColor: 'var(--line)' }}>
            {finance.settlements.map((st) => (
              <li key={st.id} className="flex items-center justify-between gap-3 p-3" style={{ borderColor: 'var(--line)' }}>
                <div>
                  <div className="text-[15px] font-bold">{formatDateTime(st.created_at)}</div>
                  <div className="text-[14px] t-2">
                    {ships(st.shipments_count)} • عمولتك {formatCurrency(st.total_commissions)}
                  </div>
                </div>
                <div className="t-money text-[17px]">{formatCurrency(st.net_amount)}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  function renderProfile() {
    return (
      <div className="space-y-3">
        <div className="cx-card flex items-center gap-3 p-4">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-xl font-extrabold"
            style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}
          >
            {user.name?.slice(0, 1)}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[17px] font-extrabold">{user.name}</div>
            {user.phone && (
              <div className="text-[15px] t-2" dir="ltr">
                {user.phone}
              </div>
            )}
          </div>
        </div>
        <NotificationsPrompt text="فعّل الإشعارات عشان يوصلك تنبيه أول ما تتسجّل عليك شحنة" />
        <div className="cx-card space-y-2 p-4">
          <div className="text-[15px] font-bold">المظهر</div>
          <div className="cx-seg" role="radiogroup" aria-label="المظهر">
            <button role="radio" aria-checked={theme === 'light'} onClick={() => setTheme('light')}>
              فاتح (للشمس)
            </button>
            <button role="radio" aria-checked={theme === 'dark'} onClick={() => setTheme('dark')}>
              غامق (بالليل)
            </button>
          </div>
        </div>
        <InstallAppButton />
        {onSwitchToDesktop && (
          <button onClick={onSwitchToDesktop} className="cx-btn cx-btn--line w-full">
            وضع الشاشة الكاملة
          </button>
        )}
        <button onClick={logout} className="cx-btn cx-btn--line w-full" style={{ color: 'var(--bad-text)' }}>
          <LogOut className="h-5 w-5" aria-hidden /> تسجيل الخروج
        </button>
      </div>
    );
  }

  // ---------- screens over the tabs ----------
  function renderDetail(s, withSheet) {
    const canRecord = WITH_ME.includes(s.status) || s.status === 'postponed';
    const unsent = s._wait && s._wait.sendAt > now;
    return (
      <>
        <TopBar title={<span dir="ltr">{s.tracking_number}</span>} onBack={back} />
        <main className="space-y-3 px-4 pt-4 pb-40">
          <div>
            <div className="t-title">{s.recipient_name}</div>
            <div className="mt-1">
              <StatusPill s={s} now={now} />
            </div>
          </div>
          <div className="cx-card p-4">
            {s.payment_type === 'cod' ? (
              <>
                <div className="t-money text-[30px] leading-tight">{formatCurrency(s.cod_amount)}</div>
                <div className="text-[15px] t-2">تحصّلها عند التسليم</div>
              </>
            ) : (
              <div className="text-[17px] font-extrabold">مدفوعة — متحصّلش أي فلوس</div>
            )}
          </div>
          <div className="cx-card space-y-1 p-4 text-[15px]">
            <div className="text-[17px] font-extrabold">
              {s.zone_name}
              {s.recipient_city && s.recipient_city !== s.zone_name ? ` — ${s.recipient_city}` : ''}
            </div>
            <div className="t-2">{s.recipient_address}</div>
            <div className="t-2">
              المحتوى: <span style={{ color: 'var(--text)' }}>{s.item_description}</span> • من {s.merchant_store}
            </div>
          </div>
          {s.notes && (
            <div className="cx-banner cx-banner--warn">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              {s.notes}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <a href={`tel:${s.recipient_phone}`} className="cx-btn cx-btn--line !px-2">
              <Phone className="h-5 w-5" aria-hidden /> اتصال
            </a>
            <a href={whatsappLink(s)} target="_blank" rel="noreferrer" className="cx-btn cx-btn--line !px-2">
              <MessageCircle className="h-5 w-5" aria-hidden /> واتساب
            </a>
            <a href={mapsLink(s)} target="_blank" rel="noreferrer" className="cx-btn cx-btn--line !px-2">
              <Navigation className="h-5 w-5" aria-hidden /> الخريطة
            </a>
          </div>
          <div className="text-center text-[15px] t-2" dir="ltr">
            {s.recipient_phone}
          </div>
          {canRecord && !s._wait && (
            <button onClick={() => open({ name: 'return', id: s.id, reason: 'evaded' })} className="cx-btn cx-btn--quiet w-full t-2 underline">
              مش بيرد؟ سجّلها تهرب
            </button>
          )}
          {s.status === 'pending' && <div className="cx-banner cx-banner--info">لسه مستلمتهاش. امسحها من «استلام شحنات» الأول.</div>}
          {DONE.includes(s.status) && !s._wait && <div className="cx-banner cx-banner--info">الشحنة دي خلصت. لو فيه غلط كلّم المكتب يعدّلها.</div>}
        </main>
        <BottomBar>
          {unsent ? (
            <button onClick={() => undo(s._wait.key)} className="cx-btn cx-btn--line cx-btn--lg">
              تراجع ({Math.ceil((s._wait.sendAt - now) / 1000)})
            </button>
          ) : canRecord && !s._wait ? (
            <button onClick={() => open({ name: 'outcome', id: s.id })} className="cx-btn cx-btn--primary cx-btn--lg">
              سجّل اللي حصل
            </button>
          ) : s.status === 'pending' ? (
            <button onClick={() => open({ name: 'pickup' })} className="cx-btn cx-btn--brand cx-btn--lg">
              <ScanBarcode className="h-5 w-5" aria-hidden /> استلام شحنات
            </button>
          ) : (
            <button onClick={back} className="cx-btn cx-btn--line cx-btn--lg">
              رجوع
            </button>
          )}
        </BottomBar>
        {withSheet && (
          <div className="cx-sheet-bg fixed inset-0 z-40 flex items-end justify-center" onClick={back}>
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="cx-outcome-title"
              className="w-full max-w-lg space-y-3 rounded-t-3xl p-4 pb-[calc(16px+env(safe-area-inset-bottom))]"
              style={{ background: 'var(--surface)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <h2 id="cx-outcome-title" data-focus-title tabIndex={-1} className="text-center text-[18px] font-extrabold outline-none">
                إيه اللي حصل مع {s.recipient_name}؟
              </h2>
              <button className="cx-choice cx-choice--ok" onClick={() => replaceTop({ name: 'deliver', id: s.id })}>
                <span className="cx-ico">
                  <Check className="h-6 w-6" aria-hidden />
                </span>
                العميل استلم
              </button>
              <div className="h-4" aria-hidden />
              <button className="cx-choice cx-choice--bad" onClick={() => replaceTop({ name: 'return', id: s.id })}>
                <span className="cx-ico">
                  <X className="h-6 w-6" aria-hidden />
                </span>
                العميل مستلمش
              </button>
              <button className="cx-choice !min-h-14 !text-[16px]" onClick={() => replaceTop({ name: 'postpone', id: s.id })}>
                <span className="cx-ico">
                  <Clock className="h-5 w-5" aria-hidden />
                </span>
                تأجيل لوقت تاني
              </button>
              <button onClick={back} className="cx-btn cx-btn--quiet w-full">
                إلغاء
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  // ---------- layout ----------
  const screenShipment = top?.id ? byId(top.id) : null;
  const done = (body, text) => {
    record(screenShipment, body, text);
    closeAll();
  };
  const pickupDone = (picked) => {
    picked.forEach((s) => record(s, { status: 'out_for_delivery', note: 'استلم الشحنة وخرج للتوصيل' }, null, { undo: false }));
    setToast({ text: `خرجت بـ ${ships(picked.length)}` });
    closeAll();
  };
  let screen = null;
  if (top?.name === 'pickup') screen = <PickupScreen shipments={shipments} toPickup={toPickup} back={back} onDone={pickupDone} />;
  else if (screenShipment && top.name === 'detail') screen = renderDetail(screenShipment, false);
  else if (screenShipment && top.name === 'outcome') screen = renderDetail(screenShipment, true);
  else if (screenShipment && top.name === 'deliver') screen = <DeliverScreen s={screenShipment} back={back} done={done} />;
  else if (screenShipment && top.name === 'return') screen = <ReturnScreen s={screenShipment} preset={top.reason} back={back} done={done} />;
  else if (screenShipment && top.name === 'postpone') screen = <PostponeScreen s={screenShipment} back={back} done={done} />;

  const tabs = [
    { id: 'route', label: 'خط السير', Icon: ClipboardList, badge: openCount },
    { id: 'wallet', label: 'العهدة', Icon: Wallet },
    { id: 'profile', label: 'حسابي', Icon: User },
  ];
  const titles = { route: 'خط السير', wallet: 'العهدة', profile: 'حسابي' };

  return (
    <div className="cx min-h-screen" data-theme={theme} dir="rtl">
      <div className="mx-auto min-h-screen max-w-lg">
        {screen || (
          <>
            <TopBar title={titles[tab]}>
              {tab === 'route' && (
                <button
                  onClick={() => setTab('wallet')}
                  className="cx-pill !min-h-10 !px-3 !text-[14px]"
                  aria-label={`العهدة ${formatCurrency(finance.stats.cash_in_hand || 0)}`}
                >
                  العهدة <span className="t-money">{formatCurrency(finance.stats.cash_in_hand || 0)}</span>
                </button>
              )}
              <button
                onClick={() => {
                  flush(true);
                  refresh();
                }}
                aria-label="تحديث"
                className="cx-btn cx-btn--quiet !px-2"
              >
                <RefreshCw className={`h-5 w-5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden />
              </button>
            </TopBar>
            <main className="space-y-3 px-4 pt-3 pb-28">
              {banners()}
              {tab === 'route' && renderRoute()}
              {tab === 'wallet' && renderWallet()}
              {tab === 'profile' && renderProfile()}
            </main>
            <nav className="cx-nav fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg px-2 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))]" aria-label="التطبيق">
              <div className="grid grid-cols-3">
                {tabs.map(({ id, label, Icon, badge }) => (
                  <button
                    key={id}
                    onClick={() => setTab(id)}
                    aria-current={tab === id ? 'page' : undefined}
                    className="relative flex min-h-14 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent text-[13px] font-bold"
                  >
                    <span className="cx-nav-ico flex h-8 w-14 items-center justify-center rounded-full">
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    {label}
                    {badge > 0 && (
                      <span
                        className="absolute top-0.5 right-[calc(50%-34px)] flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[12px] font-extrabold"
                        style={{ background: 'var(--bad)', color: 'var(--on-bad)' }}
                        aria-label={ships(badge)}
                      >
                        {badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </nav>
          </>
        )}
        {toast && (
          <div
            className="fixed inset-x-0 z-50 mx-auto max-w-lg px-3"
            style={{ bottom: screen ? 'calc(140px + env(safe-area-inset-bottom))' : 'calc(84px + env(safe-area-inset-bottom))' }}
          >
            <div className="cx-toast flex items-center justify-between gap-3 px-4 py-3 text-[15px] font-bold" role="status" aria-live="polite">
              <span className="flex items-center gap-2">
                <Check className="h-5 w-5 shrink-0" aria-hidden />
                {toast.text}
              </span>
              {toast.undoKey && outbox.some((x) => x.key === toast.undoKey && x.sendAt > now) && (
                <button
                  onClick={() => undo(toast.undoKey)}
                  className="shrink-0 cursor-pointer rounded-lg border-0 bg-transparent px-2 py-2 font-extrabold underline"
                  style={{ color: 'inherit' }}
                >
                  تراجع ({Math.max(0, Math.ceil((toast.until - now) / 1000))})
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
