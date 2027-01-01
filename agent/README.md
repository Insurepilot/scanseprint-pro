# ScanSePrint Pro — Windows Print Agent (Electron + SumatraPDF)

A lightweight system-tray Windows app that links your shop PC and USB/Wi-Fi printers to the ScanSePrint Pro cloud dashboard.

## Features
- **6-Digit Secure Pairing** (no manual passwords on counter PC)
- **Multi-Printer Routing** (B&W → Laser, Color → Ink-Tank, A3 → Wide Format)
- **Silent Printing via SumatraPDF CLI** (duplex, copies, color/mono, orientation, page range)
- **Zero-Trace Privacy Cleanup** (overwrites and deletes temp file immediately after printing)
- **System Tray + Launch at Windows Startup**
- **Pause / Resume Queue** toggle

## 1. Run Locally
```bash
cd agent
npm install
npm start
```

## 2. Optional: Bundle Latest SumatraPDF.exe (Recommended)
Download the portable 64-bit `SumatraPDF.exe` (free, open-source) and drop it into:
```text
agent/bin/SumatraPDF.exe
```
If not present, the agent automatically falls back to `pdf-to-printer` on Windows.

## 3. Build Free `.exe` Installer
```bash
npm run build:win
```
Installer appears inside `agent/dist/`.

## 4. Publish FREE on Microsoft Store (Avoids Windows SmartScreen Warning!)
1. Sign up for a **Microsoft Store Individual Developer Account (₹0 / Free)** at `https://storedeveloper.microsoft.com` (government ID + selfie verification).
2. Upload your packaged app and publish it directly to the Microsoft Store—just like Scan Se Print Agent!
3. Or distribute your `.exe` installer for free via **GitHub Releases**.
