import React from 'react';
import { STATUS_META } from '../lib/api';

export default function StatusBadge({ status, full = false }) {
  const meta = STATUS_META[status] || STATUS_META.pending;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${meta.badge}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {full ? meta.fullLabel : meta.label}
    </span>
  );
}
