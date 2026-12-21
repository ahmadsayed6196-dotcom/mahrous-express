import React, { useEffect, useRef, useState } from 'react';
import { ChevronRight, ChevronLeft, AlertTriangle, Copy, Check, Lock, Settings2, X, Phone } from 'lucide-react';
import { apiRequest, formatCurrency, formatDateTime } from '../lib/api';
import MerchantsPage from './MerchantsPage';

// Merchants: who has waited longest for their money, how the amount adds up (same as their app), and the owner's transfer.
const num = (n) => Number(n || 0).toLocaleString('ar-EG');
const ships = (n) => (n === 1 ? 'شحنة واحدة' : n === 2 ? 'شحنتين' : `${num(n)} ${n >= 3 && n <= 10 ? 'شحنات' : 'شحنة'}`);
const ago = (ts) => {
  if (!ts) return '';
  const d = Math.floor((Date.now() - Date.parse(String(ts).replace(' ', 'T'))) / 86400000);
  return d <= 0 ? 'من النهارده' : d === 1 ? 'من امبارح' : d === 2 ? 'من يومين' : `من ${num(d)} ${d <= 10 ? 'أيام' : 'يوم'}`;
};

function TransferSheet({ m, onClose, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const closeRef = useRef(null);
  useEffect(() => {
    const opener = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, []);
  async function copy() {
    await navigator.clipboard?.writeText(String(m.payout_account || '')).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const { settlement } = await apiRequest('/api/finance/merchant-payout', {
        method: 'POST',
        body: { merchant_id: m.id, payment_method: m.payout_method || undefined, expected_amount: m.net_payout },
      });
      onDone(settlement);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center">
      <div className="cx-sheet-bg absolute inset-0" onClick={onClose} aria-hidden />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="tr-title"
        className="relative w-full max-w-md space-y-3 rounded-t-2xl p-4 sm:rounded-2xl"
        style={{ background: 'var(--surface)' }}
      >
        <div className="flex items-center gap-2">
          <h2 id="tr-title" className="flex-1 text-[19px] font-extrabold">
            حوّل لـ{m.store_name}
          </h2>
          <button ref={closeRef} onClick={onClose} className="cx-btn cx-btn--quiet !px-2" aria-label="إغلاق">
            <X className="h-6 w-6" aria-hidden />
          </button>
        </div>
        <div className="t-money text-center text-[34px]">{formatCurrency(m.net_payout)}</div>
        <div className="cx-card space-y-1 p-3">
          <div className="text-[14px] font-bold t-2">{m.payout_method || 'طريقة التحويل مش متسجّلة'}</div>
          {m.payout_account ? (
            <div className="flex items-center gap-2">
              <bdi dir="ltr" className="flex-1 font-mono text-[20px] font-bold">
                {m.payout_account}
              </bdi>
              <button onClick={copy} className="cx-btn cx-btn--line !min-h-11 !px-3" aria-label="انسخ رقم الحساب">
                {copied ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />} {copied ? 'اتنسخ' : 'انسخ'}
              </button>
            </div>
          ) : (
            <div className="cx-banner cx-banner--warn">مفيش رقم حساب أو محفظة متسجّل للتاجر ده — اتأكد منه قبل ما تحوّل.</div>
          )}
          {m.phone && (
            <div className="text-[14px] t-2">
              موبايل التاجر: <bdi dir="ltr">{m.phone}</bdi>
            </div>
          )}
        </div>
        <p className="text-[15px] t-2">حوّل المبلغ من البنك أو المحفظة الأول، وبعدين دوس «حوّلت». التاجر هيوصله إشعار بالتحويل.</p>
        {error && (
          <div className="cx-banner cx-banner--bad" role="alert">
            {error}
          </div>
        )}
        <button onClick={confirm} disabled={busy} className="cx-btn cx-btn--primary cx-btn--lg w-full">
          {busy ? <span className="spin" aria-hidden /> : <Check className="h-5 w-5" aria-hidden />} حوّلت {formatCurrency(m.net_payout)}
        </button>
      </section>
    </div>
  );
}

function MerchantScreen({ user, m, payouts, back, reload, onDataChanged }) {
  const [sheet, setSheet] = useState(false);
  const [done, setDone] = useState(null);
  const net = Number(m.net_payout || 0);
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={back} className="cx-btn cx-btn--quiet !px-2" aria-label="رجوع للتجار">
          <ChevronRight className="h-6 w-6" aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-[20px] font-extrabold">{m.store_name}</h2>
          <div className="text-[14px] t-2">
            {m.owner_name}
            {m.phone && (
              <>
                {' · '}
                <a href={`tel:${m.phone}`} className="underline">
                  <bdi dir="ltr">{m.phone}</bdi>
                </a>
              </>
            )}
          </div>
        </div>
      </div>
      {done && (
        <div className="cx-banner cx-banner--ok" role="status">
          <Check className="h-5 w-5 shrink-0" aria-hidden /> اتسجّل تحويل {formatCurrency(done.net_amount)} — رقم <bdi dir="ltr">{done.reference_no}</bdi>،
          والتاجر وصله إشعار.
        </div>
      )}
      <section className="cx-card p-4" aria-labelledby="mr-due">
        <h3 id="mr-due" className="text-[15px] font-bold t-2">
          {net > 0 ? 'ليه' : net < 0 ? 'عليه' : 'حسابه'}
        </h3>
        <div className="t-money text-[30px]">{formatCurrency(Math.abs(net))}</div>
        {m.shipments_count > 0 ? (
          <>
            <dl className="mt-2 space-y-1 text-[15px]">
              <div className="flex justify-between gap-2">
                <dt>اتحصّل ({ships(m.delivered_count)})</dt>
                <dd className="t-money">{formatCurrency(m.pending_collected)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt>− مصاريف الشحن</dt>
                <dd className="t-money">{formatCurrency(m.pending_delivery_fees)}</dd>
              </div>
              {m.pending_return_charges > 0 && (
                <div className="flex justify-between gap-2">
                  <dt>− مرتجعات ({num(m.charged_returns)})</dt>
                  <dd className="t-money">{formatCurrency(m.pending_return_charges)}</dd>
                </div>
              )}
            </dl>
            <p className="mt-1 text-[14px] t-2">أقدم شحنة مستنية {ago(m.oldest)}</p>
          </>
        ) : (
          <p className="text-[15px] t-2">مفيش شحنات مستنية تحويل.</p>
        )}
        {net > 0 &&
          (user.staff ? (
            <div className="cx-banner cx-banner--info mt-3">
              <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden /> التحويل للتجار من المدير بس.
            </div>
          ) : (
            <button onClick={() => setSheet(true)} className="cx-btn cx-btn--primary cx-btn--lg mt-3 w-full">
              حوّل {formatCurrency(net)}
            </button>
          ))}
        {net < 0 && <p className="mt-2 text-[15px] t-2">مرتجعاته أكتر من اللي اتحصّل له — هتتخصم من أول تحصيل جاي.</p>}
      </section>
      <section aria-labelledby="mr-past">
        <h3 id="mr-past" className="mb-2 text-[17px] font-extrabold">
          التحويلات اللي فاتت
        </h3>
        {payouts.length ? (
          <ul className="cx-card">
            {payouts.map((p, i) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-[15px]"
                style={{ borderTop: i ? '1px solid var(--line)' : 0 }}
              >
                <span>
                  {formatDateTime(p.created_at)} · {p.payment_method}
                </span>
                <span className="t-money">{formatCurrency(p.net_amount)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] t-2">مفيش تحويلات قبل كده.</p>
        )}
      </section>
      {sheet && (
        <TransferSheet
          m={m}
          onClose={() => setSheet(false)}
          onDone={(st) => {
            setSheet(false);
            setDone(st);
            reload();
            onDataChanged();
          }}
        />
      )}
    </div>
  );
}

function Card({ onOpen, children }) {
  return (
    <li>
      <button onClick={onOpen} className="cx-card flex items-center gap-3 p-4">
        <div className="min-w-0 flex-1">{children}</div>
        <ChevronLeft className="h-5 w-5 t-3" aria-hidden />
      </button>
    </li>
  );
}

export default function MerchantsTab({ user, merchants, zones, refreshKey, onDataChanged }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [selId, setSelId] = useState(null);
  const [view, setView] = useState('due'); // due | all | manage
  const load = () =>
    apiRequest('/api/finance/summary')
      .then((r) => (setData(r), setFailed(false)))
      .catch(() => setFailed(true));
  useEffect(() => {
    load();
  }, [refreshKey]);

  if (failed && !data)
    return (
      <div className="cx-banner cx-banner--bad" role="alert">
        <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden />
        <span className="flex-1">مقدرناش نجيب حسابات التجار. اتأكد من النت.</span>
        <button onClick={load} className="cx-btn cx-btn--line !min-h-10 !px-3 text-sm">
          حاول تاني
        </button>
      </div>
    );
  if (!data) return <div className="cx-skel h-64" aria-busy="true" aria-label="بيحمّل" />;

  const balances = new Map(data.merchantBalances.map((b) => [b.id, b]));
  const withBalance = (m) => ({ ...m, ...(balances.get(m.id) || { net_payout: 0, shipments_count: 0 }) });
  const sel = selId && merchants.find((m) => m.id === selId);
  if (sel)
    return (
      <MerchantScreen
        user={user}
        m={withBalance(sel)}
        payouts={data.settlements.filter((s) => s.type === 'merchant_payout' && s.entity_id === sel.id)}
        back={() => setSelId(null)}
        reload={load}
        onDataChanged={onDataChanged}
      />
    );
  if (view === 'manage')
    return (
      <div className="space-y-3">
        <button onClick={() => setView('all')} className="cx-btn cx-btn--quiet">
          <ChevronRight className="h-5 w-5" aria-hidden /> رجوع للتجار
        </button>
        <div className="cx-legacy">
          <MerchantsPage zones={zones} onDataChanged={onDataChanged} />
        </div>
      </div>
    );

  const due = data.merchantBalances.filter((b) => b.net_payout > 0).sort((a, b) => String(a.oldest).localeCompare(String(b.oldest)));
  const owing = data.merchantBalances.filter((b) => b.net_payout < 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="cx-seg flex-1" role="tablist" aria-label="التجار">
          <button role="tab" aria-selected={view === 'due'} onClick={() => setView('due')}>
            ليهم فلوس ({num(due.length)})
          </button>
          <button role="tab" aria-selected={view === 'all'} onClick={() => setView('all')}>
            كل التجار ({num(merchants.length)})
          </button>
        </div>
        {!user.staff && (
          <button onClick={() => setView('manage')} className="cx-btn cx-btn--line !min-h-11">
            <Settings2 className="h-5 w-5" aria-hidden /> إضافة وتعديل التجار
          </button>
        )}
      </div>
      {view === 'due' && (
        <>
          {due.length === 0 && <div className="cx-card p-6 text-center text-[16px] font-bold">مفيش تاجر مستني فلوس دلوقتي ✓</div>}
          <ul className="grid gap-2 md:grid-cols-2">
            {due.map((m) => (
              <Card key={m.id} onOpen={() => setSelId(m.id)}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[17px] font-extrabold">{m.store_name}</span>
                  <span className="t-money text-[19px]">{formatCurrency(m.net_payout)}</span>
                </div>
                <div className="text-[14px] t-2">
                  مستني {ago(m.oldest)} · {m.payout_method || 'طريقة التحويل مش متسجّلة'}
                </div>
              </Card>
            ))}
          </ul>
          {owing.length > 0 && (
            <>
              <h3 className="text-[15px] font-bold t-2">عليهم (مرتجعات أكتر من التحصيل)</h3>
              <ul className="grid gap-2 md:grid-cols-2">
                {owing.map((m) => (
                  <Card key={m.id} onOpen={() => setSelId(m.id)}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[17px] font-extrabold">{m.store_name}</span>
                      <span className="cx-pill cx-pill--bad">عليه {formatCurrency(-m.net_payout)}</span>
                    </div>
                  </Card>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {view === 'all' && (
        <ul className="grid gap-2 md:grid-cols-2">
          {merchants.map((m) => (
            <Card key={m.id} onOpen={() => setSelId(m.id)}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[17px] font-extrabold">{m.store_name}</span>
                {balances.get(m.id)?.net_payout > 0 && <span className="cx-pill cx-pill--warn">ليه {formatCurrency(balances.get(m.id).net_payout)}</span>}
              </div>
              <div className="text-[14px] t-2">
                {m.owner_name} · <Phone className="inline h-3.5 w-3.5" aria-hidden /> <bdi dir="ltr">{m.phone}</bdi> · {ships(m.total_shipments)}
              </div>
            </Card>
          ))}
        </ul>
      )}
    </div>
  );
}
