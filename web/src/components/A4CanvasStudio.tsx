'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PDFDocument, rgb } from 'pdf-lib';
import {
  Camera,
  Copy,
  Crop,
  Download,
  FlipHorizontal,
  Grid2x2,
  ImagePlus,
  LayoutGrid,
  Move,
  RefreshCw,
  RotateCw,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { cleanDocumentImage, DocCleanMode } from '@/lib/ai-doc-clean';

const A4_RATIO = 210 / 297; // width / height ≈ 0.70707
const A4_PT_W = 595.28;
const A4_PT_H = 841.89;
const ID_MM_W_RATIO = 85.6 / 210; // exact real-world ID card width on A4 (~0.4076)
const ID_ASPECT = 85.6 / 54.0; // ≈ 1.585

interface CropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0.05..1
  h: number; // 0.05..1
}

interface StudioItem {
  id: string;
  label: string;
  file: File;
  origUrl: string;
  natW: number;
  natH: number;
  crop: CropRect;
  cleanMode: DocCleanMode;
  processedUrl: string;
  aspect: number; // effective rendered width / height after crop + rotate
  x: number; // 0..1 A4 width
  y: number; // 0..1 A4 height
  w: number; // 0.08..0.98 A4 width
  h: number; // 0.05..0.98 A4 height
  rotate: 0 | 90 | 180 | 270;
}

interface A4CanvasStudioProps {
  mode: 'order' | 'download';
  onExportPdf?: (file: File, meta: { hasColor: boolean; itemCount: number }) => void;
  onClose?: () => void;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = src;
  });
}

async function renderProcessedDataUrl(
  origUrl: string,
  crop: CropRect,
  rotate: 0 | 90 | 180 | 270,
  cleanMode: DocCleanMode
): Promise<{ dataUrl: string; blob: Blob; aspect: number }> {
  const img = await loadImage(origUrl);
  const iw = img.naturalWidth || img.width || 800;
  const ih = img.naturalHeight || img.height || 600;

  const sx = Math.max(0, Math.round(crop.x * iw));
  const sy = Math.max(0, Math.round(crop.y * ih));
  const sw = Math.max(16, Math.min(iw - sx, Math.round(crop.w * iw)));
  const sh = Math.max(16, Math.min(ih - sy, Math.round(crop.h * ih)));

  const swap = rotate === 90 || rotate === 270;
  const maxDim = 1600;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const cw = Math.max(16, Math.round((swap ? sh : sw) * scale));
  const ch = Math.max(16, Math.round((swap ? sw : sh) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.save();
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  const drawW = Math.round(sw * scale);
  const drawH = Math.round(sh * scale);
  ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const rawBlob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Encode failed'))), 'image/jpeg', 0.94)
  );

  if (cleanMode === 'original') {
    return { dataUrl: canvas.toDataURL('image/jpeg', 0.94), blob: rawBlob, aspect: cw / ch };
  }

  const tmpFile = new File([rawBlob], 'crop.jpg', { type: 'image/jpeg' });
  const cleaned = await cleanDocumentImage(tmpFile, {
    mode: cleanMode,
    autoCrop: false, // manual crop is already applied!
    sharpen: true,
  });
  return { dataUrl: cleaned.dataUrl, blob: cleaned.blob, aspect: cw / ch };
}

function heightFromWidth(w: number, aspect: number) {
  return Math.min(0.96, Math.max(0.05, (w * A4_RATIO) / Math.max(0.15, aspect)));
}

export default function A4CanvasStudio({ mode, onExportPdf, onClose }: A4CanvasStudioProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nativeCamRef = useRef<HTMLInputElement>(null);

  const [items, setItems] = useState<StudioItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawBorders, setDrawBorders] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [defaultCleanMode, setDefaultCleanMode] = useState<DocCleanMode>('color-clean');
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [snapGuide, setSnapGuide] = useState<{ cx: boolean; cy: boolean }>({ cx: false, cy: false });

  // Drag / Resize state
  const dragRef = useRef<{
    type: 'move' | 'resize';
    id: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    startW: number;
    startH: number;
    aspect: number;
  } | null>(null);

  // Manual Crop Modal
  const [cropTargetId, setCropTargetId] = useState<string | null>(null);
  const [draftCrop, setDraftCrop] = useState<CropRect>({ x: 0, y: 0, w: 1, h: 1 });
  const [draftClean, setDraftClean] = useState<DocCleanMode>('color-clean');
  const cropBoxRef = useRef<HTMLDivElement>(null);
  const cropDragRef = useRef<{
    handle: 'move' | 'tl' | 'tr' | 'bl' | 'br';
    startClientX: number;
    startClientY: number;
    start: CropRect;
  } | null>(null);

  // Live Camera Modal
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraErr, setCameraErr] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const selectedItem = items.find((i) => i.id === selectedId) || null;
  const cropTarget = items.find((i) => i.id === cropTargetId) || null;

  // Cleanup object URLs & camera on unmount
  const itemsRef = useRef<StudioItem[]>([]);
  itemsRef.current = items;
  useEffect(() => {
    return () => {
      itemsRef.current.forEach((it) => URL.revokeObjectURL(it.origUrl));
      stopCameraStream();
    };
  }, []);

  function stopCameraStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  async function startCamera(nextFacing: 'environment' | 'user') {
    setCameraErr('');
    stopCameraStream();
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraErr('Live camera preview is not supported in this browser. Tap "Phone / Device Camera" below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: nextFacing },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (e) {
      setCameraErr(
        e instanceof Error
          ? `Camera access denied/unavailable (${e.message}). Tap "Phone / Device Camera" below.`
          : 'Camera unavailable. Use "Phone / Device Camera" below.'
      );
    }
  }

  useEffect(() => {
    if (cameraOpen) {
      startCamera(facingMode);
    } else {
      stopCameraStream();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOpen, facingMode]);

  function autoPositionNewItem(idx: number, w: number, h: number): { x: number; y: number } {
    const col = idx % 2;
    const row = Math.floor(idx / 2) % 4;
    const x = col === 0 ? 0.06 : Math.min(0.94 - w, 0.52);
    const y = Math.min(0.94 - h, 0.06 + row * (Math.max(h, 0.21) + 0.04));
    return { x, y };
  }

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (!files.length) return;
      setBusy(true);
      setErrorMsg('');
      try {
        const added: StudioItem[] = [];
        let baseCount = itemsRef.current.length;
        for (const file of files) {
          const origUrl = URL.createObjectURL(file);
          const img = await loadImage(origUrl);
          const natW = img.naturalWidth || img.width || 800;
          const natH = img.naturalHeight || img.height || 600;
          const initCrop: CropRect = { x: 0, y: 0, w: 1, h: 1 };
          const processed = await renderProcessedDataUrl(origUrl, initCrop, 0, defaultCleanMode);

          const w = Math.min(0.42, Math.max(0.24, ID_MM_W_RATIO));
          const h = heightFromWidth(w, processed.aspect);
          const pos = autoPositionNewItem(baseCount, w, h);
          const label =
            baseCount === 0
              ? 'Front / Photo 1'
              : baseCount === 1
              ? 'Back / Photo 2'
              : `Photo ${baseCount + 1}`;
          baseCount++;

          added.push({
            id: `it_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            label,
            file,
            origUrl,
            natW,
            natH,
            crop: initCrop,
            cleanMode: defaultCleanMode,
            processedUrl: processed.dataUrl,
            aspect: processed.aspect,
            x: pos.x,
            y: pos.y,
            w,
            h,
            rotate: 0,
          });
        }
        setItems((prev) => [...prev, ...added]);
        if (added.length > 0) setSelectedId(added[added.length - 1].id);
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : 'Could not add photo');
      } finally {
        setBusy(false);
      }
    },
    [defaultCleanMode]
  );

  async function captureFromCamera() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setCameraErr('Camera stream not ready yet — wait 1 second and retry.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.94));
    if (!blob) return;
    const capturedFile = new File([blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' });
    setCameraOpen(false);
    await addFiles([capturedFile]);
  }

  // Pointer move/up listeners for smooth A4 drag & resize
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      const rect = sheetRef.current?.getBoundingClientRect();
      if (!d || !rect) return;
      e.preventDefault();
      const dx = (e.clientX - d.startClientX) / rect.width;
      const dy = (e.clientY - d.startClientY) / rect.height;

      if (d.type === 'move') {
        let nx = Math.max(0.01, Math.min(0.99 - d.startW, d.startX + dx));
        let ny = Math.max(0.01, Math.min(0.99 - d.startH, d.startY + dy));
        // Gentle center snap guides
        const itemCx = nx + d.startW / 2;
        const itemCy = ny + d.startH / 2;
        const snapX = Math.abs(itemCx - 0.5) < 0.018;
        const snapY = Math.abs(itemCy - 0.5) < 0.018;
        if (snapX) nx = 0.5 - d.startW / 2;
        if (snapY) ny = 0.5 - d.startH / 2;
        setSnapGuide({ cx: snapX, cy: snapY });
        setItems((prev) => prev.map((it) => (it.id === d.id ? { ...it, x: nx, y: ny } : it)));
      } else {
        const nw = Math.max(0.08, Math.min(0.98 - d.startX, d.startW + dx));
        let nh = heightFromWidth(nw, d.aspect);
        if (d.startY + nh > 0.99) {
          nh = 0.99 - d.startY;
        }
        setItems((prev) => prev.map((it) => (it.id === d.id ? { ...it, w: nw, h: nh } : it)));
      }
    };
    const onUp = () => {
      dragRef.current = null;
      setSnapGuide({ cx: false, cy: false });
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Pointer listeners for Manual Crop box
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const cd = cropDragRef.current;
      const box = cropBoxRef.current?.getBoundingClientRect();
      if (!cd || !box) return;
      e.preventDefault();
      const dx = (e.clientX - cd.startClientX) / box.width;
      const dy = (e.clientY - cd.startClientY) / box.height;
      const s = cd.start;
      const minSz = 0.08;

      if (cd.handle === 'move') {
        setDraftCrop({
          x: Math.max(0, Math.min(1 - s.w, s.x + dx)),
          y: Math.max(0, Math.min(1 - s.h, s.y + dy)),
          w: s.w,
          h: s.h,
        });
      } else if (cd.handle === 'tl') {
        const nx = Math.max(0, Math.min(s.x + s.w - minSz, s.x + dx));
        const ny = Math.max(0, Math.min(s.y + s.h - minSz, s.y + dy));
        setDraftCrop({ x: nx, y: ny, w: s.x + s.w - nx, h: s.y + s.h - ny });
      } else if (cd.handle === 'tr') {
        const nw = Math.max(minSz, Math.min(1 - s.x, s.w + dx));
        const ny = Math.max(0, Math.min(s.y + s.h - minSz, s.y + dy));
        setDraftCrop({ x: s.x, y: ny, w: nw, h: s.y + s.h - ny });
      } else if (cd.handle === 'bl') {
        const nx = Math.max(0, Math.min(s.x + s.w - minSz, s.x + dx));
        const nh = Math.max(minSz, Math.min(1 - s.y, s.h + dy));
        setDraftCrop({ x: nx, y: s.y, w: s.x + s.w - nx, h: nh });
      } else if (cd.handle === 'br') {
        const nw = Math.max(minSz, Math.min(1 - s.x, s.w + dx));
        const nh = Math.max(minSz, Math.min(1 - s.y, s.h + dy));
        setDraftCrop({ x: s.x, y: s.y, w: nw, h: nh });
      }
    };
    const onUp = () => {
      cropDragRef.current = null;
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  function openCropper(item: StudioItem) {
    setCropTargetId(item.id);
    setDraftCrop({ ...item.crop });
    setDraftClean(item.cleanMode);
  }

  function applyCropPreset(targetAspect: number | null) {
    if (!cropTarget) return;
    if (!targetAspect) {
      setDraftCrop({ x: 0, y: 0, w: 1, h: 1 });
      return;
    }
    const natAspect = cropTarget.natW / cropTarget.natH;
    if (natAspect > targetAspect) {
      const nw = targetAspect / natAspect;
      setDraftCrop({ x: (1 - nw) / 2, y: 0.04, w: nw, h: 0.92 });
    } else {
      const nh = natAspect / targetAspect;
      setDraftCrop({ x: 0.04, y: (1 - nh) / 2, w: 0.92, h: nh });
    }
  }

  async function saveCrop() {
    if (!cropTarget) return;
    setBusy(true);
    try {
      const processed = await renderProcessedDataUrl(
        cropTarget.origUrl,
        draftCrop,
        cropTarget.rotate,
        draftClean
      );
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== cropTarget.id) return it;
          const nh = heightFromWidth(it.w, processed.aspect);
          return {
            ...it,
            crop: { ...draftCrop },
            cleanMode: draftClean,
            processedUrl: processed.dataUrl,
            aspect: processed.aspect,
            h: Math.min(0.98 - it.y, nh),
          };
        })
      );
      setCropTargetId(null);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Crop failed');
    } finally {
      setBusy(false);
    }
  }

  async function rotateSelected() {
    if (!selectedItem) return;
    setBusy(true);
    try {
      const nextRot = ((selectedItem.rotate + 90) % 360) as 0 | 90 | 180 | 270;
      const processed = await renderProcessedDataUrl(
        selectedItem.origUrl,
        selectedItem.crop,
        nextRot,
        selectedItem.cleanMode
      );
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== selectedItem.id) return it;
          const nh = heightFromWidth(it.w, processed.aspect);
          return {
            ...it,
            rotate: nextRot,
            processedUrl: processed.dataUrl,
            aspect: processed.aspect,
            h: Math.min(0.98 - it.y, nh),
          };
        })
      );
    } finally {
      setBusy(false);
    }
  }

  async function changeItemCleanMode(nextMode: DocCleanMode) {
    if (!selectedItem) return;
    setBusy(true);
    try {
      const processed = await renderProcessedDataUrl(
        selectedItem.origUrl,
        selectedItem.crop,
        selectedItem.rotate,
        nextMode
      );
      setItems((prev) =>
        prev.map((it) =>
          it.id === selectedItem.id ? { ...it, cleanMode: nextMode, processedUrl: processed.dataUrl } : it
        )
      );
    } finally {
      setBusy(false);
    }
  }

  function resizeSelectedByWidth(newW: number) {
    if (!selectedItem) return;
    const w = Math.max(0.1, Math.min(0.94, newW));
    const h = heightFromWidth(w, selectedItem.aspect);
    setItems((prev) =>
      prev.map((it) =>
        it.id === selectedItem.id
          ? {
              ...it,
              w,
              h: Math.min(0.96, h),
              x: Math.min(it.x, 0.99 - w),
              y: Math.min(it.y, 0.99 - Math.min(0.96, h)),
            }
          : it
      )
    );
  }

  function duplicateSelected() {
    if (!selectedItem) return;
    const copy: StudioItem = {
      ...selectedItem,
      id: `it_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: `${selectedItem.label} Copy`,
      origUrl: selectedItem.origUrl, // note: create duplicate blob URL so delete doesn't revoke shared URL
      x: Math.min(0.98 - selectedItem.w, selectedItem.x + 0.04),
      y: Math.min(0.98 - selectedItem.h, selectedItem.y + selectedItem.h + 0.03),
    };
    const safeUrl = URL.createObjectURL(selectedItem.file);
    copy.origUrl = safeUrl;
    setItems((prev) => [...prev, copy]);
    setSelectedId(copy.id);
  }

  function deleteSelected() {
    if (!selectedItem) return;
    URL.revokeObjectURL(selectedItem.origUrl);
    setItems((prev) => prev.filter((it) => it.id !== selectedItem.id));
    setSelectedId(null);
  }

  function applyLayout(layout: 'side-by-side' | 'top-bottom' | 'grid-2x2' | 'passport-row') {
    if (items.length === 0) return;
    const gap = 0.04;
    setItems((prev) =>
      prev.map((it, i) => {
        if (layout === 'side-by-side') {
          const w = 0.43;
          const h = heightFromWidth(w, it.aspect);
          const col = i % 2;
          const row = Math.floor(i / 2);
          return { ...it, w, h, x: col === 0 ? 0.05 : 0.52, y: 0.06 + row * (h + 0.045) };
        }
        if (layout === 'top-bottom') {
          const w = Math.min(0.62, ID_MM_W_RATIO * 1.35);
          const h = heightFromWidth(w, it.aspect);
          return { ...it, w, h, x: (1 - w) / 2, y: Math.min(0.96 - h, 0.05 + i * (h + 0.04)) };
        }
        if (layout === 'passport-row') {
          const w = 35 / 210; // exact 35mm passport width on A4!
          const h = heightFromWidth(w, it.aspect);
          const perRow = 4;
          const col = i % perRow;
          const row = Math.floor(i / perRow);
          const totalW = perRow * w + (perRow - 1) * gap;
          const startX = (1 - totalW) / 2;
          return { ...it, w, h, x: startX + col * (w + gap), y: 0.05 + row * (h + 0.04) };
        }
        // 2x2 grid
        const w = 0.42;
        const h = heightFromWidth(w, it.aspect);
        const col = i % 2;
        const row = Math.floor(i / 2);
        return { ...it, w, h, x: 0.06 + col * (w + 0.04), y: 0.06 + row * (h + 0.04) };
      })
    );
  }

  async function handleExport() {
    if (items.length === 0) return;
    setExporting(true);
    setErrorMsg('');
    try {
      const pdfDoc = await PDFDocument.create();
      const page = pdfDoc.addPage([A4_PT_W, A4_PT_H]);

      for (const it of items) {
        const res = await fetch(it.processedUrl);
        const jpgBytes = new Uint8Array(await res.arrayBuffer());
        const img = await pdfDoc.embedJpg(jpgBytes);

        const drawX = it.x * A4_PT_W;
        const drawW = it.w * A4_PT_W;
        const drawH = it.h * A4_PT_H;
        const drawY = A4_PT_H - (it.y + it.h) * A4_PT_H;

        page.drawImage(img, { x: drawX, y: drawY, width: drawW, height: drawH });
        if (drawBorders) {
          page.drawRectangle({
            x: drawX - 2,
            y: drawY - 2,
            width: drawW + 4,
            height: drawH + 4,
            borderWidth: 0.9,
            borderColor: rgb(0.45, 0.5, 0.58), // stroke-only — zero black fill!
            borderDashArray: [4, 3],
          });
        }
      }

      const pdfBytes = await pdfDoc.save();
      const buf = pdfBytes.buffer.slice(
        pdfBytes.byteOffset,
        pdfBytes.byteOffset + pdfBytes.byteLength
      ) as ArrayBuffer;
      const pdfFile = new File([buf], `A4-ID-Photos-Studio-${Date.now().toString().slice(-4)}.pdf`, {
        type: 'application/pdf',
      });

      if (mode === 'download') {
        const url = URL.createObjectURL(pdfFile);
        const a = document.createElement('a');
        a.href = url;
        a.download = pdfFile.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2500);
      } else if (onExportPdf) {
        const hasColor = items.some((it) => it.cleanMode !== 'bw-xerox');
        onExportPdf(pdfFile, { hasColor, itemCount: items.length });
      }
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'PDF export failed');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="rounded-3xl border-2 border-blue-200 bg-gradient-to-br from-slate-50 via-white to-blue-50/40 p-4 shadow-lg sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="flex items-center gap-1.5 text-base font-black text-slate-900">
            <Sparkles className="h-4 w-4 text-blue-600" />
            Real-Time A4 Sheet Studio (Drag • Resize • Crop • Camera)
          </h3>
          <p className="text-xs text-slate-600">
            Add Front, Back, Passport, ya multiple photos ek hi A4 sheet par — drag karke set karein, manually crop &amp; resize karein!
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Add Photos & Camera Toolbar */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={nativeCamRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) addFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
        >
          <ImagePlus className="h-4 w-4" />
          Add Photo(s) ({items.length})
        </button>

        <button
          type="button"
          onClick={() => setCameraOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-orange-700"
        >
          <Camera className="h-4 w-4" />
          Open Camera
        </button>

        <select
          value={defaultCleanMode}
          onChange={(e) => setDefaultCleanMode(e.target.value as DocCleanMode)}
          className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="color-clean">✨ New: AI Clean Color</option>
          <option value="bw-xerox">🖤 New: AI Crisp B&W</option>
          <option value="original">Original Photo</option>
        </select>

        <label className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <input type="checkbox" checked={drawBorders} onChange={(e) => setDrawBorders(e.target.checked)} />
          Cut borders
        </label>
        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />
          Grid
        </label>
      </div>

      {/* Quick Auto-Arrange Bar */}
      {items.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          <span className="mr-1 text-slate-500">Auto-Layout:</span>
          <button type="button" onClick={() => applyLayout('side-by-side')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-100">
            <FlipHorizontal className="h-3 w-3" /> Side-by-Side
          </button>
          <button type="button" onClick={() => applyLayout('top-bottom')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-100">
            <LayoutGrid className="h-3 w-3" /> Top-Bottom
          </button>
          <button type="button" onClick={() => applyLayout('grid-2x2')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-100">
            <Grid2x2 className="h-3 w-3" /> 2×2 Grid
          </button>
          <button type="button" onClick={() => applyLayout('passport-row')} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-slate-700 hover:bg-slate-100">
            <Scissors className="h-3 w-3" /> Passport Row
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {errorMsg}
        </div>
      )}

      {/* Main Split: Real-Time A4 Canvas + Selected Item Controls */}
      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_270px]">
        {/* Interactive A4 Sheet */}
        <div className="flex flex-col items-center justify-center rounded-2xl bg-slate-200/80 p-3 sm:p-5">
          <div
            ref={sheetRef}
            onPointerDown={(e) => {
              if (e.target === sheetRef.current) setSelectedId(null);
            }}
            className="relative w-full max-w-[420px] select-none overflow-hidden rounded-sm border border-slate-300 bg-white shadow-2xl"
            style={{
              aspectRatio: '210 / 297',
              backgroundImage: showGrid
                ? 'linear-gradient(to right, rgba(59,130,246,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(59,130,246,0.08) 1px, transparent 1px)'
                : undefined,
              backgroundSize: showGrid ? '10% 7.07%' : undefined,
            }}
          >
            {/* Subtle A4 corner label */}
            <span className="pointer-events-none absolute left-2 top-1 text-[9px] font-bold uppercase tracking-wider text-slate-300">
              A4 • 210×297 mm
            </span>

            {/* Center snap guides */}
            {snapGuide.cx && (
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-blue-500/70" />
            )}
            {snapGuide.cy && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-blue-500/70" />
            )}

            {items.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-slate-400">
                <Upload className="mb-2 h-8 w-8 text-slate-300" />
                <p className="text-xs font-bold text-slate-500">Empty A4 Sheet</p>
                <p className="mt-1 text-[11px]">
                  Click <strong>Add Photo(s)</strong> or <strong>Open Camera</strong> to place Aadhaar Front, Back, or multiple photos here!
                </p>
              </div>
            )}

            {items.map((it) => {
              const isSel = it.id === selectedId;
              return (
                <div
                  key={it.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setSelectedId(it.id);
                    dragRef.current = {
                      type: 'move',
                      id: it.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      startX: it.x,
                      startY: it.y,
                      startW: it.w,
                      startH: it.h,
                      aspect: it.aspect,
                    };
                  }}
                  style={{
                    left: `${it.x * 100}%`,
                    top: `${it.y * 100}%`,
                    width: `${it.w * 100}%`,
                    height: `${it.h * 100}%`,
                    touchAction: 'none',
                  }}
                  className={`group absolute cursor-grab active:cursor-grabbing ${
                    isSel ? 'z-20 ring-2 ring-blue-600 ring-offset-1' : 'z-10 hover:ring-1 hover:ring-blue-400'
                  } ${drawBorders ? 'outline outline-1 outline-dashed outline-slate-400' : ''}`}
                >
                  <img
                    src={it.processedUrl}
                    alt={it.label}
                    draggable={false}
                    className="h-full w-full object-fill"
                  />

                  {/* Corner label pill */}
                  <span className="pointer-events-none absolute left-1 top-1 rounded bg-slate-900/70 px-1 py-0.5 text-[8px] font-bold text-white">
                    {it.label}
                  </span>

                  {/* Bottom-right live Resize Handle */}
                  {isSel && (
                    <div
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        dragRef.current = {
                          type: 'resize',
                          id: it.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          startX: it.x,
                          startY: it.y,
                          startW: it.w,
                          startH: it.h,
                          aspect: it.aspect,
                        };
                      }}
                      title="Drag to resize"
                      style={{ touchAction: 'none' }}
                      className="absolute -bottom-2.5 -right-2.5 flex h-5 w-5 cursor-nwse-resize items-center justify-center rounded-full border-2 border-white bg-blue-600 text-white shadow-md"
                    >
                      <Move className="h-2.5 w-2.5" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[10px] font-semibold text-slate-500">
            Tip: Photo ko drag karke kahin bhi rakhein • Neela corner handle drag karke resize karein!
          </p>
        </div>

        {/* Selected Photo Inspector Panel */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {!selectedItem ? (
            <div className="my-auto py-8 text-center text-xs text-slate-500">
              <p className="font-bold text-slate-700">No photo selected</p>
              <p className="mt-1">
                {items.length > 0
                  ? 'Tap any photo on the A4 sheet to manually Crop, Resize, Rotate, Duplicate, or change AI Clean mode.'
                  : 'Add Front/Back ID photos or use Camera to start.'}
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="truncate text-xs font-black text-slate-900">{selectedItem.label}</span>
                <span className="rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-blue-700">
                  {Math.round(selectedItem.w * 210)}×{Math.round(selectedItem.h * 297)} mm
                </span>
              </div>

              <button
                type="button"
                onClick={() => openCropper(selectedItem)}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <Crop className="h-3.5 w-3.5" /> Manual Crop Photo
              </button>

              <div>
                <div className="mb-1 flex justify-between text-[11px] font-bold text-slate-600">
                  <span>Resize Width</span>
                  <span>{Math.round(selectedItem.w * 210)} mm</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={94}
                  value={Math.round(selectedItem.w * 100)}
                  onChange={(e) => resizeSelectedByWidth(Number(e.target.value) / 100)}
                  className="w-full accent-blue-600"
                />
                <div className="mt-1.5 grid grid-cols-3 gap-1 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => resizeSelectedByWidth(35 / 210)}
                    className="rounded border border-slate-200 bg-slate-50 py-1 hover:bg-slate-100"
                  >
                    Passport
                  </button>
                  <button
                    type="button"
                    onClick={() => resizeSelectedByWidth(ID_MM_W_RATIO)}
                    className="rounded border border-slate-200 bg-slate-50 py-1 hover:bg-slate-100"
                  >
                    True ID
                  </button>
                  <button
                    type="button"
                    onClick={() => resizeSelectedByWidth(ID_MM_W_RATIO * 1.25)}
                    className="rounded border border-slate-200 bg-slate-50 py-1 hover:bg-slate-100"
                  >
                    Large ID
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">AI Enhance Mode</label>
                <select
                  value={selectedItem.cleanMode}
                  onChange={(e) => changeItemCleanMode(e.target.value as DocCleanMode)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="color-clean">✨ AI Clean Color</option>
                  <option value="bw-xerox">🖤 AI Crisp Xerox B&W</option>
                  <option value="original">Original Photo</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={rotateSelected}
                  className="flex flex-col items-center gap-0.5 rounded-lg border border-slate-200 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCw className="h-3.5 w-3.5" /> Rotate
                </button>
                <button
                  type="button"
                  onClick={duplicateSelected}
                  className="flex flex-col items-center gap-0.5 rounded-lg border border-slate-200 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" /> Duplicate
                </button>
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="flex flex-col items-center gap-0.5 rounded-lg border border-rose-200 bg-rose-50 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </>
          )}

          {/* Export Button */}
          <div className="mt-auto border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={items.length === 0 || busy || exporting}
              onClick={handleExport}
              className="btn-shimmer flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold text-white disabled:opacity-50"
            >
              {busy || exporting ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : mode === 'download' ? (
                <Download className="h-4 w-4" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {busy
                ? 'Processing…'
                : exporting
                ? 'Generating A4 PDF…'
                : mode === 'download'
                ? 'Download Print-Ready A4 PDF'
                : 'Add A4 Sheet to Print Order'}
            </button>
          </div>
        </div>
      </div>

      {/* MANUAL CROP MODAL */}
      {cropTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-3 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
              <h4 className="flex items-center gap-2 text-sm font-black text-slate-900">
                <Crop className="h-4 w-4 text-indigo-600" />
                Manual Crop — {cropTarget.label}
              </h4>
              <button
                type="button"
                onClick={() => setCropTargetId(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50 px-5 py-2.5 text-[11px] font-bold">
              <span className="mr-1 text-slate-500">Preset:</span>
              <button type="button" onClick={() => applyCropPreset(null)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">Free / Reset</button>
              <button type="button" onClick={() => applyCropPreset(ID_ASPECT)} className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-blue-700">ID Card (1.58:1)</button>
              <button type="button" onClick={() => applyCropPreset(35 / 45)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">Passport (35:45)</button>
              <button type="button" onClick={() => applyCropPreset(1)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1">Square (1:1)</button>
              <select
                value={draftClean}
                onChange={(e) => setDraftClean(e.target.value as DocCleanMode)}
                className="ml-auto rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
              >
                <option value="color-clean">✨ AI Clean Color</option>
                <option value="bw-xerox">🖤 AI Crisp B&W</option>
                <option value="original">Original</option>
              </select>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-900 p-4">
              <div
                ref={cropBoxRef}
                className="relative max-h-[56vh] select-none overflow-hidden"
                style={{ touchAction: 'none' }}
              >
                <img
                  src={cropTarget.origUrl}
                  alt="Crop source"
                  draggable={false}
                  className="block max-h-[56vh] max-w-full object-contain"
                />
                {/* Dim overlay via huge box-shadow on crop rectangle */}
                <div
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    cropDragRef.current = {
                      handle: 'move',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      start: { ...draftCrop },
                    };
                  }}
                  style={{
                    left: `${draftCrop.x * 100}%`,
                    top: `${draftCrop.y * 100}%`,
                    width: `${draftCrop.w * 100}%`,
                    height: `${draftCrop.h * 100}%`,
                    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)',
                    touchAction: 'none',
                  }}
                  className="absolute cursor-move border-2 border-cyan-400"
                >
                  {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
                    <div
                      key={corner}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        cropDragRef.current = {
                          handle: corner,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          start: { ...draftCrop },
                        };
                      }}
                      style={{ touchAction: 'none' }}
                      className={`absolute h-5 w-5 rounded-full border-2 border-white bg-cyan-500 shadow ${
                        corner === 'tl'
                          ? '-left-2.5 -top-2.5 cursor-nwse-resize'
                          : corner === 'tr'
                          ? '-right-2.5 -top-2.5 cursor-nesw-resize'
                          : corner === 'bl'
                          ? '-bottom-2.5 -left-2.5 cursor-nesw-resize'
                          : '-bottom-2.5 -right-2.5 cursor-nwse-resize'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3">
              <button
                type="button"
                onClick={() => setCropTargetId(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={saveCrop}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Crop className="h-3.5 w-3.5" />}
                Apply Crop
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LIVE CAMERA MODAL */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-3 backdrop-blur-sm">
          <div className="w-full max-w-lg overflow-hidden rounded-3xl bg-slate-950 text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <h4 className="flex items-center gap-2 text-sm font-black">
                <Camera className="h-4 w-4 text-orange-400" />
                Capture ID Card / Photo
              </h4>
              <button
                type="button"
                onClick={() => setCameraOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="relative bg-black">
              <video ref={videoRef} playsInline muted autoPlay className="aspect-[4/3] w-full object-cover" />
              {/* Helpful ID card framing guide */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[52%] w-[78%] rounded-xl border-2 border-dashed border-cyan-300/80 shadow-[0_0_0_999px_rgba(0,0,0,0.3)]" />
              </div>
              {cameraErr && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center text-xs text-rose-300">
                  <p>{cameraErr}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setCameraOpen(false);
                      nativeCamRef.current?.click();
                    }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2 font-bold text-white"
                  >
                    <Camera className="h-4 w-4" /> Use Phone / Device Camera
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
              <button
                type="button"
                onClick={() => setFacingMode((f) => (f === 'environment' ? 'user' : 'environment'))}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-3 py-2 text-xs font-bold hover:bg-white/10"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Flip Cam
              </button>
              <button
                type="button"
                onClick={() => {
                  setCameraOpen(false);
                  nativeCamRef.current?.click();
                }}
                className="rounded-xl border border-white/20 px-3 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
              >
                Native Cam
              </button>
              <button
                type="button"
                disabled={Boolean(cameraErr)}
                onClick={captureFromCamera}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-xs font-extrabold text-white hover:bg-orange-700 disabled:opacity-40"
              >
                <Camera className="h-4 w-4" /> Capture &amp; Add
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
