import qrcode from 'qrcode-generator';

/**
 * Generates an offline scalable SVG string for the given payload using qrcode-generator.
 * Zero external network calls are made.
 */
export function generateQrSvg(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text || ' ');
  qr.make();
  const count = qr.getModuleCount();
  const margin = 3;
  const size = count + margin * 2;

  const rects: string[] = [];
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        rects.push(`<rect x="${c + margin}" y="${r + margin}" width="1" height="1"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${size}" height="${size}" fill="#ffffff"/><g fill="#0f172a">${rects.join('')}</g></svg>`;
}

export function generateQrDataUri(text: string): string {
  const svg = generateQrSvg(text);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
