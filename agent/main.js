const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  listWindowsPrinters,
  resolvePrinterName,
  printFileSilently,
  secureDeleteTempFile,
} = require('./printer');

let mainWindow = null;
let tray = null;
let pollTimer = null;
let heartbeatTimer = null;
let activeJobsInFlight = new Set();
let logs = [];
let detectedPrinters = [];

const APP_VERSION = '1.0.1';
const DEFAULT_SERVER_URL = 'https://scanseprint-pro.vercel.app';

function getConfigPath() {
  return path.join(app.getPath('userData'), 'agent-config.json');
}

function loadConfig() {
  try {
    const p = getConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      // Auto-upgrade legacy localhost default when unpaired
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
    printerMap: { bw: '', color: '', a3: '', legal: '' },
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

function notifyState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('agent:state', {
      config,
      printers: detectedPrinters,
      logs,
      paired: Boolean(config.token),
    });
  }
  updateTrayMenu();
}

function updateTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: `ScanSePrint Agent (${config.paused ? 'PAUSED' : 'ACTIVE'})`, enabled: false },
    { type: 'separator' },
    { label: 'Open Control Window', click: () => mainWindow && mainWindow.show() },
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
    addLog(`Heartbeat failed: ${err.message}`, 'warn');
  }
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
      if (activeJobsInFlight.has(job.id) || !job.files?.length) continue;
      activeJobsInFlight.add(job.id);
      processSingleOrder(job).finally(() => activeJobsInFlight.delete(job.id));
    }
  } catch (err) {
    addLog(`Job poll error: ${err.message}`, 'warn');
  }
}

async function processSingleOrder(job) {
  addLog(`Received order ${job.orderNo} (${job.files.length} file(s)) for ${job.customerName}.`);

  // Mark printing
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

  let allOk = true;
  for (const fileJob of job.files) {
    const ext = path.extname(fileJob.originalName) || '.pdf';
    const tempFile = path.join(tmpDir, `${Date.now()}_${fileJob.id}${ext}`);
    try {
      const dlRes = await fetch(`${config.serverUrl}${fileJob.downloadUrl}`, {
        headers: { Authorization: `Bearer ${config.token}` },
      });
      if (!dlRes.ok) throw new Error(`Download failed (${dlRes.status})`);

      const arr = await dlRes.arrayBuffer();
      fs.writeFileSync(tempFile, Buffer.from(arr));

      const targetPrinter = resolvePrinterName(fileJob, config.printerMap, detectedPrinters);
      const printResult = await printFileSilently({
        filePath: tempFile,
        printerName: targetPrinter,
        fileJob,
      });

      addLog(
        `Printed ${fileJob.originalName} → ${printResult.printer || 'Default'} (${fileJob.colorMode.toUpperCase()}, ${fileJob.copies}x).`,
        'ok'
      );
    } catch (err) {
      allOk = false;
      addLog(`Print failed for ${fileJob.originalName}: ${err.message}`, 'error');
    } finally {
      secureDeleteTempFile(tempFile);
    }
  }

  if (allOk) {
    await fetch(`${config.serverUrl}/api/orders/${job.id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.token}`,
      },
      body: JSON.stringify({ status: 'printed' }),
    }).catch(() => {});
    addLog(`Order ${job.orderNo} completed! Local temp files securely wiped.`, 'ok');
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 520,
    height: 680,
    resizable: true,
    title: 'ScanSePrint Pro Agent',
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
  addLog(`Detected ${detectedPrinters.length} printer(s).`);

  // Create crisp built-in tray icon (16x16 brand-blue PNG data URL)
  const iconDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWElEQVQ4y2NkYPj/n4EBCxg1gIGBgYGRkZFh8H8GBgYGRjQ2IwMDIwMDw/8MDAwMjIwMDIxIbEZGRgZGRkaG/////2dkZGRgZGBgYGD4jw8PdgNGDSAAAwAApXUP3V1aJ7cAAAAASUVORK5CYII=';
  const icon = nativeImage.createFromDataURL(iconDataUrl);
  tray = new Tray(icon);
  tray.setToolTip('ScanSePrint Pro Agent');
  tray.on('double-click', () => mainWindow && mainWindow.show());
  updateTrayMenu();

  createWindow();

  heartbeatTimer = setInterval(sendHeartbeat, 15_000);
  pollTimer = setInterval(pollAndProcessJobs, 5_000);
  sendHeartbeat();
});

app.on('before-quit', () => {
  app.isQuiting = true;
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (pollTimer) clearInterval(pollTimer);
});

// ---------- IPC Handlers ----------
ipcMain.handle('agent:getState', async () => {
  detectedPrinters = await listWindowsPrinters();
  return { config, printers: detectedPrinters, logs, paired: Boolean(config.token) };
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
  addLog(`Refreshed printer list (${detectedPrinters.length} found).`);
  await sendHeartbeat();
  notifyState();
  return detectedPrinters;
});

ipcMain.handle('agent:pollNow', async () => {
  addLog('Checking print queue manually…');
  await pollAndProcessJobs();
  return { ok: true };
});
