const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

/**
 * Lists installed Windows printers via PowerShell Get-Printer.
 * Returns empty array safely on non-Windows dev machines.
 */
function listWindowsPrinters() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      return resolve(['Microsoft Print to PDF', 'Demo B&W Laser (Sim)', 'Demo Color InkTank (Sim)']);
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
        if (err || !stdout) return resolve([]);
        const names = stdout
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        resolve(names);
      }
    );
  });
}

/**
 * Resolves which physical printer should handle a file job.
 */
function resolvePrinterName(fileJob, printerMap, fallbackList) {
  if (fileJob.paperSize === 'A3' && printerMap?.a3) return printerMap.a3;
  if (fileJob.paperSize === 'Legal' && printerMap?.legal) return printerMap.legal;
  if (fileJob.colorMode === 'color' && printerMap?.color) return printerMap.color;
  if (printerMap?.bw) return printerMap.bw;
  return fallbackList[0] || '';
}

/**
 * Builds SumatraPDF print-settings string from order file options.
 */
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

/**
 * Finds local bundled SumatraPDF.exe if supplied inside ./bin or resources/bin.
 */
function findSumatraBinary() {
  const candidates = [
    path.join(__dirname, 'bin', 'SumatraPDF.exe'),
    path.join(process.resourcesPath || '', 'bin', 'SumatraPDF.exe'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

/**
 * Prints a local PDF/image silently without any popup dialog.
 * Priority:
 *  1) Bundled SumatraPDF.exe CLI (fastest, most control over duplex/color/range)
 *  2) pdf-to-printer npm fallback (bundles its own SumatraPDF on Windows!)
 *  3) Simulation mode on non-Windows OS
 */
async function printFileSilently({ filePath, printerName, fileJob }) {
  if (process.platform !== 'win32') {
    // Development simulation on macOS/Linux
    await new Promise((r) => setTimeout(r, 600));
    return { simulated: true, printer: printerName || 'Simulated Printer' };
  }

  const settings = buildSumatraSettings(fileJob);
  const sumatraPath = findSumatraBinary();

  if (sumatraPath && filePath.toLowerCase().endsWith('.pdf')) {
    await new Promise((resolve, reject) => {
      const args = [
        '-silent',
        '-print-to',
        printerName || '',
        '-print-settings',
        settings,
        filePath,
      ];
      if (!printerName) {
        args.splice(1, 2, '-print-to-default');
      }
      execFile(sumatraPath, args, { timeout: 60_000 }, (err) => {
        if (err) return reject(err);
        resolve();
      });
    });
    return { simulated: false, engine: 'SumatraPDF', printer: printerName, settings };
  }

  // Fallback to pdf-to-printer package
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

/**
 * Overwrites temp file header with zeros before unlinking for privacy.
 */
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
  listWindowsPrinters,
  resolvePrinterName,
  buildSumatraSettings,
  printFileSilently,
  secureDeleteTempFile,
};
