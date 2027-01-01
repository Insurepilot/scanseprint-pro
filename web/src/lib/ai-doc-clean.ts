/**
 * Free 100% Browser-Side AI Document & ID Card Cleaner (₹0 cost, zero uploads!)
 * Performs:
 *  1) Smart edge-trim / auto-crop to isolate card/document region
 *  2) Adaptive local illumination normalization (removes yellow/grey phone shadows)
 *  3) Unsharp-mask text sharpening convolution (makes Aadhaar/PAN text razor sharp)
 *  4) Optional Color-Enhance or Crisp Xerox B&W high-contrast output
 */

export type DocCleanMode = 'color-clean' | 'bw-xerox' | 'original';

export interface EnhanceOptions {
  mode: DocCleanMode;
  autoCrop?: boolean;
  brightnessBoost?: number; // 0..40
  contrastBoost?: number; // 1.0..1.8
  sharpen?: boolean;
}

/**
 * Samples border luminance and crops out uniform outer desk/bed/background margins.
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

  // Estimate background luminance from outer 4% border
  let borderSum = 0;
  let borderCount = 0;
  const stepX = Math.max(1, Math.floor(width / 40));
  const stepY = Math.max(1, Math.floor(height / 40));
  for (let x = 0; x < width; x += stepX) {
    borderSum += lum(x, 0) + lum(x, height - 1);
    borderCount += 2;
  }
  for (let y = 0; y < height; y += stepY) {
    borderSum += lum(0, y) + lum(width - 1, y);
    borderCount += 2;
  }
  const bgLum = borderSum / Math.max(1, borderCount);

  const isForeground = (x: number, y: number) => Math.abs(lum(x, y) - bgLum) > 26;

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  let fgHits = 0;

  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      if (isForeground(x, y)) {
        fgHits++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  // Only crop if we found a sensible document region (20%–96% of frame)
  const cw = maxX - minX;
  const ch = maxY - minY;
  if (fgHits < 200 || cw < width * 0.25 || ch < height * 0.2) {
    return { sx: 0, sy: 0, sw: width, sh: height };
  }

  const padX = Math.round(cw * 0.02);
  const padY = Math.round(ch * 0.02);
  const sx = Math.max(0, minX - padX);
  const sy = Math.max(0, minY - padY);
  const ex = Math.min(width, maxX + padX);
  const ey = Math.min(height, maxY + padY);
  return { sx, sy, sw: Math.max(10, ex - sx), sh: Math.max(10, ey - sy) };
}

/**
 * Simple 3x3 unsharp mask to make ID card micro-text crisp and readable.
 */
function applyUnsharpMask(imgData: ImageData, amount = 0.55) {
  const { width, height, data } = imgData;
  const copy = new Uint8ClampedArray(data);
  const idx = (x: number, y: number) => (y * width + x) * 4;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const c = idx(x, y);
      for (let ch = 0; ch < 3; ch++) {
        const blurred =
          (copy[idx(x - 1, y - 1) + ch] +
            copy[idx(x, y - 1) + ch] +
            copy[idx(x + 1, y - 1) + ch] +
            copy[idx(x - 1, y) + ch] +
            copy[c + ch] * 2 +
            copy[idx(x + 1, y) + ch] +
            copy[idx(x - 1, y + 1) + ch] +
            copy[idx(x, y + 1) + ch] +
            copy[idx(x + 1, y + 1) + ch]) /
          10;
        const val = copy[c + ch] + (copy[c + ch] - blurred) * amount;
        data[c + ch] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
    }
  }
}

/**
 * Cleans and enhances a document or ID card photo completely client-side.
 * Returns both a JPEG Blob (ready for upload or PDF embed) and a DataURL preview.
 */
export async function cleanDocumentImage(
  file: File,
  opts: EnhanceOptions
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number; cropped: boolean }> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) throw new Error('Canvas not supported');
  srcCtx.fillStyle = '#ffffff';
  srcCtx.fillRect(0, 0, w, h);
  srcCtx.drawImage(bitmap, 0, 0, w, h);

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
  const outCtx = outCanvas.getContext('2d');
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
    const imgData = outCtx.getImageData(0, 0, bounds.sw, bounds.sh);
    const d = imgData.data;

    // Build illumination estimate via percentile white-point stretch
    const lums: number[] = [];
    for (let i = 0; i < d.length; i += 16) {
      lums.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    }
    lums.sort((a, b) => a - b);
    const pLow = lums[Math.floor(lums.length * 0.04)] ?? 0;
    const pHigh = Math.max(pLow + 35, lums[Math.floor(lums.length * 0.94)] ?? 240);
    const brightness = opts.brightnessBoost ?? 12;
    const contrast = opts.contrastBoost ?? (opts.mode === 'bw-xerox' ? 1.48 : 1.18);

    for (let i = 0; i < d.length; i += 4) {
      if (opts.mode === 'bw-xerox') {
        const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        // Normalize paper background to pure crisp white, ink to sharp dark grey/black
        const norm = ((y - pLow) / (pHigh - pLow)) * 255;
        let v = (norm - 128) * contrast + 128 + brightness;
        // Soft threshold pushes off-white shadows cleanly to #FFFFFF
        if (v > 205) v = 255;
        if (v < 35) v = 0;
        const cl = v < 0 ? 0 : v > 255 ? 255 : v;
        d[i] = cl;
        d[i + 1] = cl;
        d[i + 2] = cl;
      } else {
        // Color clean: normalize channels gently against paper white point to kill yellow phone tint
        for (let c = 0; c < 3; c++) {
          const norm = ((d[i + c] - pLow * 0.65) / (pHigh - pLow * 0.65)) * 255;
          let v = (norm - 128) * contrast + 128 + brightness * 0.6;
          if (v > 246) v = 255;
          d[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
        }
      }
    }

    if (opts.sharpen !== false) {
      applyUnsharpMask(imgData, opts.mode === 'bw-xerox' ? 0.85 : 0.5);
    }
    outCtx.putImageData(imgData, 0, 0);
  }

  const blob: Blob = await new Promise((resolve, reject) =>
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image enhance failed'))),
      'image/jpeg',
      0.92
    )
  );
  const dataUrl = outCanvas.toDataURL('image/jpeg', 0.85);
  return { blob, dataUrl, width: bounds.sw, height: bounds.sh, cropped };
}
