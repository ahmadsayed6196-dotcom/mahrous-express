import React from 'react';

// Complete ISO/IEC 15417 Code-128 patterns (indices 0..106)
// Each string represents alternating bar & space widths (in modules)
const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

function encodeCode128B(rawText) {
  // Sanitize to printable ASCII 32..126 supported by Code-128B
  const text = String(rawText || 'BRQ-2026-100001').replace(/[^\x20-\x7E]/g, '');
  const codes = [104]; // Start Code B
  let checksum = 104;

  for (let i = 0; i < text.length; i++) {
    const val = text.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop

  return codes.map((c) => CODE128_PATTERNS[c]).join('');
}

// Standard ISO/IEC 15417 Code-128B SVG Barcode (physically scannable by laser & camera scanners)
export function BarcodeSvg({
  value = 'BRQ-2026-100001',
  height = 58,
  barWidth = 2,
  showText = true,
  className = '',
}) {
  const safeVal = String(value || '').trim() || 'BRQ-2026-100001';
  const pattern = encodeCode128B(safeVal);
  const unit = Math.max(1, Math.min(4, Number(barWidth) || 2));
  const quietZone = unit * 10;

  const rects = [];
  let x = quietZone;
  for (let i = 0; i < pattern.length; i++) {
    const w = Number(pattern[i]) * unit;
    if (i % 2 === 0) {
      rects.push(<rect key={i} x={x} y={4} width={w} height={height} fill="#000000" />);
    }
    x += w;
  }
  const totalWidth = x + quietZone;
  const totalHeight = height + (showText ? 22 : 8);

  return (
    <svg
      viewBox={`0 0 ${totalWidth} ${totalHeight}`}
      className={className}
      aria-label={`Code128 Barcode ${safeVal}`}
      role="img"
    >
      <rect width={totalWidth} height={totalHeight} fill="#ffffff" />
      {rects}
      {showText && (
        <text
          x={totalWidth / 2}
          y={height + 18}
          textAnchor="middle"
          fontFamily="monospace"
          fontSize="13"
          fontWeight="800"
          letterSpacing="2"
          fill="#0f172a"
        >
          {safeVal}
        </text>
      )}
    </svg>
  );
}

// Compact deterministic QR-style verification matrix SVG
export function QrMatrixSvg({ value = 'BRQ-2026-000000', size = 84 }) {
  const grid = 17;
  const cells = [];
  let seed = 2166136261;
  for (let i = 0; i < value.length; i++) {
    seed ^= value.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  const isFinder = (r, c) => {
    const inCorner = (rr, cc) => rr >= 0 && rr < 5 && cc >= 0 && cc < 5;
    const drawCorner = (rr, cc) =>
      rr === 0 || rr === 4 || cc === 0 || cc === 4 || (rr === 2 && cc === 2);
    if (inCorner(r, c)) return { finder: true, fill: drawCorner(r, c) };
    if (inCorner(r, grid - 1 - c)) return { finder: true, fill: drawCorner(r, grid - 1 - c) };
    if (inCorner(grid - 1 - r, c)) return { finder: true, fill: drawCorner(grid - 1 - r, c) };
    return { finder: false, fill: false };
  };

  for (let r = 0; r < grid; r++) {
    for (let c = 0; c < grid; c++) {
      const f = isFinder(r, c);
      let fill = f.fill;
      if (!f.finder) {
        const hash = Math.abs(Math.imul(seed ^ (r * 31 + c * 17), 2654435761));
        fill = hash % 11 < 5;
      }
      if (fill) {
        cells.push(<rect key={`${r}-${c}`} x={c + 1} y={r + 1} width={1} height={1} fill="#0f172a" />);
      }
    }
  }

  return (
    <svg width={size} height={size} viewBox={`0 0 ${grid + 2} ${grid + 2}`} className="rounded border border-slate-200 bg-white">
      <rect width="100%" height="100%" fill="#ffffff" />
      {cells}
    </svg>
  );
}
