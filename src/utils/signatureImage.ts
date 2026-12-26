import { isValidProfileSignatureUrl, isValidProfileStampUrl } from '../services/userProfile';

export interface SignaturePoint {
  x: number;
  y: number;
}

export interface SignatureStroke {
  points: SignaturePoint[];
}

export type SignatureInkId = 'black' | 'blue' | 'navy';

export const SIGNATURE_INK_OPTIONS: {
  id: SignatureInkId;
  label: string;
  hex: string;
}[] = [
  { id: 'black', label: 'ខ្មៅ', hex: '#111827' },
  { id: 'blue', label: 'ខៀវ', hex: '#1d4ed8' },
  { id: 'navy', label: 'ខៀវចាស់', hex: '#0f2d6b' },
];

export function getSignatureInkHex(inkId: SignatureInkId): string {
  return (
    SIGNATURE_INK_OPTIONS.find((item) => item.id === inkId)?.hex || '#1d4ed8'
  );
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = () => {
        const fallback = new Image();
        fallback.onload = () => resolve(fallback);
        fallback.onerror = () =>
          reject(new Error('មិនអាចអានឯកសាររូបភាពនេះបានទេ។'));
        fallback.src = String(reader.result || '');
      };
      reader.onerror = () =>
        reject(new Error('មិនអាចអានឯកសាររូបភាពនេះបានទេ។'));
      reader.readAsDataURL(file);
    };
    img.src = objectUrl;
  });
}

function fitCanvasToMaxBytes(sourceCanvas: HTMLCanvasElement): string {
  const maxWidths = [520, 440, 360, 280, 220];
  const out = document.createElement('canvas');
  const ctx = out.getContext('2d');
  if (!ctx) {
    throw new Error('កម្មវិធី Browser មិនគាំទ្រការបំលែងហត្ថលេខាទេ។');
  }

  for (const maxW of maxWidths) {
    const scale = Math.min(1, maxW / sourceCanvas.width);
    const targetW = Math.max(1, Math.round(sourceCanvas.width * scale));
    const targetH = Math.max(1, Math.round(sourceCanvas.height * scale));
    out.width = targetW;
    out.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
    const dataUrl = out.toDataURL('image/png');
    if (dataUrl.length <= 98000 && isValidProfileSignatureUrl(dataUrl)) {
      return dataUrl;
    }
  }

  throw new Error('ទំហំហត្ថលេខាធំពេក។ សូមសាកល្បងថត ឬគូរម្តងទៀត។');
}

export function drawStrokesOnContext(
  ctx: CanvasRenderingContext2D,
  strokes: SignatureStroke[],
  colorHex: string,
  lineWidth = 3.2
): void {
  ctx.save();
  ctx.strokeStyle = colorHex;
  ctx.fillStyle = colorHex;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of strokes) {
    const pts = stroke.points;
    if (pts.length === 0) continue;
    if (pts.length === 1) {
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, lineWidth * 0.55, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) * 0.5;
      const midY = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

export function renderStrokesToTransparentPng(
  strokes: SignatureStroke[],
  colorHex: string
): string | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const stroke of strokes) {
    for (const p of stroke.points) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

  const pad = 12;
  const contentW = Math.max(24, maxX - minX + pad * 2);
  const contentH = Math.max(20, maxY - minY + pad * 2);
  const maxDimW = 500;
  const maxDimH = 200;
  const scale = Math.min(2, maxDimW / contentW, maxDimH / contentH);

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(contentW * scale));
  canvas.height = Math.max(1, Math.round(contentH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.scale(scale, scale);
  ctx.translate(-minX + pad, -minY + pad);
  drawStrokesOnContext(ctx, strokes, colorHex, 3.3);

  return fitCanvasToMaxBytes(canvas);
}

/**
 * Extracts a clean, auto-cropped transparent alpha mask canvas from a photo or PNG
 * of a handwritten signature on paper. Removes white/shadowed paper backgrounds
 * automatically so the teacher's ink looks crisp on any report.
 */
export async function extractSignatureAlphaMaskFromFile(
  file: File
): Promise<HTMLCanvasElement> {
  if (!file.type.startsWith('image/')) {
    throw new Error('សូមជ្រើសរើសឯកសាររូបភាព (JPG, PNG ឬ WebP)។');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('ទំហំរូបភាពធំពេក (> 20MB)។ សូមជ្រើសរើសរូបភាពតូចជាងនេះ។');
  }

  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error('រូបភាពមិនត្រឹមត្រូវទេ។ សូមសាកល្បងរូបភាពផ្សេងទៀត។');
  }

  const maxSide = 960;
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d');
  if (!ctx) {
    throw new Error('កម្មវិធី Browser មិនគាំទ្រការដំណើរការរូបភាពទេ។');
  }
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Detect if the uploaded image already has meaningful transparency (e.g. PNG cutout)
  let transparentCount = 0;
  const totalPixels = w * h;
  for (let i = 3; i < data.length; i += 4 * 4) {
    if (data[i] < 220) transparentCount++;
  }
  const hasTransparency = transparentCount > totalPixels * 0.025;

  const maskData = new Uint8ClampedArray(data.length);
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let inkFound = false;

  if (hasTransparency) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const a = data[idx + 3];
        if (a > 24) {
          maskData[idx] = 0;
          maskData[idx + 1] = 0;
          maskData[idx + 2] = 0;
          maskData[idx + 3] = a;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
          inkFound = true;
        }
      }
    }
  } else {
    // Estimate local/global paper brightness using border & sampled luminance histogram
    const hist = new Uint32Array(256);
    const step = Math.max(1, Math.floor(totalPixels / 25000));
    let sampled = 0;
    for (let p = 0; p < totalPixels; p += step) {
      const idx = p * 4;
      const lum = Math.round(
        0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
      );
      hist[lum]++;
      sampled++;
    }
    // 80th percentile approximates clean paper luminance even under uneven lighting
    let acc = 0;
    let paperLum = 225;
    for (let l = 0; l < 256; l++) {
      acc += hist[l];
      if (acc >= sampled * 0.8) {
        paperLum = Math.max(130, l);
        break;
      }
    }

    // Build coarse grid (local background estimation) to cancel paper shadows cleanly
    const gridCols = 16;
    const gridRows = 16;
    const cellW = Math.max(1, Math.ceil(w / gridCols));
    const cellH = Math.max(1, Math.ceil(h / gridRows));
    const cellBg = new Float32Array(gridCols * gridRows);

    for (let gy = 0; gy < gridRows; gy++) {
      for (let gx = 0; gx < gridCols; gx++) {
        const vals: number[] = [];
        const xStart = gx * cellW;
        const yStart = gy * cellH;
        const xEnd = Math.min(w, xStart + cellW);
        const yEnd = Math.min(h, yStart + cellH);
        const sampleStep = Math.max(1, Math.floor(Math.min(cellW, cellH) / 6));
        for (let y = yStart; y < yEnd; y += sampleStep) {
          for (let x = xStart; x < xEnd; x += sampleStep) {
            const idx = (y * w + x) * 4;
            const lum =
              0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            vals.push(lum);
          }
        }
        if (vals.length > 0) {
          vals.sort((a, b) => a - b);
          const pick = Math.min(vals.length - 1, Math.floor(vals.length * 0.85));
          cellBg[gy * gridCols + gx] = Math.max(paperLum * 0.72, vals[pick]);
        } else {
          cellBg[gy * gridCols + gx] = paperLum;
        }
      }
    }

    for (let y = 0; y < h; y++) {
      const gy = Math.min(gridRows - 1, Math.floor(y / cellH));
      for (let x = 0; x < w; x++) {
        const gx = Math.min(gridCols - 1, Math.floor(x / cellW));
        const bg = cellBg[gy * gridCols + gx];
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const diff = bg - lum;
        // Ink pixels also retain slight saturation (blue/navy ink on white paper)
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const satBoost = (maxC - minC) * 0.35;
        const score = diff + satBoost;

        if (score > 26) {
          const norm = Math.min(1, (score - 26) / 62);
          const alpha = Math.round(Math.pow(norm, 0.85) * 255);
          maskData[idx] = 0;
          maskData[idx + 1] = 0;
          maskData[idx + 2] = 0;
          maskData[idx + 3] = alpha;
          if (alpha > 75) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
            inkFound = true;
          }
        }
      }
    }
  }

  if (!inkFound || maxX <= minX || maxY <= minY) {
    throw new Error(
      'រកមិនឃើញហត្ថលេខាច្បាស់ទេ។ សូមថតលើក្រដាសសដែលមានពន្លឺគ្រប់គ្រាន់។'
    );
  }

  const pad = Math.max(8, Math.round(Math.max(maxX - minX, maxY - minY) * 0.04));
  const cx0 = Math.max(0, minX - pad);
  const cy0 = Math.max(0, minY - pad);
  const cx1 = Math.min(w, maxX + pad + 1);
  const cy1 = Math.min(h, maxY + pad + 1);
  const cw = Math.max(1, cx1 - cx0);
  const ch = Math.max(1, cy1 - cy0);

  const maskFull = document.createElement('canvas');
  maskFull.width = w;
  maskFull.height = h;
  const mctx = maskFull.getContext('2d');
  if (!mctx) throw new Error('កម្មវិធី Browser មិនគាំទ្រ Canvas ទេ។');
  mctx.putImageData(new ImageData(maskData, w, h), 0, 0);

  const cropped = document.createElement('canvas');
  cropped.width = cw;
  cropped.height = ch;
  const cctx = cropped.getContext('2d');
  if (!cctx) throw new Error('កម្មវិធី Browser មិនគាំទ្រ Canvas ទេ។');
  cctx.drawImage(maskFull, cx0, cy0, cw, ch, 0, 0, cw, ch);

  return cropped;
}

export function tintAlphaMaskToTransparentPng(
  alphaMask: HTMLCanvasElement,
  colorHex: string
): string {
  const w = alphaMask.width;
  const h = alphaMask.height;
  const tinted = document.createElement('canvas');
  tinted.width = w;
  tinted.height = h;
  const ctx = tinted.getContext('2d');
  if (!ctx) {
    throw new Error('កម្មវិធី Browser មិនគាំទ្រ Canvas ទេ។');
  }
  ctx.drawImage(alphaMask, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = colorHex;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  return fitCanvasToMaxBytes(tinted);
}

export type StampColorMode = 'original' | 'red' | 'blue' | 'navy';

export const STAMP_COLOR_OPTIONS: {
  id: StampColorMode;
  label: string;
  hex: string;
}[] = [
  { id: 'original', label: 'ពណ៌ដើម', hex: '' },
  { id: 'red', label: 'ក្រហម', hex: '#dc2626' },
  { id: 'blue', label: 'ខៀវ', hex: '#1d4ed8' },
  { id: 'navy', label: 'ខៀវចាស់', hex: '#0f2d6b' },
];

function fitStampCanvasToMaxBytes(sourceCanvas: HTMLCanvasElement): string {
  const maxSides = [420, 360, 300, 250, 210, 176];
  const out = document.createElement('canvas');
  const ctx = out.getContext('2d');
  if (!ctx) {
    throw new Error('កម្មវិធី Browser មិនគាំទ្រការបំលែងត្រាទេ។');
  }

  for (const maxSide of maxSides) {
    const scale = Math.min(1, maxSide / Math.max(sourceCanvas.width, sourceCanvas.height));
    const targetW = Math.max(1, Math.round(sourceCanvas.width * scale));
    const targetH = Math.max(1, Math.round(sourceCanvas.height * scale));
    out.width = targetW;
    out.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
    const dataUrl = out.toDataURL('image/png');
    if (dataUrl.length <= 130000 && isValidProfileStampUrl(dataUrl)) {
      return dataUrl;
    }
  }

  throw new Error('ទំហំរូបភាពត្រាធំពេក។ សូមសាកល្បងថត ឬកាត់រូបភាពជិតជាងនេះ។');
}

/**
 * Removes white/shadowed paper background from a photo of an official school
 * stamp while preserving its original ink color (red, blue, purple, etc.) and
 * auto-cropping tightly around the stamp.
 */
export async function extractStampCutoutFromFile(
  file: File
): Promise<HTMLCanvasElement> {
  if (!file.type.startsWith('image/')) {
    throw new Error('សូមជ្រើសរើសឯកសាររូបភាព (JPG, PNG ឬ WebP)។');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('ទំហំរូបភាពធំពេក (> 20MB)។ សូមជ្រើសរើសរូបភាពតូចជាងនេះ។');
  }

  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error('រូបភាពមិនត្រឹមត្រូវទេ។ សូមសាកល្បងរូបភាពផ្សេងទៀត។');
  }

  const maxSide = 760;
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d');
  if (!ctx) {
    throw new Error('កម្មវិធី Browser មិនគាំទ្រការដំណើរការរូបភាពទេ។');
  }
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Check if image already has meaningful transparency (PNG cutout)
  let transparentCount = 0;
  const totalPixels = w * h;
  for (let i = 3; i < data.length; i += 4 * 4) {
    if (data[i] < 220) transparentCount++;
  }
  const hasTransparency = transparentCount > totalPixels * 0.025;

  const outData = new Uint8ClampedArray(data.length);
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let inkFound = false;

  if (hasTransparency) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const a = data[idx + 3];
        if (a > 24) {
          outData[idx] = data[idx];
          outData[idx + 1] = data[idx + 1];
          outData[idx + 2] = data[idx + 2];
          outData[idx + 3] = a;
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
          inkFound = true;
        }
      }
    }
  } else {
    const hist = new Uint32Array(256);
    const step = Math.max(1, Math.floor(totalPixels / 25000));
    let sampled = 0;
    for (let p = 0; p < totalPixels; p += step) {
      const idx = p * 4;
      const lum = Math.round(
        0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]
      );
      hist[lum]++;
      sampled++;
    }
    let acc = 0;
    let paperLum = 230;
    for (let l = 0; l < 256; l++) {
      acc += hist[l];
      if (acc >= sampled * 0.8) {
        paperLum = Math.max(135, l);
        break;
      }
    }

    // Coarse 12x12 local illumination grid to remove uneven shadows
    const gridCols = 12;
    const gridRows = 12;
    const cellW = Math.max(1, Math.ceil(w / gridCols));
    const cellH = Math.max(1, Math.ceil(h / gridRows));
    const cellBgR = new Float32Array(gridCols * gridRows);
    const cellBgG = new Float32Array(gridCols * gridRows);
    const cellBgB = new Float32Array(gridCols * gridRows);
    const cellBgLum = new Float32Array(gridCols * gridRows);

    for (let gy = 0; gy < gridRows; gy++) {
      for (let gx = 0; gx < gridCols; gx++) {
        const rs: number[] = [];
        const gs: number[] = [];
        const bs: number[] = [];
        const ls: number[] = [];
        const xStart = gx * cellW;
        const yStart = gy * cellH;
        const xEnd = Math.min(w, xStart + cellW);
        const yEnd = Math.min(h, yStart + cellH);
        const sampleStep = Math.max(1, Math.floor(Math.min(cellW, cellH) / 6));
        for (let y = yStart; y < yEnd; y += sampleStep) {
          for (let x = xStart; x < xEnd; x += sampleStep) {
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            rs.push(r);
            gs.push(g);
            bs.push(b);
            ls.push(0.299 * r + 0.587 * g + 0.114 * b);
          }
        }
        const gIdx = gy * gridCols + gx;
        if (ls.length > 0) {
          const sortedL = [...ls].sort((a, b) => a - b);
          const sortedR = [...rs].sort((a, b) => a - b);
          const sortedG = [...gs].sort((a, b) => a - b);
          const sortedB = [...bs].sort((a, b) => a - b);
          const pick = Math.min(ls.length - 1, Math.floor(ls.length * 0.85));
          cellBgLum[gIdx] = Math.max(paperLum * 0.72, sortedL[pick]);
          cellBgR[gIdx] = Math.max(130, sortedR[pick]);
          cellBgG[gIdx] = Math.max(130, sortedG[pick]);
          cellBgB[gIdx] = Math.max(130, sortedB[pick]);
        } else {
          cellBgLum[gIdx] = paperLum;
          cellBgR[gIdx] = paperLum;
          cellBgG[gIdx] = paperLum;
          cellBgB[gIdx] = paperLum;
        }
      }
    }

    for (let y = 0; y < h; y++) {
      const gy = Math.min(gridRows - 1, Math.floor(y / cellH));
      for (let x = 0; x < w; x++) {
        const gx = Math.min(gridCols - 1, Math.floor(x / cellW));
        const gIdx = gy * gridCols + gx;
        const bgLum = cellBgLum[gIdx];
        const bgR = cellBgR[gIdx];
        const bgG = cellBgG[gIdx];
        const bgB = cellBgB[gIdx];

        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];

        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const lumDiff = bgLum - lum;
        // Strong boost for colored stamp ink (red/blue/purple) on white/gray paper
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC - minC;
        const colorDist = Math.hypot(bgR - r, bgG - g, bgB - b) * 0.48;
        const score = Math.max(lumDiff + sat * 0.65, colorDist + sat * 0.35);

        if (score > 28) {
          const norm = Math.min(1, (score - 28) / 58);
          const alpha = Math.round(Math.pow(norm, 0.78) * 255);
          // Mild saturation enhancement to keep stamp ink crisp & vivid on white paper
          const gray = lum;
          const boost = 1.18;
          outData[idx] = Math.max(0, Math.min(255, Math.round(gray + (r - gray) * boost)));
          outData[idx + 1] = Math.max(0, Math.min(255, Math.round(gray + (g - gray) * boost)));
          outData[idx + 2] = Math.max(0, Math.min(255, Math.round(gray + (b - gray) * boost)));
          outData[idx + 3] = alpha;

          if (alpha > 80) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
            inkFound = true;
          }
        }
      }
    }
  }

  if (!inkFound || maxX <= minX || maxY <= minY) {
    throw new Error(
      'រកមិនឃើញរូបត្រាច្បាស់ទេ។ សូមថតលើក្រដាសសដែលមានពន្លឺគ្រប់គ្រាន់។'
    );
  }

  const pad = Math.max(8, Math.round(Math.max(maxX - minX, maxY - minY) * 0.035));
  const cx0 = Math.max(0, minX - pad);
  const cy0 = Math.max(0, minY - pad);
  const cx1 = Math.min(w, maxX + pad + 1);
  const cy1 = Math.min(h, maxY + pad + 1);
  const cw = Math.max(1, cx1 - cx0);
  const ch = Math.max(1, cy1 - cy0);

  const full = document.createElement('canvas');
  full.width = w;
  full.height = h;
  const fctx = full.getContext('2d');
  if (!fctx) throw new Error('កម្មវិធី Browser មិនគាំទ្រ Canvas ទេ។');
  fctx.putImageData(new ImageData(outData, w, h), 0, 0);

  const cropped = document.createElement('canvas');
  cropped.width = cw;
  cropped.height = ch;
  const cctx = cropped.getContext('2d');
  if (!cctx) throw new Error('កម្មវិធី Browser មិនគាំទ្រ Canvas ទេ។');
  cctx.drawImage(full, cx0, cy0, cw, ch, 0, 0, cw, ch);

  return cropped;
}

export function renderStampCutoutToTransparentPng(
  cutoutCanvas: HTMLCanvasElement,
  colorMode: StampColorMode = 'original'
): string {
  const opt = STAMP_COLOR_OPTIONS.find((o) => o.id === colorMode);
  if (!opt || colorMode === 'original' || !opt.hex) {
    return fitStampCanvasToMaxBytes(cutoutCanvas);
  }

  const tinted = document.createElement('canvas');
  tinted.width = cutoutCanvas.width;
  tinted.height = cutoutCanvas.height;
  const ctx = tinted.getContext('2d');
  if (!ctx) {
    throw new Error('កម្មវិធី Browser មិនគាំទ្រ Canvas ទេ។');
  }
  ctx.drawImage(cutoutCanvas, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = opt.hex;
  ctx.fillRect(0, 0, tinted.width, tinted.height);
  ctx.globalCompositeOperation = 'source-over';

  return fitStampCanvasToMaxBytes(tinted);
}
