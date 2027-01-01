const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, shell } = require('electron');
// Keep automatic polling responsive even when minimized to tray or unfocused!
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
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
let lastDemoOutputPath = '';

let currentPrintState = {
  status: 'idle', // idle | printing | printed
  orderNo: '',
  label: 'Ready — waiting for orders or click Test Demo Print',
  progress: 0,
  printedCount: 0,
  lastOutputPath: '',
};

const APP_VERSION = '1.0.6';
const DEFAULT_SERVER_URL = 'https://scanseprint-pro.vercel.app';

function getDemoOutputDir() {
  const dir = path.join(app.getPath('documents'), 'PrintPay Demo Prints');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Generates a real printable proof sheet HTML saved inside Documents/PrintPay Demo Prints/
 * so Demo Virtual Printer produces a tangible, viewable & printable output!
 */
function writeDemoProofSheet({ orderNo, customerName, printerName, files, sourceLabel }) {
  const dir = getDemoOutputDir();
  const safeName = String(orderNo || 'DEMO').replace(/[^a-zA-Z0-9_-]/g, '_');
  const outPath = path.join(dir, `${safeName}.html`);
  const rows = (files || [])
    .map(
      (f, i) => `
      <tr>
        <td>${i + 1}</td>
        <td><strong>${String(f.originalName || 'document.pdf')}</strong></td>
        <td>${String(f.colorMode || 'bw').toUpperCase()}</td>
        <td>${f.paperSize || 'A4'} ${f.duplex ? '(Duplex)' : '(Single)'}</td>
        <td>${f.copies || 1}x</td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>PrintPay Output — ${orderNo}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f1f5f9; padding: 32px; color: #0f172a; }
    .sheet { max-width: 720px; margin: 0 auto; background: #fff; border: 2px solid #0f172a; border-radius: 16px; padding: 32px; box-shadow: 0 20px 50px rgba(0,0,0,.1); }
    .badge { display: inline-block; background: #ea580c; color: #fff; font-weight: 900; padding: 6px 12px; border-radius: 8px; font-size: 13px; }
    h1 { margin: 14px 0 4px; font-size: 28px; }
    .meta { color: #475569; font-size: 13px; margin-bottom: 20px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 10px; text-align: left; }
    th { background: #f8fafc; }
    .ok { margin-top: 22px; background: #ecfdf5; border: 1px solid #6ee7b7; color: #065f46; padding: 14px; border-radius: 12px; font-weight: 700; }
    .btn { margin-top: 18px; background: #0f172a; color: #fff; border: none; padding: 10px 18px; border-radius: 10px; font-weight: 700; cursor: pointer; }
    @media print { .btn { display: none; } body { background: #fff; padding: 0; } .sheet { border: none; box-shadow: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <span class="badge">🖨️ PRINTPAY • ${sourceLabel || 'VIRTUAL DEMO OUTPUT'}</span>
    <h1>Order ${orderNo}</h1>
    <div class="meta">
      Customer: <strong>${customerName || 'Test Print'}</strong> · Printer: <strong>${printerName}</strong><br/>
      Completed: <strong>${new Date().toLocaleString('en-IN')}</strong>
    </div>
    <table>
      <thead><tr><th>#</th><th>File</th><th>Mode</th><th>Paper</th><th>Copies</th></tr></thead>
      <tbody>${rows || '<tr><td>1</td><td>Demo_Test_Page_A4.pdf</td><td>COLOR</td><td>A4 (Single)</td><td>1x</td></tr>'}</tbody>
    </table>
    <div class="ok">✓ Print job completed cleanly by PrintPay Agent v${APP_VERSION}! Real HP/Canon/Epson printing uses SumatraPDF silently.</div>
    <button class="btn" onclick="window.print()">Print This Proof Sheet</button>
  </div>
</body>
</html>`;

  fs.writeFileSync(outPath, html, 'utf8');
  lastDemoOutputPath = outPath;
  return outPath;
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'agent-config.json');
}

function loadConfig() {
  const defaults = {
    serverUrl: DEFAULT_SERVER_URL,
    token: '',
    shopName: '',
    deviceName: os.hostname() || 'Shop Windows PC',
    paused: false,
    autoPrintEnabled: true,
    launchOnStartup: false,
    printerMap: {
      bw: DEMO_PRINTER_NAME,
      color: DEMO_PRINTER_NAME,
      a3: DEMO_PRINTER_NAME,
      legal: DEMO_PRINTER_NAME,
    },
  };
  try {
    const p = getConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      const merged = {
        ...defaults,
        ...parsed,
        autoPrintEnabled: parsed.autoPrintEnabled !== false,
        paused: Boolean(parsed.paused),
        printerMap: { ...defaults.printerMap, ...(parsed.printerMap || {}) },
      };
      if (!merged.token && (!merged.serverUrl || merged.serverUrl === 'http://localhost:3000')) {
        merged.serverUrl = DEFAULT_SERVER_URL;
      }
      return merged;
    }
  } catch {
    // ignore corrupt config
  }
  return defaults;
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
  currentPrintState = { ...currentPrintState, ...patch, lastOutputPath: lastDemoOutputPath };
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
    { label: `PrintPay Agent v${APP_VERSION} (${config.paused ? 'PAUSED' : 'LIVE'})`, enabled: false },
    { type: 'separator' },
    { label: 'Open Control Window', click: () => mainWindow && mainWindow.show() },
    { label: 'Test Demo Print', click: () => runDemoPrintTest() },
    { label: 'Open Demo Prints Folder', click: () => shell.openPath(getDemoOutputDir()) },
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
  addLog(`Starting 3D Demo Print (${demoNo})…`, 'info');
  setPrintAnimation({ status: 'printing', orderNo: demoNo, label: 'Spooling Demo A4 Sheet…', progress: 22 });
  await new Promise((r) => setTimeout(r, 900));
  setPrintAnimation({ label: 'Laser pass & color calibration active…', progress: 60 });
  await new Promise((r) => setTimeout(r, 1200));

  const savedPath = writeDemoProofSheet({
    orderNo: demoNo,
    customerName: config?.shopName || 'Demo Test Print',
    printerName: DEMO_PRINTER_NAME,
    sourceLabel: 'MANUAL DEMO TEST',
    files: [{ originalName: 'PrintPay_Test_Sheet_A4.pdf', colorMode: 'color', paperSize: 'A4', duplex: false, copies: 1 }],
  });

  setPrintAnimation({ label: 'Saving proof sheet & opening preview…', progress: 92 });
  await new Promise((r) => setTimeout(r, 600));

  setPrintAnimation({
    status: 'printed',
    orderNo: demoNo,
    label: `Saved! ${path.basename(savedPath)} ready to view.`,
    progress: 100,
    printedCount: currentPrintState.printedCount + 1,
    lastOutputPath: savedPath,
  });
  addLog(`SAVED real demo output: ${savedPath}`, 'ok');

  // Open the real printed proof sheet so user immediately sees it really printed!
  openOutputSafely(savedPath);

  setTimeout(() => {
    if (currentPrintState.orderNo === demoNo) {
      setPrintAnimation({ status: 'idle', orderNo: '', label: 'Ready — click Test Demo Print or Start Printing on web', progress: 0 });
    }
  }, 6000);
}

function openOutputSafely(filePath) {
  shell.openPath(filePath).then((errStr) => {
    if (errStr) {
      shell.openExternal(`file:///${filePath.replace(/\\/g, '/')}`).catch(() => {});
    }
  });
}

async function pollAndProcessJobs(manualCheck = false) {
  if (!config?.token) {
    if (manualCheck) addLog('Not paired yet — enter URL + 6-digit code first.', 'warn');
    return;
  }
  if (config.paused) {
    if (manualCheck) addLog('Queue is PAUSED — click Resume first.', 'warn');
    return;
  }
  // Always pick up orders automatically when paired & not paused (manualCheck also clears skip cache)
  if (config.autoPrintEnabled === false && !manualCheck) return;

  try {
    const res = await fetch(`${config.serverUrl}/api/agent/jobs`, {
      headers: { Authorization: `Bearer ${config.token}` },
      cache: 'no-store',
    });
    if (!res.ok) {
      if (manualCheck) addLog(`Queue check failed: HTTP ${res.status}`, 'error');
      return;
    }
    const data = await res.json();
    const jobs = Array.isArray(data.jobs) ? data.jobs : [];
    if (manualCheck) {
      addLog(`Queue checked: ${jobs.length} job(s) waiting.`, jobs.length ? 'ok' : 'info');
      if (jobs.length > 0) completedOrderIds.clear();
    }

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

  await fetch(`${config.serverUrl}/api/orders/${job.id}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.token}`,
    },
    body: JSON.stringify({ status: 'printing' }),
  }).catch(() => {});

  const tmpDir = path.join(os.tmpdir(), 'printpay-vault-tmp');
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

  const filesToProcess = job.files?.length
    ? job.files
    : [{ id: 'demo', originalName: `${job.orderNo}.pdf`, colorMode: 'bw', copies: 1, paperSize: 'A4' }];
  let allOk = true;
  let usedDemoMode = false;

  for (let idx = 0; idx < filesToProcess.length; idx++) {
    const fileJob = filesToProcess[idx];
    const pct = Math.min(90, 28 + Math.round(((idx + 1) / filesToProcess.length) * 62));
    const targetPrinter = resolvePrinterName(fileJob, config.printerMap, detectedPrinters);
    const ext = path.extname(fileJob.originalName || '') || '.pdf';
    const tempFile = path.join(tmpDir, `${Date.now()}_${fileJob.id}${ext}`);

    try {
      setPrintAnimation({
        label: `${fileJob.originalName} → ${targetPrinter}`,
        progress: pct - 14,
      });

      if (isDemoPrinter(targetPrinter) || !fileJob.downloadUrl) {
        usedDemoMode = true;
        await printFileSilently({ filePath: tempFile, printerName: DEMO_PRINTER_NAME, fileJob });
        addLog(`[DEMO PRINT] ${fileJob.originalName} → ${DEMO_PRINTER_NAME}`, 'ok');
      } else {
        const dlRes = await fetch(`${config.serverUrl}${fileJob.downloadUrl}`, {
          headers: { Authorization: `Bearer ${config.token}` },
        });
        if (!dlRes.ok) {
          usedDemoMode = true;
          addLog(`Cloud file download returned ${dlRes.status} — saving Demo Proof Sheet instead.`, 'warn');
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
    if (usedDemoMode) {
      const savedPath = writeDemoProofSheet({
        orderNo: job.orderNo,
        customerName: job.customerName,
        printerName: DEMO_PRINTER_NAME,
        sourceLabel: 'WEB ORDER → DEMO PRINTER',
        files: filesToProcess,
      });
      addLog(`Saved order proof sheet: ${savedPath}`, 'ok');
      openOutputSafely(savedPath);
    }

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
    }, 6000);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 580,
    height: 800,
    resizable: true,
    title: 'PrintPay Agent v1.0.6',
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
  addLog(`PrintPay Agent v${APP_VERSION} started (${detectedPrinters.length} printers incl. Demo Virtual Printer).`);

  const iconDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWElEQVQ4y2NkYPj/n4EBCxg1gIGBgYGRkZFh8H8GBgYGRjQ2IwMDIwMDw/8MDAwMjIwMDIxIbEZGRgZGRkaG/////2dkZGRgZGBgYGD4jw8PdgNGDSAAAwAApXUP3V1aJ7cAAAAASUVORK5CYII=';
  const icon = nativeImage.createFromDataURL(iconDataUrl);
  tray = new Tray(icon);
  tray.setToolTip('PrintPay Agent');
  tray.on('double-click', () => mainWindow && mainWindow.show());
  updateTrayMenu();

  createWindow();

  heartbeatTimer = setInterval(sendHeartbeat, 10_000);
  const runAutoPollLoop = async () => {
    try {
      await pollAndProcessJobs(false);
    } finally {
      pollTimer = setTimeout(runAutoPollLoop, 1_500);
    }
  };
  sendHeartbeat();
  runAutoPollLoop();
});

app.on('before-quit', () => {
  app.isQuiting = true;
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  if (pollTimer) clearTimeout(pollTimer);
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
  addLog(`Paired with ${config.shopName}!`, 'ok');
  notifyState();
  pollAndProcessJobs(true);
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
  await pollAndProcessJobs(true);
  return { ok: true };
});

ipcMain.handle('agent:demoPrint', async () => {
  await runDemoPrintTest();
  return { ok: true };
});

ipcMain.handle('agent:openOutputFolder', async () => {
  await shell.openPath(getDemoOutputDir());
  return { ok: true };
});

ipcMain.handle('agent:openLastOutput', async () => {
  if (lastDemoOutputPath && fs.existsSync(lastDemoOutputPath)) {
    await shell.openPath(lastDemoOutputPath);
    return { ok: true };
  }
  await shell.openPath(getDemoOutputDir());
  return { ok: true };
});
