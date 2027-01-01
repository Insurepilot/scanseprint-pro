/**
 * PrintPay — Free 100% Browser-Side AI Document & ID Card Cleaner
 * Fixed & hardened against black-canvas rendering issues:
 *  - Uses standard HTMLImageElement decoding (handles mobile EXIF + GPU reliably)
 *  - Safe conservative auto-crop (never trims to empty/black region)
 *  - Gentle illumination normalization & white-point balance (NO harsh black crush)
 *  - Automatic mean-luminance safety guard (guarantees output is never blank/black!)
 */

export type DocCleanMode = 'color-clean' | 'bw-xerox' | 'original';

export interface EnhanceOptions {
  mode: DocCleanMode;
  autoCrop?: boolean;
  sharpen?: boolean;
}

/**
 * Loads an image File reliably via HTMLImageElement + ObjectURL.
 */
function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not decode image: ${file.name}`));
    };
    img.src = url;
  });
}

/**
 * Conservative edge-trim that removes uniform outer desk margins without cutting card content.
 */
function detectContentBounds(imgData: ImageData): {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
} {
  const { width, height, data } = imgData;
  const lum = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  };

  let borderSum = 0;
  let borderCount = 0;
  const stepX = Math.max(1, Math.floor(width / 32));
  const stepY = Math.max(1, Math.floor(height / 32));
  for (let x = 0; x < width; x += stepX) {
    borderSum += lum(x, 0) + lum(x, height - 1);
    borderCount += 2;
  }
  for (let y = 0; y < height; y += stepY) {
    borderSum += lum(0, y) + lum(width - 1, y);
    borderCount += 2;
  }
  const bgLum = borderSum / Math.max(1, borderCount);

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let hits = 0;

  for (let y = 0; y < height; y += 3) {
    for (let x = 0; x < width; x += 3) {
      if (Math.abs(lum(x, y) - bgLum) > 28) {
        hits++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const cw = maxX - minX;
  const ch = maxY - minY;
  // Reject bogus crops (too small or almost whole frame)
  if (hits < 150 || cw < width * 0.35 || ch < height * 0.3) {
    return { sx: 0, sy: 0, sw: width, sh: height };
  }

  const padX = Math.round(cw * 0.03);
  const padY = Math.round(ch * 0.03);
  const sx = Math.max(0, minX - padX);
  const sy = Math.max(0, minY - padY);
  const ex = Math.min(width, maxX + padX);
  const ey = Math.min(height, maxY + padY);
  return { sx, sy, sw: Math.max(40, ex - sx), sh: Math.max(40, ey - sy) };
}

/**
 * Safe 3x3 unsharp mask sharpening for readable ID text.
 */
function applyUnsharpMask(imgData: ImageData, amount = 0.4) {
  const { width, height, data } = imgData;
  const copy = new Uint8ClampedArray(data);
  const rowStride = width * 4;

  for (let y = 1; y < height - 1; y++) {
    const rowOff = y * rowStride;
    for (let x = 1; x < width - 1; x++) {
      const c = rowOff + x * 4;
      for (let ch = 0; ch < 3; ch++) {
        const up = copy[c - rowStride + ch];
        const down = copy[c + rowStride + ch];
        const left = copy[c - 4 + ch];
        const right = copy[c + 4 + ch];
        const center = copy[c + ch];
        const lap = center * 4 - up - down - left - right;
        const val = center + lap * amount * 0.28;
        data[c + ch] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
      data[c + 3] = 255;
    }
  }
}

function computeMeanLum(data: Uint8ClampedArray): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 16) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    count++;
  }
  return count ? sum / count : 128;
}

/**
 * Cleans and enhances a document or ID card photo completely client-side.
 */
export async function cleanDocumentImage(
  file: File,
  opts: EnhanceOptions
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number; cropped: boolean }> {
  const img = await loadImageElement(file);
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 600;

  const maxDim = 1280;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx) throw new Error('Canvas not supported');
  srcCtx.fillStyle = '#ffffff';
  srcCtx.fillRect(0, 0, w, h);
  srcCtx.drawImage(img, 0, 0, w, h);

  let bounds = { sx: 0, sy: 0, sw: w, sh: h };
  let cropped = false;
  if (opts.autoCrop) {
    const rawData = srcCtx.getImageData(0, 0, w, h);
    const detected = detectContentBounds(rawData);
    if (detected.sw < w * 0.94 || detected.sh < h * 0.94) {
      bounds = detected;
      cropped = true;
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = bounds.sw;
  outCanvas.height = bounds.sh;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Canvas not supported');
  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, bounds.sw, bounds.sh);
  outCtx.drawImage(
    srcCanvas,
    bounds.sx,
    bounds.sy,
    bounds.sw,
    bounds.sh,
    0,
    0,
    bounds.sw,
    bounds.sh
  );

  if (opts.mode !== 'original') {
    const origData = outCtx.getImageData(0, 0, bounds.sw, bounds.sh);
    const origMean = computeMeanLum(origData.data);
    const imgData = new ImageData(
      new Uint8ClampedArray(origData.data),
      bounds.sw,
      bounds.sh
    );
    const d = imgData.data;

    // Sample luminance distribution safely
    const lums: number[] = [];
    for (let i = 0; i < d.length; i += 20) {
      lums.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    }
    lums.sort((a, b) => a - b);
    const pLow = lums[Math.floor(lums.length * 0.02)] ?? 0;
    const pHigh = lums[Math.floor(lums.length * 0.96)] ?? 245;
    const span = Math.max(80, pHigh - pLow);

    for (let i = 0; i < d.length; i += 4) {
      d[i + 3] = 255;
      if (opts.mode === 'bw-xerox') {
        const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        // Gentle white-paper lift + readable dark text (no harsh black crush!)
        const stretched = Math.max(0, Math.min(255, ((y - pLow) / span) * 255));
        const lifted = Math.min(255, Math.pow(stretched / 255, 0.78) * 255);
        const out = Math.max(0, Math.min(255, (lifted - 128) * 1.25 + 138));
        d[i] = out;
        d[i + 1] = out;
        d[i + 2] = out;
      } else {
        // Color clean: brighten shadows, preserve natural skin/logo colors
        for (let c = 0; c < 3; c++) {
          const stretched = Math.max(0, Math.min(255, ((d[i + c] - pLow * 0.5) / Math.max(90, pHigh - pLow * 0.5)) * 255));
          const lifted = Math.min(255, Math.pow(stretched / 255, 0.88) * 255 + 6);
          const out = Math.max(0, Math.min(255, (lifted - 128) * 1.12 + 132));
          d[i + c] = out;
        }
      }
    }

    if (opts.sharpen !== false) {
      applyUnsharpMask(imgData, opts.mode === 'bw-xerox' ? 0.55 : 0.35);
    }

    // Safety guard: never allow enhancement to produce a dark/black image
    const newMean = computeMeanLum(imgData.data);
    if (newMean >= 35 || origMean < 30) {
      outCtx.putImageData(imgData, 0, 0);
    } else {
      outCtx.putImageData(origData, 0, 0);
    }
  }

  const dataUrl = outCanvas.toDataURL('image/jpeg', 0.9);
  const blob: Blob = await new Promise((resolve, reject) =>
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image export failed'))),
      'image/jpeg',
      0.92
    )
  );
  return { blob, dataUrl, width: bounds.sw, height: bounds.sh, cropped };
}
