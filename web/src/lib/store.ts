import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  AgentRecord,
  DatabaseSchema,
  Order,
  OrderFile,
  OrderFileInput,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PrinterMapping,
  PrivacyAuditLog,
  Shop,
} from './types';
import {
  decryptBuffer,
  encryptBuffer,
  generatePairingCode,
  generatePickupPin,
  generateSecureToken,
  hashToken,
} from './crypto';
import { calculateOrderTotals } from './pricing';
import { broadcastEvent } from './events';

const BASE_DATA_DIR = process.env.VERCEL
  ? path.join('/tmp', 'scanseprint-data')
  : path.join(process.cwd(), 'data');
const DATA_DIR = BASE_DATA_DIR;
const DB_FILE = path.join(DATA_DIR, 'db.json');
const VAULT_DIR = path.join(DATA_DIR, 'vault');

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(VAULT_DIR)) fs.mkdirSync(VAULT_DIR, { recursive: true });
}

function createInitialDb(): DatabaseSchema {
  const now = new Date();
  const agoMin = (m: number) => new Date(now.getTime() - m * 60 * 1000).toISOString();

  const shopId = 'shop_demo_01';
  const defaultShop: Shop = {
    id: shopId,
    slug: 'demo-cyber-cafe',
    name: 'Sharma Digital Cyber Café',
    tagline: 'Fast QR Print • Passport Photo • CSC & Online Forms',
    ownerName: 'Rajesh Sharma',
    phone: '9876543210',
    address: 'Station Road, Near City Mall, Patna',
    upiId: 'sharmaprint@ybl',
    isOpen: true,
    openHours: '8:00 AM – 9:30 PM',
    autoPrintPaid: false,
    requirePickupPin: true,
    maxFilesPerOrder: 10,
    maxFileSizeMb: 20,
    pricing: {
      bwSingleA4: 2,
      bwDuplexA4: 3,
      colorSingleA4: 10,
      colorDuplexA4: 18,
      a3Multiplier: 2,
      legalMultiplier: 1.25,
      bulkDiscounts: [
        { minSheets: 20, discountPercent: 10 },
        { minSheets: 50, discountPercent: 15 },
        { minSheets: 100, discountPercent: 20 },
      ],
    },
    stock: {
      a4Sheets: 420,
      a3Sheets: 85,
      legalSheets: 120,
      lowPaperThreshold: 100,
      bwTonerPercent: 68,
      colorInkPercent: 54,
      lowInkThreshold: 20,
    },
    createdAt: agoMin(60 * 24 * 12),
    updatedAt: agoMin(10),
  };

  const sampleOrders: Order[] = [
    {
      id: 'ord_demo_101',
      orderNo: 'SP-1001',
      pickupPin: '4829',
      shopId,
      customerName: 'Aman Verma',
      customerPhone: '9811002233',
      notes: 'Urgent exam admit card, neat print please',
      paymentMethod: 'upi',
      paymentStatus: 'awaiting_verify',
      utrNumber: '436619820144',
      status: 'queued',
      rawSubtotal: 12,
      discountPercent: 0,
      discountAmount: 0,
      totalAmount: 12,
      totalPages: 3,
      totalSheets: 3,
      bwSheets: 2,
      colorSheets: 1,
      stockDeducted: false,
      files: [
        {
          id: 'file_demo_1',
          orderId: 'ord_demo_101',
          originalName: 'SSC_Admit_Card_2027.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 184220,
          totalPages: 1,
          copies: 1,
          colorMode: 'color',
          duplex: false,
          paperSize: 'A4',
          pageRange: 'all',
          orientation: 'portrait',
          nUp: 1,
          fitToPage: true,
          selectedPagesCount: 1,
          physicalSheets: 1,
          subtotal: 10,
          storagePath: '',
          encIv: '',
          encAuthTag: '',
          encrypted: true,
          hasBlob: false,
          deletedAt: null,
        },
        {
          id: 'file_demo_2',
          orderId: 'ord_demo_101',
          originalName: 'ID_Proof_Aadhaar.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 92400,
          totalPages: 1,
          copies: 1,
          colorMode: 'bw',
          duplex: false,
          paperSize: 'A4',
          pageRange: 'all',
          orientation: 'portrait',
          nUp: 1,
          fitToPage: true,
          selectedPagesCount: 1,
          physicalSheets: 1,
          subtotal: 2,
          storagePath: '',
          encIv: '',
          encAuthTag: '',
          encrypted: true,
          hasBlob: false,
          deletedAt: null,
        },
      ],
      createdAt: agoMin(6),
      updatedAt: agoMin(5),
      printedAt: null,
      collectedAt: null,
      cancelledAt: null,
      filesPurgedAt: null,
      purgeReason: null,
    },
    {
      id: 'ord_demo_102',
      orderNo: 'SP-1002',
      pickupPin: '7314',
      shopId,
      customerName: 'Priya Singh',
      customerPhone: '',
      notes: 'Staple top left corner',
      paymentMethod: 'cash',
      paymentStatus: 'paid',
      utrNumber: '',
      status: 'printed',
      rawSubtotal: 36,
      discountPercent: 0,
      discountAmount: 0,
      totalAmount: 36,
      totalPages: 24,
      totalSheets: 12,
      bwSheets: 12,
      colorSheets: 0,
      stockDeducted: true,
      files: [
        {
          id: 'file_demo_3',
          orderId: 'ord_demo_102',
          originalName: 'BCA_Semester5_Notes.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 1420310,
          totalPages: 24,
          copies: 1,
          colorMode: 'bw',
          duplex: true,
          paperSize: 'A4',
          pageRange: 'all',
          orientation: 'portrait',
          nUp: 1,
          fitToPage: true,
          selectedPagesCount: 24,
          physicalSheets: 12,
          subtotal: 36,
          storagePath: '',
          encIv: '',
          encAuthTag: '',
          encrypted: true,
          hasBlob: false,
          deletedAt: null,
        },
      ],
      createdAt: agoMin(42),
      updatedAt: agoMin(28),
      printedAt: agoMin(28),
      collectedAt: null,
      cancelledAt: null,
      filesPurgedAt: null,
      purgeReason: null,
    },
  ];

  const auditLogs: PrivacyAuditLog[] = [
    {
      id: 'log_init_1',
      orderNo: 'SP-1001',
      action: 'encrypted_upload',
      detail: '2 files locked with AES-256-GCM before storage.',
      timestamp: agoMin(6),
    },
    {
      id: 'log_init_2',
      orderNo: 'SP-1002',
      action: 'encrypted_upload',
      detail: '1 file locked with AES-256-GCM before storage.',
      timestamp: agoMin(42),
    },
  ];

  return {
    shops: [defaultShop],
    orders: sampleOrders,
    agents: [],
    pairingCodes: [],
    auditLogs,
  };
}

function readDb(): DatabaseSchema {
  ensureDirs();
  if (!fs.existsSync(DB_FILE)) {
    const seeded = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(seeded, null, 2), 'utf8');
    return seeded;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  return JSON.parse(raw) as DatabaseSchema;
}

function writeDb(db: DatabaseSchema) {
  ensureDirs();
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

function addAuditLog(
  db: DatabaseSchema,
  orderNo: string,
  action: PrivacyAuditLog['action'],
  detail: string
) {
  db.auditLogs.unshift({
    id: `log_${crypto.randomUUID().slice(0, 8)}`,
    orderNo,
    action,
    detail,
    timestamp: new Date().toISOString(),
  });
  if (db.auditLogs.length > 150) {
    db.auditLogs = db.auditLogs.slice(0, 150);
  }
}

function removeBlobFile(storagePath: string): boolean {
  if (!storagePath) return false;
  const full = path.join(VAULT_DIR, path.basename(storagePath));
  if (fs.existsSync(full)) {
    try {
      // Zero-overwrite before unlinking for extra privacy
      const stat = fs.statSync(full);
      if (stat.size > 0 && stat.size < 25 * 1024 * 1024) {
        fs.writeFileSync(full, Buffer.alloc(Math.min(stat.size, 4096)));
      }
      fs.unlinkSync(full);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

// ---------- Shops ----------

export function getPrimaryShop(): Shop {
  const db = readDb();
  return db.shops[0];
}

export function getShopBySlug(slug: string): Shop | null {
  const db = readDb();
  return (
    db.shops.find((s) => s.slug.toLowerCase() === slug.toLowerCase()) || null
  );
}

export function updateShop(patch: Partial<Shop>): Shop {
  const db = readDb();
  const shop = db.shops[0];
  const updated: Shop = {
    ...shop,
    ...patch,
    id: shop.id,
    pricing: patch.pricing
      ? {
          ...shop.pricing,
          ...patch.pricing,
          bulkDiscounts:
            patch.pricing.bulkDiscounts ?? shop.pricing.bulkDiscounts,
        }
      : shop.pricing,
    stock: patch.stock ? { ...shop.stock, ...patch.stock } : shop.stock,
    updatedAt: new Date().toISOString(),
  };
  db.shops[0] = updated;
  writeDb(db);
  broadcastEvent({ type: 'shop_updated', shopId: updated.id, data: updated });
  return updated;
}

// ---------- Orders ----------

export function listOrders(params?: {
  shopId?: string;
  status?: string;
  search?: string;
}): Order[] {
  const db = readDb();
  let result = [...db.orders];
  if (params?.shopId) {
    result = result.filter((o) => o.shopId === params.shopId);
  }
  if (params?.status && params.status !== 'all') {
    if (params.status === 'pending_payment') {
      result = result.filter((o) => o.paymentStatus !== 'paid' && o.status !== 'cancelled');
    } else {
      result = result.filter((o) => o.status === params.status);
    }
  }
  if (params?.search) {
    const q = params.search.toLowerCase().trim();
    result = result.filter(
      (o) =>
        o.orderNo.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.includes(q) ||
        o.pickupPin.includes(q) ||
        o.files.some((f) => f.originalName.toLowerCase().includes(q))
    );
  }
  return result.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function getOrderById(idOrNo: string): Order | null {
  const db = readDb();
  return (
    db.orders.find(
      (o) =>
        o.id === idOrNo ||
        o.orderNo.toLowerCase() === idOrNo.toLowerCase()
    ) || null
  );
}

export function saveEncryptedOrder(params: {
  shopSlug: string;
  customerName: string;
  customerPhone: string;
  notes: string;
  paymentMethod: PaymentMethod;
  utrNumber: string;
  files: Array<{ meta: OrderFileInput; buffer: Buffer }>;
}): Order {
  ensureDirs();
  const db = readDb();
  const shop =
    db.shops.find((s) => s.slug.toLowerCase() === params.shopSlug.toLowerCase()) ||
    db.shops[0];

  const orderId = `ord_${crypto.randomUUID().slice(0, 10)}`;
  const maxExisting = db.orders.reduce((max, o) => {
    const match = /^SP-(\d+)$/.exec(o.orderNo);
    const num = match ? parseInt(match[1], 10) : 1000;
    return num > max ? num : max;
  }, 1000);
  const orderNo = `SP-${maxExisting + 1}`;
  const pickupPin = generatePickupPin();
  const now = new Date().toISOString();

  const totals = calculateOrderTotals(
    params.files.map((f) => f.meta),
    shop.pricing
  );

  const savedFiles: OrderFile[] = params.files.map((item, idx) => {
    const fileId = `file_${crypto.randomUUID().slice(0, 10)}`;
    const storageFileName = `${fileId}.enc`;
    const enc = encryptBuffer(item.buffer);
    fs.writeFileSync(path.join(VAULT_DIR, storageFileName), enc.ciphertext);

    const calc = totals.breakdown[idx];
    return {
      ...item.meta,
      id: fileId,
      orderId,
      selectedPagesCount: calc.selectedPagesCount,
      physicalSheets: calc.physicalSheets,
      subtotal: calc.subtotal,
      storagePath: storageFileName,
      encIv: enc.iv,
      encAuthTag: enc.authTag,
      encrypted: true,
      hasBlob: true,
      deletedAt: null,
    };
  });

  const paymentStatus: PaymentStatus =
    params.paymentMethod === 'upi' && params.utrNumber.trim().length >= 6
      ? 'awaiting_verify'
      : 'pending';

  const order: Order = {
    id: orderId,
    orderNo,
    pickupPin,
    shopId: shop.id,
    customerName: params.customerName.trim() || 'Walk-in Customer',
    customerPhone: params.customerPhone.trim(),
    notes: params.notes.trim(),
    paymentMethod: params.paymentMethod,
    paymentStatus,
    utrNumber: params.utrNumber.trim(),
    status: 'queued',
    rawSubtotal: totals.rawSubtotal,
    discountPercent: totals.discountPercent,
    discountAmount: totals.discountAmount,
    totalAmount: totals.totalAmount,
    totalPages: totals.totalPages,
    totalSheets: totals.totalSheets,
    bwSheets: totals.bwSheets,
    colorSheets: totals.colorSheets,
    stockDeducted: false,
    files: savedFiles,
    createdAt: now,
    updatedAt: now,
    printedAt: null,
    collectedAt: null,
    cancelledAt: null,
    filesPurgedAt: null,
    purgeReason: null,
  };

  db.orders.unshift(order);
  addAuditLog(
    db,
    orderNo,
    'encrypted_upload',
    `${savedFiles.length} file(s) encrypted with AES-256-GCM and saved in private vault.`
  );
  writeDb(db);

  broadcastEvent({
    type: 'order_created',
    shopId: shop.id,
    orderId: order.id,
    orderNo: order.orderNo,
    data: order,
  });

  return order;
}

export function updateOrder(
  id: string,
  patch: {
    status?: OrderStatus;
    paymentStatus?: PaymentStatus;
    utrNumber?: string;
    verifyPin?: string;
  }
): { order: Order | null; error?: string } {
  const db = readDb();
  const idx = db.orders.findIndex(
    (o) => o.id === id || o.orderNo.toLowerCase() === id.toLowerCase()
  );
  if (idx === -1) return { order: null, error: 'Order not found' };

  const order = db.orders[idx];
  const shop = db.shops.find((s) => s.id === order.shopId) || db.shops[0];
  const now = new Date().toISOString();

  if (patch.verifyPin !== undefined) {
    if (patch.verifyPin.trim() !== order.pickupPin) {
      return { order: null, error: 'Invalid 4-digit Pickup PIN' };
    }
    addAuditLog(
      db,
      order.orderNo,
      'pin_verified',
      `Pickup PIN verified for ${order.customerName}.`
    );
  }

  if (patch.paymentStatus) {
    order.paymentStatus = patch.paymentStatus;
  }
  if (patch.utrNumber !== undefined) {
    order.utrNumber = patch.utrNumber.trim();
    if (order.utrNumber.length >= 6 && order.paymentStatus === 'pending') {
      order.paymentStatus = 'awaiting_verify';
    }
  }
  if (patch.status) {
    order.status = patch.status;
    if (patch.status === 'printed' && !order.printedAt) {
      order.printedAt = now;
    }
    if (patch.status === 'cancelled' && !order.cancelledAt) {
      order.cancelledAt = now;
    }
    if (patch.status === 'collected') {
      order.collectedAt = now;
      // Privacy rule: immediately purge encrypted files upon collection
      let deletedCount = 0;
      for (const f of order.files) {
        if (f.hasBlob && !f.deletedAt) {
          removeBlobFile(f.storagePath);
          f.hasBlob = false;
          f.deletedAt = now;
          deletedCount++;
        }
      }
      if (deletedCount > 0 || !order.filesPurgedAt) {
        order.filesPurgedAt = now;
        order.purgeReason = 'collected_instant_purge';
        addAuditLog(
          db,
          order.orderNo,
          'auto_purge',
          `Order collected: ${deletedCount} encrypted blob(s) securely wiped immediately.`
        );
      }
    }

    // Deduct paper & ink stock once when printed or collected
    if (
      (patch.status === 'printed' || patch.status === 'collected') &&
      !order.stockDeducted
    ) {
      for (const f of order.files) {
        if (f.paperSize === 'A3') {
          shop.stock.a3Sheets = Math.max(0, shop.stock.a3Sheets - f.physicalSheets);
        } else if (f.paperSize === 'Legal') {
          shop.stock.legalSheets = Math.max(0, shop.stock.legalSheets - f.physicalSheets);
        } else {
          shop.stock.a4Sheets = Math.max(0, shop.stock.a4Sheets - f.physicalSheets);
        }
      }
      shop.stock.bwTonerPercent = Math.max(
        0,
        Number((shop.stock.bwTonerPercent - order.bwSheets * 0.08).toFixed(1))
      );
      shop.stock.colorInkPercent = Math.max(
        0,
        Number((shop.stock.colorInkPercent - order.colorSheets * 0.25).toFixed(1))
      );
      shop.updatedAt = now;
      order.stockDeducted = true;
    }
  }

  order.updatedAt = now;
  db.orders[idx] = order;
  writeDb(db);

  broadcastEvent({
    type: 'order_updated',
    shopId: order.shopId,
    orderId: order.id,
    orderNo: order.orderNo,
    data: order,
  });

  return { order };
}

export function readDecryptedOrderFile(
  orderId: string,
  fileId: string,
  actor = 'dashboard'
): { buffer: Buffer; file: OrderFile } | null {
  const db = readDb();
  const order = db.orders.find((o) => o.id === orderId || o.orderNo === orderId);
  if (!order) return null;
  const file = order.files.find((f) => f.id === fileId);
  if (!file || !file.hasBlob || file.deletedAt || !file.storagePath) return null;

  const fullPath = path.join(VAULT_DIR, path.basename(file.storagePath));
  if (!fs.existsSync(fullPath)) return null;

  const encryptedBytes = fs.readFileSync(fullPath);
  const plainBuffer = decryptBuffer(encryptedBytes, file.encIv, file.encAuthTag);

  if (actor === 'agent') {
    addAuditLog(
      db,
      order.orderNo,
      'agent_download',
      `Windows Print Agent decrypted ${file.originalName} for silent printing.`
    );
    writeDb(db);
  }

  return { buffer: plainBuffer, file };
}

export function purgeOrderFilesManually(orderId: string): {
  deletedFiles: number;
  order: Order | null;
} {
  const db = readDb();
  const order = db.orders.find((o) => o.id === orderId || o.orderNo === orderId);
  if (!order) return { deletedFiles: 0, order: null };
  const now = new Date().toISOString();
  let deletedFiles = 0;

  for (const f of order.files) {
    if (f.hasBlob && !f.deletedAt) {
      removeBlobFile(f.storagePath);
      f.hasBlob = false;
      f.deletedAt = now;
      deletedFiles++;
    }
  }
  order.filesPurgedAt = now;
  order.purgeReason = 'manual_shop_purge';
  order.updatedAt = now;
  addAuditLog(
    db,
    order.orderNo,
    'manual_purge',
    `Manually wiped ${deletedFiles} encrypted file(s) from vault.`
  );
  writeDb(db);

  broadcastEvent({
    type: 'files_purged',
    shopId: order.shopId,
    orderId: order.id,
    orderNo: order.orderNo,
  });

  return { deletedFiles, order };
}

export function runAutoCleanup(): {
  scannedOrders: number;
  purgedOrders: number;
  deletedFiles: number;
} {
  const db = readDb();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  let purgedOrders = 0;
  let deletedFiles = 0;

  for (const order of db.orders) {
    const activeFiles = order.files.filter((f) => f.hasBlob && !f.deletedAt);
    if (activeFiles.length === 0) continue;

    let reason: string | null = null;
    const createdMs = new Date(order.createdAt).getTime();

    if (order.status === 'collected') {
      reason = 'collected_instant_purge';
    } else if (
      order.status === 'printed' &&
      order.printedAt &&
      nowMs - new Date(order.printedAt).getTime() >= TWO_HOURS_MS
    ) {
      reason = 'printed_2h_ttl';
    } else if (
      order.status === 'cancelled' &&
      order.cancelledAt &&
      nowMs - new Date(order.cancelledAt).getTime() >= TWO_HOURS_MS
    ) {
      reason = 'cancelled_2h_ttl';
    } else if (nowMs - createdMs >= TWENTY_FOUR_HOURS_MS) {
      reason = 'uploaded_24h_ttl';
    }

    if (reason) {
      let orderDeleted = 0;
      for (const f of activeFiles) {
        removeBlobFile(f.storagePath);
        f.hasBlob = false;
        f.deletedAt = nowIso;
        orderDeleted++;
      }
      order.filesPurgedAt = nowIso;
      order.purgeReason = reason;
      order.updatedAt = nowIso;
      purgedOrders++;
      deletedFiles += orderDeleted;
      addAuditLog(
        db,
        order.orderNo,
        'auto_purge',
        `TTL cleanup (${reason}): wiped ${orderDeleted} encrypted file(s).`
      );
    }
  }

  // Clean expired pairing codes
  db.pairingCodes = db.pairingCodes.filter(
    (p) => !p.used && new Date(p.expiresAt).getTime() > nowMs
  );

  if (purgedOrders > 0) {
    writeDb(db);
    broadcastEvent({
      type: 'files_purged',
      data: { purgedOrders, deletedFiles },
    });
  }

  return {
    scannedOrders: db.orders.length,
    purgedOrders,
    deletedFiles,
  };
}

export function getAuditLogs(limit = 50): PrivacyAuditLog[] {
  const db = readDb();
  return db.auditLogs.slice(0, limit);
}

// ---------- Desktop Print Agent ----------

export function createAgentPairingCode(shopId?: string): {
  code: string;
  expiresAt: string;
} {
  const db = readDb();
  const targetShopId = shopId || db.shops[0].id;
  const code = generatePairingCode();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  db.pairingCodes.push({ code, shopId: targetShopId, expiresAt, used: false });
  writeDb(db);
  return { code, expiresAt };
}

export function exchangePairingCode(params: {
  code: string;
  deviceName: string;
  appVersion?: string;
}): { token: string; agent: AgentRecord; shop: Shop } | null {
  const db = readDb();
  const now = Date.now();
  const rec = db.pairingCodes.find(
    (p) =>
      p.code === params.code.trim() &&
      !p.used &&
      new Date(p.expiresAt).getTime() > now
  );
  if (!rec) return null;

  rec.used = true;
  const rawToken = generateSecureToken(24);
  const agent: AgentRecord = {
    id: `agent_${crypto.randomUUID().slice(0, 8)}`,
    shopId: rec.shopId,
    deviceName: params.deviceName.trim() || 'Shop Windows PC',
    tokenHash: hashToken(rawToken),
    printers: [],
    printerMap: { bw: '', color: '', a3: '', legal: '' },
    paused: false,
    appVersion: params.appVersion || '1.0.0',
    lastSeenAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };

  db.agents.unshift(agent);
  writeDb(db);

  const shop = db.shops.find((s) => s.id === rec.shopId) || db.shops[0];
  broadcastEvent({ type: 'agent_updated', shopId: shop.id, data: agent });
  return { token: rawToken, agent, shop };
}

export function verifyAgentToken(bearerToken: string): AgentRecord | null {
  if (!bearerToken) return null;
  const db = readDb();
  const hashed = hashToken(bearerToken.trim());
  return db.agents.find((a) => a.tokenHash === hashed) || null;
}

export function updateAgentHeartbeat(
  agentId: string,
  patch: {
    printers?: string[];
    printerMap?: Partial<PrinterMapping>;
    paused?: boolean;
    appVersion?: string;
  }
): AgentRecord | null {
  const db = readDb();
  const agent = db.agents.find((a) => a.id === agentId);
  if (!agent) return null;

  if (patch.printers) agent.printers = patch.printers;
  if (patch.printerMap) {
    agent.printerMap = { ...agent.printerMap, ...patch.printerMap };
  }
  if (patch.paused !== undefined) agent.paused = patch.paused;
  if (patch.appVersion) agent.appVersion = patch.appVersion;
  agent.lastSeenAt = new Date().toISOString();
  writeDb(db);

  broadcastEvent({ type: 'agent_updated', shopId: agent.shopId, data: agent });
  return agent;
}

export function listAgentsPublic(shopId?: string) {
  const db = readDb();
  const now = Date.now();
  return db.agents
    .filter((a) => (!shopId ? true : a.shopId === shopId))
    .map((a) => ({
      id: a.id,
      shopId: a.shopId,
      deviceName: a.deviceName,
      printers: a.printers,
      printerMap: a.printerMap,
      paused: a.paused,
      appVersion: a.appVersion,
      lastSeenAt: a.lastSeenAt,
      createdAt: a.createdAt,
      online: now - new Date(a.lastSeenAt).getTime() < 45_000,
    }));
}

// ---------- Analytics ----------

export function getAnalytics(shopId?: string) {
  const db = readDb();
  const shop = db.shops.find((s) => s.id === shopId) || db.shops[0];
  const orders = db.orders.filter((o) => o.shopId === shop.id);

  const todayKey = new Date().toISOString().slice(0, 10);
  let todayRevenue = 0;
  let todayOrders = 0;
  let totalRevenue = 0;
  let totalPages = 0;
  let totalBwSheets = 0;
  let totalColorSheets = 0;
  let upiRevenue = 0;
  let cashRevenue = 0;
  let queuedCount = 0;
  let pendingPayCount = 0;
  let activeEncryptedFiles = 0;
  let purgedFilesCount = 0;

  // Last 7 days revenue buckets
  const dailyMap = new Map<string, { date: string; revenue: number; orders: number }>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, {
      date: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      revenue: 0,
      orders: 0,
    });
  }

  for (const o of orders) {
    if (o.status !== 'cancelled') {
      totalRevenue += o.totalAmount;
      totalPages += o.totalPages;
      totalBwSheets += o.bwSheets;
      totalColorSheets += o.colorSheets;
      if (o.paymentMethod === 'upi') upiRevenue += o.totalAmount;
      else cashRevenue += o.totalAmount;

      const dayKey = o.createdAt.slice(0, 10);
      if (dayKey === todayKey) {
        todayRevenue += o.totalAmount;
        todayOrders++;
      }
      const bucket = dailyMap.get(dayKey);
      if (bucket) {
        bucket.revenue += o.totalAmount;
        bucket.orders++;
      }
    }

    if (o.status === 'queued') queuedCount++;
    if (o.paymentStatus !== 'paid' && o.status !== 'cancelled') pendingPayCount++;

    for (const f of o.files) {
      if (f.hasBlob && !f.deletedAt) activeEncryptedFiles++;
      else if (f.deletedAt) purgedFilesCount++;
    }
  }

  return {
    todayRevenue,
    todayOrders,
    totalRevenue,
    totalOrders: orders.length,
    totalPages,
    totalBwSheets,
    totalColorSheets,
    upiRevenue,
    cashRevenue,
    queuedCount,
    pendingPayCount,
    activeEncryptedFiles,
    purgedFilesCount,
    dailySeries: Array.from(dailyMap.values()),
    stock: shop.stock,
    lowPaperAlert:
      shop.stock.a4Sheets <= shop.stock.lowPaperThreshold ||
      shop.stock.a3Sheets <= 25,
    lowInkAlert:
      shop.stock.bwTonerPercent <= shop.stock.lowInkThreshold ||
      shop.stock.colorInkPercent <= shop.stock.lowInkThreshold,
  };
}
