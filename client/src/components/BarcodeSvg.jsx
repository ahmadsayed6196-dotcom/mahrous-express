import QRCode from 'qrcode';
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

// Code-128 with subset C (two digits per symbol) for runs of 4+ digits: tracking numbers are mostly digits,
// so the barcode gets ~20% fewer bars and each bar prints wider at the same size, which scanners read far more easily.
function encodeCode128(rawText) {
  const text = String(rawText || 'BRQ-2026-100001').replace(/[^\x20-\x7E]/g, '');
  const digitRun = (i) => {
    let j = i;
    while (j < text.length && text[j] >= '0' && text[j] <= '9') j++;
    return j - i;
  };
  const codes = [];
  let set = null;
  let i = 0;
  while (i < text.length) {
    const run = digitRun(i);
    if (run >= 4) {
      if (run % 2 === 1) {
        // odd run: one digit in B first, the rest as pairs in C
        if (set !== 'B') {
          codes.push(set === null ? 104 : 100);
          set = 'B';
        }
        codes.push(text.charCodeAt(i) - 32);
        i += 1;
      }
      if (set !== 'C') {
        codes.push(set === null ? 105 : 99);
        set = 'C';
      }
      const end = i + (run % 2 === 1 ? run - 1 : run);
      for (; i < end; i += 2) codes.push(Number(text.slice(i, i + 2)));
    } else {
      if (set !== 'B') {
        codes.push(set === null ? 104 : 100);
        set = 'B';
      }
      codes.push(text.charCodeAt(i) - 32);
      i += 1;
    }
  }
  const checksum = codes.reduce((sum, c, k) => sum + c * (k === 0 ? 1 : k), 0) % 103;
  codes.push(checksum, 106);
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
  const pattern = encodeCode128(safeVal);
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
      shapeRendering="crispEdges"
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

// Real, scannable QR code drawn as SVG squares (prints sharp, no images or HTML injection).
// Medium error correction so a slightly smudged print still scans.
export function QrMatrixSvg({ value = '', size = 84 }) {
  const { modules } = QRCode.create(String(value), { errorCorrectionLevel: 'M' });
  const n = modules.size;
  const cells = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (modules.get(r, c)) cells.push(<rect key={`${r}-${c}`} x={c + 2} y={r + 2} width={1.02} height={1.02} fill="#000" />);
    }
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n + 4} ${n + 4}`} shapeRendering="crispEdges" className="bg-white" role="img" aria-label={`QR: ${value}`}>
      <rect width="100%" height="100%" fill="#ffffff" />
      {cells}
    </svg>
  );
}
