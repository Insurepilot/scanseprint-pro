import { OrderFileInput, PaperSize, PricingConfig } from './types';

export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  const maxPage = Math.max(1, Math.floor(totalPages || 1));
  const cleaned = (rangeStr || '').trim().toLowerCase();
  if (!cleaned || cleaned === 'all') {
    return Array.from({ length: maxPage }, (_, i) => i + 1);
  }

  const pages = new Set<number>();
  const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);

  for (const part of parts) {
    if (part.includes('-')) {
      const [startRaw, endRaw] = part.split('-').map((x) => x.trim());
      const start = Math.max(1, parseInt(startRaw, 10) || 1);
      const end = Math.min(maxPage, parseInt(endRaw, 10) || maxPage);
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      for (let p = lo; p <= hi; p++) {
        if (p >= 1 && p <= maxPage) pages.add(p);
      }
    } else {
      const num = parseInt(part, 10);
      if (!Number.isNaN(num) && num >= 1 && num <= maxPage) {
        pages.add(num);
      }
    }
  }

  if (pages.size === 0) {
    return Array.from({ length: maxPage }, (_, i) => i + 1);
  }
  return Array.from(pages).sort((a, b) => a - b);
}

export function getSizeMultiplier(paperSize: PaperSize, pricing: PricingConfig): number {
  if (paperSize === 'A3') return pricing.a3Multiplier || 2;
  if (paperSize === 'Legal') return pricing.legalMultiplier || 1.25;
  return 1;
}

export function calculateFilePrice(
  file: OrderFileInput,
  pricing: PricingConfig
): {
  selectedPagesCount: number;
  logicalFaces: number;
  physicalSheets: number;
  unitRate: number;
  subtotal: number;
} {
  const safeCopies = Math.max(1, Math.min(500, Math.floor(file.copies || 1)));
  const selected = parsePageRange(file.pageRange, file.totalPages);
  const selectedPagesCount = selected.length;
  const nUp = file.nUp === 2 || file.nUp === 4 ? file.nUp : 1;

  // Logical printed sides (faces) per copy after N-up packing
  const facesPerCopy = Math.ceil(selectedPagesCount / nUp);
  const totalFaces = facesPerCopy * safeCopies;

  // Physical sheets consumed (duplex puts 2 faces on 1 sheet)
  const sheetsPerCopy = file.duplex ? Math.ceil(facesPerCopy / 2) : facesPerCopy;
  const physicalSheets = sheetsPerCopy * safeCopies;

  const sizeMult = getSizeMultiplier(file.paperSize, pricing);
  let baseRate = 0;

  if (file.colorMode === 'color') {
    baseRate = file.duplex ? pricing.colorDuplexA4 : pricing.colorSingleA4;
  } else {
    baseRate = file.duplex ? pricing.bwDuplexA4 : pricing.bwSingleA4;
  }

  // Duplex pricing is billed per physical sheet if duplex rate > single rate; otherwise per face.
  // To be transparent for Indian Xerox shops:
  // If duplex rate is configured >= single rate (e.g. ₹3 vs ₹2), bill per physical sheet.
  // If duplex rate < single rate (e.g. ₹1.5 vs ₹2), bill per face.
  const unitRate = Number((baseRate * sizeMult).toFixed(2));
  const billPerSheet = file.colorMode === 'color'
    ? pricing.colorDuplexA4 >= pricing.colorSingleA4
    : pricing.bwDuplexA4 >= pricing.bwSingleA4;

  let subtotal = 0;
  if (file.duplex && billPerSheet) {
    // Handle last odd face at single-side rate if facesPerCopy is odd
    const fullDuplexSheets = Math.floor(facesPerCopy / 2) * safeCopies;
    const singleTrailingFaces = (facesPerCopy % 2) * safeCopies;
    const singleRate =
      (file.colorMode === 'color' ? pricing.colorSingleA4 : pricing.bwSingleA4) *
      sizeMult;
    subtotal = fullDuplexSheets * unitRate + singleTrailingFaces * singleRate;
  } else {
    subtotal = totalFaces * unitRate;
  }

  return {
    selectedPagesCount,
    logicalFaces: totalFaces,
    physicalSheets,
    unitRate,
    subtotal: Number(subtotal.toFixed(2)),
  };
}

export function calculateOrderTotals(files: OrderFileInput[], pricing: PricingConfig) {
  let rawSubtotal = 0;
  let totalPages = 0;
  let totalSheets = 0;
  let bwSheets = 0;
  let colorSheets = 0;

  const breakdown = files.map((file) => {
    const calc = calculateFilePrice(file, pricing);
    rawSubtotal += calc.subtotal;
    totalPages += calc.selectedPagesCount * Math.max(1, file.copies);
    totalSheets += calc.physicalSheets;
    if (file.colorMode === 'color') {
      colorSheets += calc.physicalSheets;
    } else {
      bwSheets += calc.physicalSheets;
    }
    return calc;
  });

  // Apply highest qualifying bulk discount tier
  const sortedTiers = [...(pricing.bulkDiscounts || [])].sort(
    (a, b) => b.minSheets - a.minSheets
  );
  const matchedTier = sortedTiers.find((t) => totalSheets >= t.minSheets);
  const discountPercent = matchedTier ? matchedTier.discountPercent : 0;
  const discountAmount = Number(((rawSubtotal * discountPercent) / 100).toFixed(2));
  const totalAmount = Math.max(0, Math.round(rawSubtotal - discountAmount));

  return {
    breakdown,
    rawSubtotal: Number(rawSubtotal.toFixed(2)),
    discountPercent,
    discountAmount,
    totalAmount,
    totalPages,
    totalSheets,
    bwSheets,
    colorSheets,
  };
}

export function buildUpiUri(params: {
  upiId: string;
  shopName: string;
  amount: number;
  note?: string;
}): string {
  const upiId = params.upiId.trim();
  const pn = encodeURIComponent(params.shopName.slice(0, 40));
  const am = params.amount.toFixed(2);
  const tn = encodeURIComponent((params.note || 'Print Order').slice(0, 40));
  return `upi://pay?pa=${upiId}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

export function formatINR(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}
