import { PDFDocument, rgb } from 'pdf-lib';

/**
 * Counts pages in a PDF file completely client-side using pdf-lib.
 * No external worker URL needed, works 100% offline inside the browser.
 */
export async function countPdfPagesClient(file: File): Promise<number> {
  try {
    if (file.type.startsWith('image/')) return 1;
    const arrayBuffer = await file.arrayBuffer();
    const doc = await PDFDocument.load(arrayBuffer, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    return Math.max(1, doc.getPageCount());
  } catch {
    return 1;
  }
}

/**
 * Converts one or more image files into a clean A4 PDF.
 */
export async function imagesToPdf(files: File[], fitMargin = 20): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const A4_W = 595.28;
  const A4_H = 841.89;

  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let img;
    if (file.type === 'image/png') {
      img = await pdfDoc.embedPng(bytes);
    } else if (file.type === 'image/jpeg' || file.type === 'image/jpg') {
      img = await pdfDoc.embedJpg(bytes);
    } else {
      // Convert WebP or other raster format to JPEG via canvas
      const jpegBytes = await rasterToJpegBytes(file, 0.92);
      img = await pdfDoc.embedJpg(jpegBytes);
    }

    const page = pdfDoc.addPage([A4_W, A4_H]);
    const availW = A4_W - fitMargin * 2;
    const availH = A4_H - fitMargin * 2;
    const scale = Math.min(availW / img.width, availH / img.height, 1);
    const drawW = img.width * scale;
    const drawH = img.height * scale;

    page.drawImage(img, {
      x: (A4_W - drawW) / 2,
      y: (A4_H - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  return pdfDoc.save();
}

function loadHtmlImage(file: File): Promise<HTMLImageElement> {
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

export async function rasterToJpegBytes(file: File, quality = 0.9): Promise<Uint8Array> {
  const img = await loadHtmlImage(file);
  const w = img.naturalWidth || img.width || 800;
  const h = img.naturalHeight || img.height || 600;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const blob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image conversion failed'))),
      'image/jpeg',
      quality
    )
  );
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * Merges multiple PDFs into a single PDF client-side.
 */
export async function mergePdfs(files: File[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  for (const file of files) {
    const bytes = await file.arrayBuffer();
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const copied = await merged.copyPages(doc, doc.getPageIndices());
    copied.forEach((p) => merged.addPage(p));
  }
  return merged.save();
}

/**
 * Extracts selected 1-indexed pages from a PDF into a new PDF.
 */
export async function splitPdf(file: File, rangeStr: string): Promise<Uint8Array> {
  const bytes = await file.arrayBuffer();
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const indices: number[] = [];

  const parts = rangeStr
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [s, e] = part.split('-').map((n) => parseInt(n.trim(), 10));
      const lo = Math.max(1, Math.min(s || 1, e || total));
      const hi = Math.min(total, Math.max(s || 1, e || total));
      for (let i = lo; i <= hi; i++) {
        if (!indices.includes(i - 1)) indices.push(i - 1);
      }
    } else {
      const num = parseInt(part, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= total && !indices.includes(num - 1)) {
        indices.push(num - 1);
      }
    }
  }

  const out = await PDFDocument.create();
  const selected = indices.length > 0 ? indices : src.getPageIndices();
  const copied = await out.copyPages(src, selected);
  copied.forEach((p) => out.addPage(p));
  return out.save();
}

/**
 * Re-saves PDF with object streams and strips metadata for smaller file size.
 * For aggressive image compression, renders pages through pdfjs-dist when needed.
 */
export async function compressPdfBasic(
  file: File,
  mode: 'balanced' | 'strong'
): Promise<Uint8Array> {
  const arrayBuffer = await file.arrayBuffer();

  if (mode === 'balanced') {
    const doc = await PDFDocument.load(arrayBuffer, { ignoreEncryption: true });
    doc.setTitle('');
    doc.setAuthor('');
    doc.setSubject('');
    doc.setKeywords([]);
    doc.setCreator('PrintPay');
    doc.setProducer('PrintPay');
    return doc.save({ useObjectStreams: true });
  }

  // Strong mode: rasterize pages via pdfjs-dist at lower JPEG quality & scale
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.js`;

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) });
  const srcPdf = await loadingTask.promise;
  const outDoc = await PDFDocument.create();

  for (let i = 1; i <= srcPdf.numPages; i++) {
    const page = await srcPdf.getPage(i);
    const viewport = page.getViewport({ scale: 1.25 });
    const canvas = document.createElement('canvas');
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    const blob: Blob = await new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Compression failed'))),
        'image/jpeg',
        0.52
      )
    );
    const jpgBytes = new Uint8Array(await blob.arrayBuffer());
    const embedded = await outDoc.embedJpg(jpgBytes);
    const origViewport = page.getViewport({ scale: 1 });
    const newPage = outDoc.addPage([origViewport.width, origViewport.height]);
    newPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: origViewport.width,
      height: origViewport.height,
    });
  }

  return outDoc.save({ useObjectStreams: true });
}

/**
 * Arranges Aadhaar / PAN / Voter ID front & back perfectly on one A4 sheet
 * with optional dashed cut border and true credit-card proportions (85.6mm x 54mm).
 */
export async function arrangeIdCardOnA4(params: {
  front: File;
  back?: File | null;
  copies?: number;
  drawBorder?: boolean;
  scalePercent?: number;
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const A4_W = 595.28;
  const A4_H = 841.89;
  const mmToPt = 2.83465;

  const scaleFactor = (params.scalePercent || 115) / 100;
  const cardW = 85.6 * mmToPt * scaleFactor;
  const cardH = 54.0 * mmToPt * scaleFactor;
  const gap = 22;

  const frontBytes = await rasterToJpegBytes(params.front, 0.94);
  const frontImg = await pdfDoc.embedJpg(frontBytes);
  let backImg = null;
  if (params.back) {
    const backBytes = await rasterToJpegBytes(params.back, 0.94);
    backImg = await pdfDoc.embedJpg(backBytes);
  }

  const page = pdfDoc.addPage([A4_W, A4_H]);
  const rows = Math.max(1, Math.min(3, params.copies || 1));
  const rowWidth = backImg ? cardW * 2 + gap : cardW;
  const startX = (A4_W - rowWidth) / 2;
  const topY = A4_H - 65;

  for (let r = 0; r < rows; r++) {
    const y = topY - cardH - r * (cardH + 34);
    if (y < 30) break;

    page.drawImage(frontImg, { x: startX, y, width: cardW, height: cardH });
    if (params.drawBorder) {
      page.drawRectangle({
        x: startX - 2,
        y: y - 2,
        width: cardW + 4,
        height: cardH + 4,
        borderWidth: 0.9,
        borderColor: rgb(0.45, 0.5, 0.58),
        borderDashArray: [4, 3],
      });
    }

    if (backImg) {
      const bx = startX + cardW + gap;
      page.drawImage(backImg, { x: bx, y, width: cardW, height: cardH });
      if (params.drawBorder) {
        page.drawRectangle({
          x: bx - 2,
          y: y - 2,
          width: cardW + 4,
          height: cardH + 4,
          borderWidth: 0.9,
          borderColor: rgb(0.45, 0.5, 0.58),
          borderDashArray: [4, 3],
        });
      }
    }
  }

  return pdfDoc.save();
}

/**
 * Resizes photo/signature to exact pixel dimensions and compresses under target KB
 * (ideal for SSC, UPSC, Railway, PAN, and Bihar/UP state exam forms).
 */
export async function resizeImageToExactKb(params: {
  file: File;
  widthPx: number;
  heightPx: number;
  targetKb: number;
}): Promise<{ blob: Blob; qualityUsed: number; sizeKb: number }> {
  const img = await loadHtmlImage(params.file);
  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const canvas = document.createElement('canvas');
  canvas.width = params.widthPx;
  canvas.height = params.heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');

  // Center-crop cover fit
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, params.widthPx, params.heightPx);
  const srcRatio = srcW / srcH;
  const dstRatio = params.widthPx / params.heightPx;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, params.widthPx, params.heightPx);

  const targetBytes = params.targetKb * 1024;
  let low = 0.08;
  let high = 0.96;
  let bestBlob: Blob | null = null;
  let bestQuality = 0.8;

  for (let i = 0; i < 8; i++) {
    const q = (low + high) / 2;
    const blob: Blob = await new Promise((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Resize failed'))),
        'image/jpeg',
        q
      )
    );
    if (blob.size <= targetBytes) {
      bestBlob = blob;
      bestQuality = q;
      low = q;
    } else {
      high = q;
    }
  }

  if (!bestBlob) {
    bestBlob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Resize failed'))),
        'image/jpeg',
        0.1
      )
    );
    bestQuality = 0.1;
  }

  const finalBlob: Blob = bestBlob;
  return {
    blob: finalBlob,
    qualityUsed: Math.round(bestQuality * 100),
    sizeKb: Number((finalBlob.size / 1024).toFixed(1)),
  };
}

export function downloadBytes(bytes: Uint8Array | Blob, filename: string, mime = 'application/pdf') {
  const blob =
    bytes instanceof Blob
      ? bytes
      : new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
          type: mime,
        });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}
