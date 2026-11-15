/** QR-Code als SVG (Bibliothek `qrcode-generator` berechnet nur die Module; kein HTML-Text). */
import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/** UTF-8-Bytes als „Binärtext“ (ein Zeichen je Byte), wie ihn der Byte-Modus der Bibliothek erwartet. */
function utf8Binary(text: string): string {
  let out = '';
  for (const byte of new TextEncoder().encode(text)) out += String.fromCharCode(byte);
  return out;
}

export function qrModules(text: string): boolean[][] {
  const qr = qrcode(0, 'M');
  qr.addData(utf8Binary(text), 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

export function QrCode({ text, label, size = 240 }: { text: string; label: string; size?: number }) {
  const path = useMemo(() => {
    const modules = qrModules(text);
    let d = '';
    modules.forEach((row, r) =>
      row.forEach((dark, c) => {
        if (dark) d += `M${c + 4},${r + 4}h1v1h-1z`;
      }),
    );
    return { d, n: modules.length + 8 };
  }, [text]);
  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${path.n} ${path.n}`}
      shapeRendering="crispEdges"
      className="rounded-lg"
    >
      <rect width={path.n} height={path.n} style={{ fill: 'var(--qr-light)' }} />
      <path d={path.d} style={{ fill: 'var(--qr-dark)' }} />
    </svg>
  );
}
