'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CreditCard,
  UserSquare2,
  Minimize2,
  Combine,
  Scissors,
  Image as ImageIcon,
  QrCode,
  Download,
  Printer,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import {
  arrangeIdCardOnA4,
  compressPdfBasic,
  downloadBytes,
  imagesToPdf,
  mergePdfs,
  resizeImageToExactKb,
  splitPdf,
} from '@/lib/pdf-utils';
import { cleanDocumentImage, DocCleanMode } from '@/lib/ai-doc-clean';
import { buildUpiUri, formatBytes } from '@/lib/pricing';
import { useLang } from '@/components/LangContext';

type ToolId =
  | 'id-card'
  | 'photo-kb'
  | 'compress'
  | 'merge'
  | 'split'
  | 'img-pdf'
  | 'upi-qr';

export default function FreeToolsPage() {
  const { t } = useLang();
  const [active, setActive] = useState<ToolId>('id-card');
  const [busy, setBusy] = useState(false);
  const [resultMsg, setResultMsg] = useState('');

  // ID Card Arranger
  const [idFront, setIdFront] = useState<File | null>(null);
  const [idBack, setIdBack] = useState<File | null>(null);
  const [idCopies, setIdCopies] = useState(1);
  const [idBorder, setIdBorder] = useState(true);
  const [idCleanMode, setIdCleanMode] = useState<DocCleanMode>('color-clean');
  const [idAutoCrop, setIdAutoCrop] = useState(true);
  const [idFrontPreview, setIdFrontPreview] = useState('');
  const [idBackPreview, setIdBackPreview] = useState('');
  const [idPreviewBusy, setIdPreviewBusy] = useState(false);

  // Instant live AI preview whenever Front, Back, Mode, or Auto-Crop changes
  useEffect(() => {
    let cancelled = false;
    async function refreshPreviews() {
      if (!idFront && !idBack) return;
      setIdPreviewBusy(true);
      try {
        if (idFront) {
          const cf = await cleanDocumentImage(idFront, {
            mode: idCleanMode,
            autoCrop: idAutoCrop,
            sharpen: true,
          });
          if (!cancelled) setIdFrontPreview(cf.dataUrl);
        }
        if (idBack) {
          const cb = await cleanDocumentImage(idBack, {
            mode: idCleanMode,
            autoCrop: idAutoCrop,
            sharpen: true,
          });
          if (!cancelled) setIdBackPreview(cb.dataUrl);
        }
      } catch {
        // Ignore transient decode errors during file switch
      } finally {
        if (!cancelled) setIdPreviewBusy(false);
      }
    }
    refreshPreviews();
    return () => {
      cancelled = true;
    };
  }, [idFront, idBack, idCleanMode, idAutoCrop]);

  // Photo / Signature Exact KB Resizer
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoW, setPhotoW] = useState(200);
  const [photoH, setPhotoH] = useState(230);
  const [photoTargetKb, setPhotoTargetKb] = useState(40);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');

  // PDF Compressor
  const [compFile, setCompFile] = useState<File | null>(null);
  const [compMode, setCompMode] = useState<'balanced' | 'strong'>('balanced');

  // PDF Merge
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);

  // PDF Split
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [splitRange, setSplitRange] = useState('1-2');

  // Img -> PDF
  const [imgFiles, setImgFiles] = useState<File[]>([]);

  // UPI QR & Rate List Poster
  const [upiId, setUpiId] = useState('');
  const [shopName, setShopName] = useState('');
  const [upiAmount, setUpiAmount] = useState('');
  const [upiQr, setUpiQr] = useState('');
  const [rateBw, setRateBw] = useState('2');
  const [rateColor, setRateColor] = useState('10');
  const [rateDuplex, setRateDuplex] = useState('3');

  useEffect(() => {
    if (!upiId.trim()) return;
    const amt = parseFloat(upiAmount);
    const uri =
      !Number.isNaN(amt) && amt > 0
        ? buildUpiUri({ upiId, shopName, amount: amt, note: 'Print Payment' })
        : `upi://pay?pa=${upiId.trim()}&pn=${encodeURIComponent(shopName)}&cu=INR`;
    QRCode.toDataURL(uri, { width: 260, margin: 1 })
      .then(setUpiQr)
      .catch(() => setUpiQr(''));
  }, [upiId, shopName, upiAmount]);

  const tools: Array<{ id: ToolId; name: string; badge: string; icon: React.ElementType }> = [
    { id: 'id-card', name: 'ID Card A4 Arranger', badge: 'HOT', icon: CreditCard },
    { id: 'photo-kb', name: 'Photo/Sign KB Resizer', badge: 'EXAM', icon: UserSquare2 },
    { id: 'compress', name: 'PDF Compressor', badge: 'PDF', icon: Minimize2 },
    { id: 'merge', name: 'PDF Merger', badge: 'PDF', icon: Combine },
    { id: 'split', name: 'PDF Splitter', badge: 'PDF', icon: Scissors },
    { id: 'img-pdf', name: 'Images → PDF', badge: 'A4', icon: ImageIcon },
    { id: 'upi-qr', name: 'UPI QR & Rate List', badge: 'SHOP', icon: QrCode },
  ];

  async function runIdCard() {
    if (!idFront) return;
    setBusy(true);
    setResultMsg('');
    try {
      const cleanedFront = await cleanDocumentImage(idFront, {
        mode: idCleanMode,
        autoCrop: idAutoCrop,
        sharpen: true,
      });
      setIdFrontPreview(cleanedFront.dataUrl);
      const frontFile = new File([cleanedFront.blob], 'front-clean.jpg', { type: 'image/jpeg' });

      let backFile: File | null = null;
      if (idBack) {
        const cleanedBack = await cleanDocumentImage(idBack, {
          mode: idCleanMode,
          autoCrop: idAutoCrop,
          sharpen: true,
        });
        setIdBackPreview(cleanedBack.dataUrl);
        backFile = new File([cleanedBack.blob], 'back-clean.jpg', { type: 'image/jpeg' });
      }

      const pdfBytes = await arrangeIdCardOnA4({
        front: frontFile,
        back: backFile,
        copies: idCopies,
        drawBorder: idBorder,
      });
      downloadBytes(pdfBytes, 'id-card-a4-ai-clean.pdf');
      setResultMsg(
        `AI Cleaned (${idCleanMode}) & downloaded A4 PDF (${formatBytes(pdfBytes.byteLength)})${cleanedFront.cropped ? ' · Auto-cropped!' : ''}`
      );
    } catch (e) {
      setResultMsg(e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusy(false);
    }
  }

  async function runPhotoResize() {
    if (!photoFile) return;
    setBusy(true);
    setResultMsg('');
    try {
      const res = await resizeImageToExactKb({
        file: photoFile,
        widthPx: photoW,
        heightPx: photoH,
        targetKb: photoTargetKb,
      });
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      const url = URL.createObjectURL(res.blob);
      setPhotoPreviewUrl(url);
      downloadBytes(res.blob, `resized-${photoW}x${photoH}-${res.sizeKb}kb.jpg`, 'image/jpeg');
      setResultMsg(
        `Done! Resized from ${formatBytes(photoFile.size)} → ${res.sizeKb} KB (Quality ${res.qualityUsed}%).`
      );
    } catch (e) {
      setResultMsg(e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusy(false);
    }
  }

  async function runCompress() {
    if (!compFile) return;
    setBusy(true);
    setResultMsg('');
    try {
      const bytes = await compressPdfBasic(compFile, compMode);
      downloadBytes(bytes, `compressed-${compFile.name}`);
      const saved = Math.max(0, Math.round((1 - bytes.byteLength / compFile.size) * 100));
      setResultMsg(
        `Compressed: ${formatBytes(compFile.size)} → ${formatBytes(bytes.byteLength)} (${saved}% smaller).`
      );
    } catch (e) {
      setResultMsg(e instanceof Error ? e.message : 'Compression failed');
    } finally {
      setBusy(false);
    }
  }

  async function runMerge() {
    if (mergeFiles.length < 2) return;
    setBusy(true);
    setResultMsg('');
    try {
      const bytes = await mergePdfs(mergeFiles);
      downloadBytes(bytes, 'merged-document.pdf');
      setResultMsg(`Merged ${mergeFiles.length} PDFs (${formatBytes(bytes.byteLength)}).`);
    } catch (e) {
      setResultMsg(e instanceof Error ? e.message : 'Merge failed');
    } finally {
      setBusy(false);
    }
  }

  async function runSplit() {
    if (!splitFile) return;
    setBusy(true);
    setResultMsg('');
    try {
      const bytes = await splitPdf(splitFile, splitRange);
      downloadBytes(bytes, `split-${splitFile.name}`);
      setResultMsg(`Extracted pages "${splitRange}" (${formatBytes(bytes.byteLength)}).`);
    } catch (e) {
      setResultMsg(e instanceof Error ? e.message : 'Split failed');
    } finally {
      setBusy(false);
    }
  }

  async function runImgToPdf() {
    if (!imgFiles.length) return;
    setBusy(true);
    setResultMsg('');
    try {
      const bytes = await imagesToPdf(imgFiles);
      downloadBytes(bytes, 'images-to-a4.pdf');
      setResultMsg(`Converted ${imgFiles.length} image(s) to A4 PDF (${formatBytes(bytes.byteLength)}).`);
    } catch (e) {
      setResultMsg(e instanceof Error ? e.message : 'Conversion failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {t('Free Cyber Café Tools Suite', 'फ्री साइबर कैफे टूल्स')}
          </h1>
          <p className="text-sm text-slate-600">
            {t(
              '7 everyday print-shop utilities running 100% inside your browser — ₹0 server cost, zero uploads.',
              'सभी 7 टूल्स आपके ब्राउज़र में ही चलते हैं—100% प्राइवेट और बिल्कुल मुफ्त।'
            )}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
          <ShieldCheck className="h-4 w-4" />
          100% Offline / Browser-Side
        </span>
      </div>

      {/* Tool Selector Grid */}
      <div className="mb-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
        {tools.map((tl) => {
          const Icon = tl.icon;
          const isActive = active === tl.id;
          return (
            <button
              key={tl.id}
              onClick={() => {
                setActive(tl.id);
                setResultMsg('');
              }}
              className={`flex flex-col items-center rounded-2xl border p-3 text-center transition ${
                isActive
                  ? 'border-brand-600 bg-brand-600 text-white shadow-md'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-brand-300'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="mt-1.5 text-[11px] font-bold leading-tight">{tl.name}</span>
              <span
                className={`mt-1 rounded px-1.5 py-0.5 text-[9px] font-black ${
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {tl.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Tool Panel */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        {active === 'id-card' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              ID Card Both-Sides A4 Arranger (Aadhaar / PAN / Voter ID)
            </h2>
            <p className="text-sm text-slate-600">
              Places front & back neatly side-by-side at real card proportions with dashed cut borders ready to print!
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 p-5 text-center hover:border-brand-500">
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setIdFront(e.target.files?.[0] || null)} />
                <p className="text-sm font-bold text-slate-800">{idFront ? idFront.name : 'Upload Front Side Photo'}</p>
              </label>
              <label className="cursor-pointer rounded-2xl border-2 border-dashed border-slate-300 p-5 text-center hover:border-brand-500">
                <input type="file" accept="image/*" className="hidden" onChange={(e) => setIdBack(e.target.files?.[0] || null)} />
                <p className="text-sm font-bold text-slate-800">{idBack ? idBack.name : 'Upload Back Side (Optional)'}</p>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <select value={idCleanMode} onChange={(e) => setIdCleanMode(e.target.value as DocCleanMode)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold">
                <option value="color-clean">✨ AI Auto-Clean Color (Shadow Remove + Sharp Text)</option>
                <option value="bw-xerox">🖤 AI Crisp Xerox B&W</option>
                <option value="original">Original Photo</option>
              </select>
              <label className="text-xs font-semibold text-slate-700">
                Copies per A4 page:
                <select value={idCopies} onChange={(e) => setIdCopies(Number(e.target.value))} className="ml-2 rounded-lg border border-slate-200 px-2 py-1">
                  <option value={1}>1 Set</option>
                  <option value={2}>2 Sets</option>
                  <option value={3}>3 Sets</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input type="checkbox" checked={idAutoCrop} onChange={(e) => setIdAutoCrop(e.target.checked)} />
                AI Auto-Crop
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input type="checkbox" checked={idBorder} onChange={(e) => setIdBorder(e.target.checked)} />
                Dashed cut border
              </label>
            </div>
            {(idFrontPreview || idBackPreview || idPreviewBusy) && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                <p className="mb-2 text-xs font-bold text-emerald-900">
                  {idPreviewBusy ? 'Updating live AI preview…' : 'Live AI Cleaned Preview (Front + Back on A4):'}
                </p>
                <div className="flex flex-wrap gap-3">
                  {idFrontPreview && (
                    <div className="rounded-xl border border-emerald-200 bg-white p-2 text-center shadow-sm">
                      <img src={idFrontPreview} alt="Cleaned Front" className="max-h-36 rounded" />
                      <p className="mt-1 text-[10px] font-bold text-slate-600">FRONT</p>
                    </div>
                  )}
                  {idBackPreview && (
                    <div className="rounded-xl border border-emerald-200 bg-white p-2 text-center shadow-sm">
                      <img src={idBackPreview} alt="Cleaned Back" className="max-h-36 rounded" />
                      <p className="mt-1 text-[10px] font-bold text-slate-600">BACK</p>
                    </div>
                  )}
                </div>
              </div>
            )}
            <button onClick={runIdCard} disabled={!idFront || busy} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50">
              {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Generate Print-Ready A4 PDF
            </button>
          </div>
        )}

        {active === 'photo-kb' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">
              Passport Photo & Signature Exact-KB Resizer
            </h2>
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'SSC Photo (200×230 · 40KB)', w: 200, h: 230, kb: 40 },
                { label: 'SSC Sign (140×60 · 18KB)', w: 140, h: 60, kb: 18 },
                { label: 'PAN Photo (213×213 · 28KB)', w: 213, h: 213, kb: 28 },
                { label: 'UPSC Photo (350×350 · 90KB)', w: 350, h: 350, kb: 90 },
              ].map((p) => (
                <button
                  key={p.label}
                  onClick={() => {
                    setPhotoW(p.w);
                    setPhotoH(p.h);
                    setPhotoTargetKb(p.kb);
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-brand-400 hover:bg-brand-50"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <input type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} className="block text-sm" />
            <div className="grid max-w-md grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Width (px)</label>
                <input type="number" value={photoW} onChange={(e) => setPhotoW(Number(e.target.value))} className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Height (px)</label>
                <input type="number" value={photoH} onChange={(e) => setPhotoH(Number(e.target.value))} className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Max KB</label>
                <input type="number" value={photoTargetKb} onChange={(e) => setPhotoTargetKb(Number(e.target.value))} className="mt-1 w-full rounded-lg border px-2 py-1.5 text-sm" />
              </div>
            </div>
            <button onClick={runPhotoResize} disabled={!photoFile || busy} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50">
              {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Resize & Download JPG
            </button>
            {photoPreviewUrl && (
              <img src={photoPreviewUrl} alt="Resized preview" className="mt-3 max-h-40 rounded-lg border border-slate-200 p-1" />
            )}
          </div>
        )}

        {active === 'compress' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">PDF Compressor</h2>
            <input type="file" accept="application/pdf" onChange={(e) => setCompFile(e.target.files?.[0] || null)} className="block text-sm" />
            <div className="flex gap-3 text-sm">
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={compMode === 'balanced'} onChange={() => setCompMode('balanced')} />
                Balanced (lossless cleanup)
              </label>
              <label className="flex items-center gap-1.5">
                <input type="radio" checked={compMode === 'strong'} onChange={() => setCompMode('strong')} />
                Strong (smaller scan size)
              </label>
            </div>
            <button onClick={runCompress} disabled={!compFile || busy} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50">
              {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Compress & Download PDF
            </button>
          </div>
        )}

        {active === 'merge' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Merge Multiple PDFs</h2>
            <input type="file" accept="application/pdf" multiple onChange={(e) => setMergeFiles(Array.from(e.target.files || []))} className="block text-sm" />
            {mergeFiles.length > 0 && (
              <p className="text-xs font-semibold text-slate-600">
                Selected ({mergeFiles.length}): {mergeFiles.map((f) => f.name).join(', ')}
              </p>
            )}
            <button onClick={runMerge} disabled={mergeFiles.length < 2 || busy} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50">
              {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Combine className="h-4 w-4" />}
              Merge & Download
            </button>
          </div>
        )}

        {active === 'split' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Split / Extract PDF Pages</h2>
            <input type="file" accept="application/pdf" onChange={(e) => setSplitFile(e.target.files?.[0] || null)} className="block text-sm" />
            <input value={splitRange} onChange={(e) => setSplitRange(e.target.value)} placeholder="e.g. 1-3, 5, 7" className="max-w-xs rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <button onClick={runSplit} disabled={!splitFile || busy} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50">
              {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Scissors className="h-4 w-4" />}
              Extract & Download PDF
            </button>
          </div>
        )}

        {active === 'img-pdf' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-slate-900">Images → A4 PDF Converter</h2>
            <input type="file" accept="image/*" multiple onChange={(e) => setImgFiles(Array.from(e.target.files || []))} className="block text-sm" />
            {imgFiles.length > 0 && (
              <p className="text-xs font-semibold text-slate-600">
                Selected {imgFiles.length} image(s)
              </p>
            )}
            <button onClick={runImgToPdf} disabled={!imgFiles.length || busy} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50">
              {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Convert to A4 PDF
            </button>
          </div>
        )}

        {active === 'upi-qr' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <h2 className="text-lg font-bold text-slate-900">UPI QR & Shop Rate List Poster</h2>
              <input value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="Shop Name" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <input value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="yourshop@ybl" className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm" />
              <input value={upiAmount} onChange={(e) => setUpiAmount(e.target.value)} placeholder="Fixed Amount ₹ (leave empty for any amount)" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <div className="grid grid-cols-3 gap-2">
                <input value={rateBw} onChange={(e) => setRateBw(e.target.value)} placeholder="B&W ₹" className="rounded-lg border px-2 py-1.5 text-sm" />
                <input value={rateDuplex} onChange={(e) => setRateDuplex(e.target.value)} placeholder="Duplex ₹" className="rounded-lg border px-2 py-1.5 text-sm" />
                <input value={rateColor} onChange={(e) => setRateColor(e.target.value)} placeholder="Color ₹" className="rounded-lg border px-2 py-1.5 text-sm" />
              </div>
              <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-brand-700">
                <Printer className="h-4 w-4" />
                Print Poster
              </button>
            </div>

            <div className="printable-area rounded-3xl border-2 border-slate-900 bg-white p-6 text-center shadow-sm">
              <h3 className="text-xl font-black text-slate-900">{shopName}</h3>
              <div className="my-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                <div><p className="text-slate-500">B&W Single</p><p className="text-lg font-black">₹{rateBw}</p></div>
                <div><p className="text-slate-500">B&W Duplex</p><p className="text-lg font-black">₹{rateDuplex}</p></div>
                <div><p className="text-slate-500">Color A4</p><p className="text-lg font-black text-brand-700">₹{rateColor}</p></div>
              </div>
              {upiQr && <img src={upiQr} alt="UPI QR" className="mx-auto h-48 w-48 rounded-xl border border-slate-200 p-2" />}
              <p className="mt-2 font-mono text-xs font-bold text-slate-700">{upiId}</p>
              <p className="text-[11px] text-emerald-700">Accepts GPay · PhonePe · Paytm · BHIM</p>
            </div>
          </div>
        )}

        {resultMsg && (
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
            {resultMsg}
          </div>
        )}
      </div>
    </div>
  );
}
