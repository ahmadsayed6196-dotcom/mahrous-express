import React from 'react';

// A&A brand mark: the "&" drawn as a delivery route that ends at the customer (teal dot).
// `detail` adds the road markings; keep it off below ~64px where they turn to noise.
const ROUTE = 'M346 322 C326 368 292 412 226 416 C140 420 114 334 176 284 L274 204 C318 168 304 102 242 104 C176 106 168 180 214 226 L404 420';

export default function BrandMark({ size = 40, detail = size >= 64, tile = true, mono = false, className = '', title = 'A&A للشحن' }) {
  const ink = mono ? '#000' : '#0E1726';
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" className={className} role="img" aria-label={title}>
      {tile && <rect width="512" height="512" rx="116" fill="#F5A623" />}
      <g transform="translate(31.6 40.3) scale(0.7932)">
        <path d={ROUTE} fill="none" stroke={ink} strokeWidth={detail ? 62 : 76} strokeLinecap="round" strokeLinejoin="round" />
        {detail && <path d={ROUTE} fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeDasharray="22 20" opacity=".9" />}
        <circle cx="404" cy="420" r={detail ? 44 : 50} fill={mono ? '#fff' : '#2DD4BF'} stroke={ink} strokeWidth={detail ? 18 : 22} />
      </g>
    </svg>
  );
}
