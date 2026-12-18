// The QR code that a guest scans, drawn as SVG in the page's own ink colour.
import qrcode from 'qrcode-generator';

/** The dark modules of the QR code for `text`, and its size in modules (quiet zone excluded). */
export function qrModules(text: string): { size: number; dark: (r: number, c: number) => boolean } {
  const qr = qrcode(0, 'M'); // the smallest version that fits; medium error correction
  qr.addData(text, 'Byte');
  qr.make();
  return { size: qr.getModuleCount(), dark: (r, c) => qr.isDark(r, c) };
}

/** An <svg> of the code with a four-module quiet zone, scaled by its container. */
export function qrSvg(text: string): SVGSVGElement {
  const { size, dark } = qrModules(text);
  const total = size + 8;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${total} ${total}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.classList.add('qr');
  const back = document.createElementNS(ns, 'rect');
  back.setAttribute('width', String(total));
  back.setAttribute('height', String(total));
  back.setAttribute('class', 'qr-back');
  svg.append(back);
  let d = '';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) if (dark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  }
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  path.setAttribute('class', 'qr-ink');
  svg.append(path);
  return svg;
}
