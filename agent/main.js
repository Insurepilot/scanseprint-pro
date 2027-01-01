const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  DEMO_PRINTER_NAME,
  isDemoPrinter,
  listWindowsPrinters,
  resolvePrinterName,
  printFileSilently,
  secureDeleteTempFile,
} = require('./printer');

let mainWindow = null;
let tray = null;
let pollTimer = null;
let heartbeatTimer = null;
const activeJobsInFlight = new Set();
const completedOrderIds = new Set();
let logs = [];
let detectedPrinters = [DEMO_PRINTER_NAME];
let currentPrintState = {
  status: 'idle', // idle | printing | printed
  orderNo: '',
  label: 'Ready — waiting for orders or click Test Demo Print',
  progress: 0,
  printedCount: 0,
};

const APP_VERSION = '1.0.2';
const DEFAULT_SERVER_URL = 'https://scanseprint-pro.vercel.app';

function getConfigPath() {
  return path.join(app.getPath('userData'), 'agent-config.json');
}

function loadConfig() {
  try {
    const p = getConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (!parsed.token && (!parsed.serverUrl || parsed.serverUrl === 'http://localhost:3000')) {
        parsed.serverUrl = DEFAULT_SERVER_URL;
      }
      return parsed;
    }
  } catch {
    // ignore corrupt config
  }
  return {
    serverUrl: DEFAULT_SERVER_URL,
    token: '',
    shopName: '',
    deviceName: os.hostname() || 'Shop Windows PC',
    paused: false,
    autoPrintEnabled: true,
    launchOnStartup: false,
    printerMap: { bw: DEMO_PRINTER_NAME, color: DEMO_PRINTER_NAME, a3: DEMO_PRINTER_NAME, legal: DEMO_PRINTER_NAME },
  };
}

let config = null;

function saveConfig() {
  fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
}

function addLog(message, level = 'info') {
  const entry = {
    time: new Date().toLocaleTimeString('en-IN'),
    level,
    message,
  };
  logs.unshift(entry);
  if (logs.length > 80) logs = logs.slice(0, 80);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('agent:log', logs);
  }
}

function setPrintAnimation(patch) {
  currentPrintState = { ...currentPrintState, ...patch };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('agent:printState', currentPrintState);
  }
}

function notifyState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('agent:state', {
      config,
      printers: detectedPrinters,
      logs,
      paired: Boolean(config.token),
      printState: currentPrintState,
    });
  }
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: `ScanSePrint Agent v${APP_VERSION} (${config.paused ? 'PAUSED' : 'LIVE'})`, enabled: false },
    { type: 'separator' },
    { label: 'Open Control Window', click: () => mainWindow && mainWindow.show() },
    { label: 'Test Demo Print', click: () => runDemoPrintTest() },
    {
      label: config.paused ? 'Resume Auto-Print' : 'Pause Auto-Print',
      click: () => {
        config.paused = !config.paused;
        saveConfig();
        sendHeartbeat();
        notifyState();
        addLog(config.paused ? 'Queue paused from tray.' : 'Queue resumed from tray.');
      },
    },
    { type: 'separator' },
    { label: 'Quit Agent', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

async function sendHeartbeat() {
  if (!config?.token) return;
  try {
    await fetch(`${config.serverUrl}/api/agent/heartbeat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.token}`,
      },
      body: JSON.stringify({
        printers: detectedPrinters,
        printerMap: config.printerMap,
        paused: config.paused,
        appVersion: APP_VERSION,
      }),
    });
  } catch (err) {
    addLog(`Heartbeat error: ${err.message}`, 'warn');
  }
}

async function runDemoPrintTest() {
  if (currentPrintState.status === 'printing') return;
  const demoNo = `DEMO-${Math.floor(100 + Math.random() * 899)}`;
  addLog(`Starting 3D Demo Virtual Print (${demoNo})…`, 'info');
  setPrintAnimation({ status: 'printing', orderNo: demoNo, label: 'Preparing Demo A4 Sheet…', progress: 20 });
  await new Promise((r) => setTimeout(r, 900));
  setPrintAnimation({ label: 'Feeding sheet into Demo Virtual Printer…', progress: 60 });
  await new Promise((r) => setTimeout(r, 1200));
  setPrintAnimation({ label: 'Finalizing & wiping temporary buffer…', progress: 92 });
  await new Promise((r) => setTimeout(r, 900));
  setPrintAnimation({
    status: 'printed',
    orderNo: demoNo,
    label: `Demo Print ${demoNo} completed cleanly!`,
    progress: 100,
    printedCount: currentPrintState.printedCount + 1,
  });
  addLog(`Demo Virtual Printer finished ${demoNo}! (No paper used)`, 'ok');
  setTimeout(() => {
    if (currentPrintState.orderNo === demoNo) {
      setPrintAnimation({ status: 'idle', orderNo: '', label: 'Ready — waiting for orders or click Test Demo Print', progress: 0 });
    }
  }, 4000);
}

async function pollAndProcessJobs() {
  if (!config?.token || config.paused || !config.autoPrintEnabled) return;

  try {
    const res = await fetch(`${config.serverUrl}/api/agent/jobs`, {
      headers: { Authorization: `Bearer ${config.token}` },
    });
    if (!res.ok) return;
    const data = await res.json();
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];

    for (const job of jobs) {
      if (activeJobsInFlight.has(job.id) || completedOrderIds.has(job.id)) continue;
      if (!job.files?.length && !job.manualTrigger) continue;
      activeJobsInFlight.add(job.id);
      processSingleOrder(job).finally(() => activeJobsInFlight.delete(job.id));
    }
  } catch (err) {
    addLog(`Queue poll error: ${err.message}`, 'warn');
  }
}

async function processSingleOrder(job) {
  const fileCount = job.files?.length || 1;
  addLog(
    `Picked up order ${job.orderNo} (${job.customerName}, ${fileCount} file(s)${job.manualTrigger ? ' — Start Printing tapped!' : ''}).`,
    'info'
  );
  setPrintAnimation({
    status: 'printing',
    orderNo: job.orderNo,
    label: `Printing ${job.orderNo} for ${job.customerName}…`,
    progress: 18,
  });

  // Notify web dashboard status = printing
  await fetch(`${config.serverUrl}/api/orders/${job.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.token}`,
    },
    body: JSON.stringify({ status: 'printing' }),
  }).catch(() => {});

  const tmpDir = path.join(os.tmpdir(), 'scanseprint-vault-tmp');
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

  const filesToProcess = job.files?.length ? job.files : [{ id: 'demo', originalName: `${job.orderNo}.pdf`, colorMode: 'bw', copies: 1, paperSize: 'A4' }];
  let allOk = true;

  for (let idx = 0; idx < filesToProcess.length; idx++) {
    const fileJob = filesToProcess[idx];
    const pct = Math.min(90, 25 + Math.round(((idx + 1) / filesToProcess.length) * 65));
    const targetPrinter = resolvePrinterName(fileJob, config.printerMap, detectedPrinters);
    const ext = path.extname(fileJob.originalName || '') || '.pdf';
    const tempFile = path.join(tmpDir, `${Date.now()}_${fileJob.id}${ext}`);

    try {
      setPrintAnimation({
        label: `${fileJob.originalName} → ${targetPrinter}`,
        progress: pct - 15,
      });

      if (isDemoPrinter(targetPrinter) || !fileJob.downloadUrl) {
        // Virtual Demo Printer simulation (zero hardware required!)
        await printFileSilently({ filePath: tempFile, printerName: DEMO_PRINTER_NAME, fileJob });
        addLog(`[DEMO PRINT] ${fileJob.originalName} → ${DEMO_PRINTER_NAME} (${String(fileJob.colorMode).toUpperCase()}, ${fileJob.copies}x).`, 'ok');
      } else {
        const dlRes = await fetch(`${config.serverUrl}${fileJob.downloadUrl}`, {
          headers: { Authorization: `Bearer ${config.token}` },
        });
        if (!dlRes.ok) {
          // Graceful fallback to Demo animation log if cloud vault needs service_role key
          addLog(`Cloud file stream HTTP ${dlRes.status} — switch printer to "${DEMO_PRINTER_NAME}" or add SUPABASE_SERVICE_ROLE_KEY in Vercel for raw PDF spooling.`, 'warn');
          await printFileSilently({ filePath: tempFile, printerName: DEMO_PRINTER_NAME, fileJob });
        } else {
          const arr = await dlRes.arrayBuffer();
          fs.writeFileSync(tempFile, Buffer.from(arr));
          const printResult = await printFileSilently({ filePath: tempFile, printerName: targetPrinter, fileJob });
          addLog(`Printed ${fileJob.originalName} → ${printResult.printer} (${printResult.engine}).`, 'ok');
        }
      }

      setPrintAnimation({ progress: pct });
    } catch (err) {
      allOk = false;
      addLog(`Print error (${fileJob.originalName}): ${err.message}`, 'error');
    } finally {
      secureDeleteTempFile(tempFile);
    }
  }

  if (allOk) {
    completedOrderIds.add(job.id);
    await fetch(`${config.serverUrl}/api/orders/${job.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.token}`,
      },
      body: JSON.stringify({ status: 'printed' }),
    }).catch(() => {});

    setPrintAnimation({
      status: 'printed',
      orderNo: job.orderNo,
      label: `Order ${job.orderNo} READY! Temp buffer wiped.`,
      progress: 100,
      printedCount: currentPrintState.printedCount + 1,
    });
    addLog(`Order ${job.orderNo} marked READY on web dashboard!`, 'ok');

    setTimeout(() => {
      if (currentPrintState.orderNo === job.orderNo) {
        setPrintAnimation({ status: 'idle', orderNo: '', label: 'Ready — waiting for orders or click Test Demo Print', progress: 0 });
      }
    }, 5000);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 540,
    height: 760,
    resizable: true,
    title: 'ScanSePrint Pro Agent v1.0.2',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('close', (e) => {
    if (!app.isQuiting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

app.whenReady().then(async () => {
  config = loadConfig();
  detectedPrinters = await listWindowsPrinters();
  addLog(`Ready (v${APP_VERSION}). Found ${detectedPrinters.length} printer option(s) incl. Demo Virtual Printer.`);

  const iconDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWElEQVQ4y2NkYPj/n4EBCxg1gIGBgYGRkZFh8H8GBgYGRjQ2IwMDIwMDw/8MDAwMjIwMDIxIbEZGRgZGRkaG/////2dkZGRgZGBgYGD4jw8PdgNGDSAAAwAApXUP3V1aJ7cAAAAASUVORK5CYII=';
  const icon = nativeImage.createFromDataURL(iconDataUrl);
  tray = new Tray(icon);
  tray.setToolTip('ScanSePrint Pro Agent');
  tray.on('double-click', () => mainWindow && mainWindow.show());
  updateTrayMenu();

  createWindow();

  heartbeatTimer = setInterval(sendHeartbeat, 12_000);
  pollTimer = setInterval(pollAndProcessJobs, 3_000);
  sendHeartbeat();
});

app.on('before-quit', () => {
  app.isQuiting = true;
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (pollTimer) clearInterval(pollTimer);
});

ipcMain.handle('agent:getState', async () => {
  detectedPrinters = await listWindowsPrinters();
  return { config, printers: detectedPrinters, logs, paired: Boolean(config.token), printState: currentPrintState };
});

ipcMain.handle('agent:pair', async (_evt, { serverUrl, code, deviceName }) => {
  const cleanUrl = (serverUrl || DEFAULT_SERVER_URL).trim().replace(/\/+$/, '');
  const cleanCode = String(code || '').replace(/\D/g, '').trim();
  if (cleanCode.length !== 6) {
    throw new Error('Please enter the exact 6-digit pairing code.');
  }
  const res = await fetch(`${cleanUrl}/api/agent/pair`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: cleanCode, deviceName, appVersion: APP_VERSION }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Pairing failed (HTTP ${res.status})`);

  config.serverUrl = cleanUrl;
  config.token = data.token;
  config.shopName = data.shop?.name || '';
  config.deviceName = deviceName || config.deviceName;
  saveConfig();
  await sendHeartbeat();
  addLog(`Successfully paired with ${config.shopName}!`, 'ok');
  notifyState();
  return { ok: true, shopName: config.shopName };
});

ipcMain.handle('agent:unpair', async () => {
  config.token = '';
  config.shopName = '';
  saveConfig();
  addLog('Unpaired this PC from shop dashboard.', 'warn');
  notifyState();
  return { ok: true };
});

ipcMain.handle('agent:saveSettings', async (_evt, patch) => {
  config = {
    ...config,
    ...patch,
    printerMap: patch.printerMap ? { ...config.printerMap, ...patch.printerMap } : config.printerMap,
  };
  saveConfig();
  if (patch.launchOnStartup !== undefined) {
    app.setLoginItemSettings({ openAtLogin: Boolean(config.launchOnStartup) });
  }
  await sendHeartbeat();
  addLog('Updated printer mapping & settings.');
  notifyState();
  return { ok: true, config };
});

ipcMain.handle('agent:refreshPrinters', async () => {
  detectedPrinters = await listWindowsPrinters();
  addLog(`Refreshed printers (${detectedPrinters.length} available).`);
  await sendHeartbeat();
  notifyState();
  return detectedPrinters;
});

ipcMain.handle('agent:pollNow', async () => {
  addLog('Checking print queue manually…');
  await pollAndProcessJobs();
  return { ok: true };
});

ipcMain.handle('agent:demoPrint', async () => {
  await runDemoPrintTest();
  return { ok: true };
});
