const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const DEMO_PRINTER_NAME = 'Demo Virtual Printer (Test Mode)';

/**
 * Lists installed Windows printers via PowerShell Get-Printer,
 * ALWAYS including "Demo Virtual Printer (Test Mode)" for testing without hardware.
 */
function listWindowsPrinters() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      return resolve([DEMO_PRINTER_NAME, 'Microsoft Print to PDF']);
    }

    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        'Get-Printer | Select-Object -ExpandProperty Name',
      ],
      { timeout: 8000 },
      (err, stdout) => {
        const physical = err || !stdout
          ? []
          : stdout
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean);
        // Put Demo Virtual Printer right at the top for easy testing
        resolve([DEMO_PRINTER_NAME, ...physical.filter((p) => p !== DEMO_PRINTER_NAME)]);
      }
    );
  });
}

function isDemoPrinter(printerName) {
  return !printerName || printerName === DEMO_PRINTER_NAME;
}

/**
 * Resolves which printer should handle a file job.
 */
function resolvePrinterName(fileJob, printerMap, fallbackList) {
  if (fileJob.paperSize === 'A3' && printerMap?.a3) return printerMap.a3;
  if (fileJob.paperSize === 'Legal' && printerMap?.legal) return printerMap.legal;
  if (fileJob.colorMode === 'color' && printerMap?.color) return printerMap.color;
  if (printerMap?.bw) return printerMap.bw;
  return fallbackList[0] || DEMO_PRINTER_NAME;
}

function buildSumatraSettings(fileJob) {
  const parts = [];
  if (fileJob.copies && fileJob.copies > 1) parts.push(`${fileJob.copies}x`);
  if (fileJob.duplex) parts.push('duplex');
  else parts.push('simplex');
  if (fileJob.colorMode === 'bw') parts.push('monochrome');
  else parts.push('color');
  if (fileJob.orientation === 'landscape') parts.push('landscape');
  else parts.push('portrait');
  if (fileJob.pageRange && fileJob.pageRange.toLowerCase() !== 'all') {
    parts.push(fileJob.pageRange.replace(/\s+/g, ''));
  }
  if (fileJob.paperSize) {
    parts.push(`paper=${fileJob.paperSize}`);
  }
  parts.push('fit');
  return parts.join(',');
}

function findSumatraBinary() {
  const candidates = [
    path.join(__dirname, 'bin', 'SumatraPDF.exe'),
    path.join(process.resourcesPath || '', 'bin', 'SumatraPDF.exe'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

async function printFileSilently({ filePath, printerName, fileJob }) {
  // Always simulate cleanly on Demo Virtual Printer or non-Windows OS
  if (isDemoPrinter(printerName) || process.platform !== 'win32') {
    await new Promise((r) => setTimeout(r, 2600));
    return {
      simulated: true,
      engine: 'Demo Virtual Printer',
      printer: DEMO_PRINTER_NAME,
    };
  }

  const settings = buildSumatraSettings(fileJob);
  const sumatraPath = findSumatraBinary();

  if (sumatraPath && filePath.toLowerCase().endsWith('.pdf')) {
    await new Promise((resolve, reject) => {
      const args = [
        '-silent',
        '-print-to',
        printerName,
        '-print-settings',
        settings,
        filePath,
      ];
      execFile(sumatraPath, args, { timeout: 60_000 }, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
    return { simulated: false, engine: 'SumatraPDF', printer: printerName, settings };
  }

  const pdfToPrinter = require('pdf-to-printer');
  const opts = {
    printer: printerName || undefined,
    copies: fileJob.copies || 1,
    side: fileJob.duplex ? 'duplex' : 'simplex',
    monochrome: fileJob.colorMode === 'bw',
    orientation: fileJob.orientation || 'portrait',
    paperSize: fileJob.paperSize || 'A4',
    pages:
      fileJob.pageRange && fileJob.pageRange.toLowerCase() !== 'all'
        ? fileJob.pageRange
        : undefined,
  };
  await pdfToPrinter.print(filePath, opts);
  return { simulated: false, engine: 'pdf-to-printer', printer: printerName, settings };
}

function secureDeleteTempFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return;
    const stat = fs.statSync(filePath);
    if (stat.size > 0) {
      fs.writeFileSync(filePath, Buffer.alloc(Math.min(stat.size, 8192)));
    }
    fs.unlinkSync(filePath);
  } catch {
    // Best-effort cleanup
  }
}

module.exports = {
  DEMO_PRINTER_NAME,
  isDemoPrinter,
  listWindowsPrinters,
  resolvePrinterName,
  buildSumatraSettings,
  printFileSilently,
  secureDeleteTempFile,
};
