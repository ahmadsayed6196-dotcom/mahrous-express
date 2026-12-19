export function detectPortalMode() {
  const p = window.location.pathname.toLowerCase();
  if (p.startsWith('/courier')) return 'courier';
  if (p.startsWith('/merchant')) return 'merchant';
  if (p.startsWith('/track')) return 'track';
  return 'admin';
}

function getTokenKey(portal) {
  const mode = portal || detectPortalMode();
  return `aa_shipping_token_${mode}`;
}

export function getToken(portal) {
  return localStorage.getItem(getTokenKey(portal)) || '';
}

export function setToken(token, portal) {
  const key = getTokenKey(portal);
  if (token) localStorage.setItem(key, token);
  else localStorage.removeItem(key);
}

export async function apiRequest(path, options = {}) {
  const token = getToken(options.portal);
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    ...options,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.error || 'حدث خطأ أثناء الاتصال بالخادم'), { status: res.status, data });
  }
  return data;
}

export const STATUS_META = {
  pending: {
    label: 'جديدة',
    fullLabel: 'جديدة - بانتظار الاستلام',
    badge: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    dot: 'bg-slate-400',
    bar: 'bg-slate-400',
  },
  picked_up: {
    label: 'تم الاستلام',
    fullLabel: 'تم الاستلام من التاجر',
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    dot: 'bg-sky-400',
    bar: 'bg-sky-400',
  },
  in_hub: {
    label: 'في المخزن',
    fullLabel: 'في المخزن الرئيسي للفرز',
    badge: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    dot: 'bg-violet-400',
    bar: 'bg-violet-400',
  },
  out_for_delivery: {
    label: 'مع المندوب',
    fullLabel: 'خرجت للتوصيل مع المندوب',
    badge: 'bg-amber-400/15 text-amber-300 border-amber-400/35',
    dot: 'bg-amber-400',
    bar: 'bg-amber-400',
  },
  delivered: {
    label: 'تم التسليم',
    fullLabel: 'تم التسليم بنجاح',
    badge: 'bg-teal-400/15 text-teal-300 border-teal-400/35',
    dot: 'bg-teal-400',
    bar: 'bg-teal-400',
  },
  postponed: {
    label: 'مؤجلة',
    fullLabel: 'مؤجلة بطلب العميل',
    badge: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    dot: 'bg-orange-400',
    bar: 'bg-orange-400',
  },
  returned: {
    label: 'مرتجعة',
    fullLabel: 'مرتجعة للمخزن',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    dot: 'bg-rose-400',
    bar: 'bg-rose-400',
  },
  returned_to_merchant: {
    label: 'تم التسليم للتاجر',
    fullLabel: 'مرتجع تم تسليمه للتاجر',
    badge: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    dot: 'bg-violet-400',
    bar: 'bg-violet-400',
  },
  cancelled: {
    label: 'ملغاة',
    fullLabel: 'ملغاة',
    badge: 'bg-zinc-500/15 text-zinc-400 border-zinc-500/30',
    dot: 'bg-zinc-400',
    bar: 'bg-zinc-500',
  },
};

export const ROLE_LABELS = {
  admin: 'مدير النظام',
  merchant: 'بوابة التاجر',
  courier: 'مندوب توصيل',
};

export function formatCurrency(amount) {
  const num = Number(amount) || 0;
  return `${num.toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ج.م`;
}

export function formatDateTime(str) {
  if (!str) return '—';
  const normalized = str.includes('T') ? str : str.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(str) {
  if (!str) return '—';
  const d = new Date(str.includes('T') ? str : `${str}T00:00:00`);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleDateString('ar-EG', { month: 'short', day: 'numeric' });
}

// A return handed back to the merchant keeps status 'returned' for the accounts; show it as its own state
export const displayStatus = (s) => (s?.status === 'returned' && s?.returned_to_merchant_at ? 'returned_to_merchant' : s?.status);
