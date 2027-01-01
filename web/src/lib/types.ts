export type PaperSize = 'A4' | 'A3' | 'Legal';
export type ColorMode = 'bw' | 'color';
export type Orientation = 'portrait' | 'landscape';
export type NUpOption = 1 | 2 | 4;
export type PaymentMethod = 'upi' | 'cash';
export type PaymentStatus = 'pending' | 'awaiting_verify' | 'paid' | 'failed';
export type OrderStatus = 'queued' | 'printing' | 'printed' | 'collected' | 'cancelled';

export interface BulkDiscountTier {
  minSheets: number;
  discountPercent: number;
}

export interface PricingConfig {
  bwSingleA4: number;
  bwDuplexA4: number;
  colorSingleA4: number;
  colorDuplexA4: number;
  a3Multiplier: number;
  legalMultiplier: number;
  bulkDiscounts: BulkDiscountTier[];
}

export interface StockState {
  a4Sheets: number;
  a3Sheets: number;
  legalSheets: number;
  lowPaperThreshold: number;
  bwTonerPercent: number;
  colorInkPercent: number;
  lowInkThreshold: number;
}

export interface Shop {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  ownerName: string;
  phone: string;
  address: string;
  upiId: string;
  isOpen: boolean;
  openHours: string;
  autoPrintPaid: boolean;
  expressMode?: boolean;
  requirePickupPin: boolean;
  maxFilesPerOrder: number;
  maxFileSizeMb: number;
  pricing: PricingConfig;
  stock: StockState;
  createdAt: string;
  updatedAt: string;
}

export interface OrderFileInput {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  totalPages: number;
  copies: number;
  colorMode: ColorMode;
  duplex: boolean;
  paperSize: PaperSize;
  pageRange: string;
  orientation: Orientation;
  nUp: NUpOption;
  fitToPage: boolean;
}

export interface OrderFile extends OrderFileInput {
  id: string;
  orderId: string;
  selectedPagesCount: number;
  physicalSheets: number;
  subtotal: number;
  storagePath: string;
  encIv: string;
  encAuthTag: string;
  encrypted: boolean;
  hasBlob: boolean;
  deletedAt: string | null;
}

export interface Order {
  id: string;
  orderNo: string;
  pickupPin: string;
  shopId: string;
  customerName: string;
  customerPhone: string;
  notes: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  utrNumber: string;
  status: OrderStatus;
  rawSubtotal: number;
  discountPercent: number;
  discountAmount: number;
  totalAmount: number;
  totalPages: number;
  totalSheets: number;
  bwSheets: number;
  colorSheets: number;
  stockDeducted: boolean;
  files: OrderFile[];
  createdAt: string;
  updatedAt: string;
  printedAt: string | null;
  collectedAt: string | null;
  cancelledAt: string | null;
  filesPurgedAt: string | null;
  purgeReason: string | null;
}

export interface PrinterMapping {
  bw: string;
  color: string;
  a3: string;
  legal: string;
}

export interface AgentRecord {
  id: string;
  shopId: string;
  deviceName: string;
  tokenHash: string;
  printers: string[];
  printerMap: PrinterMapping;
  paused: boolean;
  appVersion: string;
  lastSeenAt: string;
  createdAt: string;
}

export interface PairingCodeRecord {
  code: string;
  shopId: string;
  expiresAt: string;
  used: boolean;
}

export interface PrivacyAuditLog {
  id: string;
  orderNo: string;
  action: 'encrypted_upload' | 'agent_download' | 'manual_purge' | 'auto_purge' | 'pin_verified';
  detail: string;
  timestamp: string;
}

export interface DatabaseSchema {
  shops: Shop[];
  orders: Order[];
  agents: AgentRecord[];
  pairingCodes: PairingCodeRecord[];
  auditLogs: PrivacyAuditLog[];
}

export interface SSEEventPayload {
  type:
    | 'order_created'
    | 'order_updated'
    | 'order_deleted'
    | 'agent_updated'
    | 'shop_updated'
    | 'files_purged'
    | 'ping';
  shopId?: string;
  orderId?: string;
  orderNo?: string;
  timestamp: string;
  data?: unknown;
}
