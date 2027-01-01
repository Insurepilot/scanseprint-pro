# ScanSePrint Pro — ₹0/Month Smart QR Cloud Print & Cyber Café Suite

An advanced, zero-commission QR cloud printing system for print shops, cyber cafés, Xerox/photocopy shops, and CSC centers—designed to run **100% free of cost**.

## Extra Advanced Features Included
- **Zero-App Customer QR Upload** (`/s/demo-cyber-cafe`) — Multi-file upload (PDF/JPG/PNG/WEBP), phone camera capture, instant client-side PDF page counting.
- **Advanced Print Options** — B&W/Color, Single/Duplex, Copies, Paper Size (`A4`/`A3`/`Legal`), Page Range (`1-3,5`), N-up (`1`/`2`/`4` pages/sheet), Orientation, and **Automatic Bulk Discounts**.
- **0% Commission Direct UPI + Cash** — Auto-filled `upi://` deep link, dynamic UPI QR code, and optional UTR submission.
- **4-Digit Pickup PIN Security** — Prevents wrong-file handover at busy counters.
- **Real-Time Sync & Sound Chime** — Live SSE updates across Customer Tracker, Shopkeeper Dashboard, and Windows Print Agent.
- **Real AES-256-GCM Encryption Vault** — Every uploaded document is encrypted before hitting disk with a random IV + auth tag. No public links ever exist.
- **Auto-Delete Privacy Engine** — Instant wipe on collection (with zero-overwrite!), 2h after printed/cancelled, 24h hard TTL + audit log.
- **Analytics & Low-Stock Alerts** — Revenue chart, UPI vs Cash split, B&W vs Color sheets, and automatic A4/A3/Legal/Toner/Ink inventory tracking.
- **Counter QR Poster Studio** — Ready-to-print A4 standee poster + PNG download.
- **7 Free Browser-Side Cyber Café Tools** (`/tools`):
  1. ID Card Both-Sides A4 Arranger (Aadhaar/PAN front + back with dashed cut borders!)
  2. Passport Photo & Signature Exact-KB Resizer (SSC, UPSC, PAN presets!)
  3. PDF Compressor (Balanced & Strong)
  4. PDF Merger
  5. PDF Splitter
  6. Images → A4 PDF Converter
  7. UPI QR & Shop Rate List Poster Maker
- **Bilingual UI (English + हिंदी)** toggle.
- **Windows Auto-Print Agent** (`/agent`) — Electron + SumatraPDF CLI tray app with 6-digit pairing, multi-printer routing, silent printing, pause/resume, and secure temp-file wiping.

---

## Quick Start (Zero-Config Local Mode — No Accounts Needed!)

> Requires **Node.js 18+ (LTS)** installed from https://nodejs.org

### 1. Start the Web App + Dashboard + APIs
```powershell
cd scanseprint-pro/web
npm install
npm run dev
```
Open:
- Landing Page: `http://localhost:3000`
- Customer QR Demo: `http://localhost:3000/s/demo-cyber-cafe`
- Shopkeeper Dashboard: `http://localhost:3000/dashboard`
- Free Cyber Café Tools: `http://localhost:3000/tools`

Everything works out-of-the-box with local JSON DB (`web/data/db.json`) and real AES-256-GCM encrypted vault (`web/data/vault/`).

### 2. Start the Windows Print Agent (Optional)
```powershell
cd scanseprint-pro/agent
npm install
npm start
```
Then go to **Shop Dashboard → Print Agent → Generate 6-Digit Pairing Code**, enter it inside the agent window, map your B&W / Color / A3 printers, and enjoy silent auto-printing!

---

## Upgrade to ₹0/Month Cloud Production

| Component | Free Service | Cost |
| :--- | :--- | :--- |
| Web Hosting | **Cloudflare Pages** (commercial-friendly) | ₹0 |
| Database / Auth / Realtime | **Supabase Free Tier** (`web/supabase/schema.sql`) | ₹0 |
| Encrypted File Storage | **Supabase Storage** (1 GB) or **Cloudflare R2** (10 GB, 0 egress) | ₹0 |
| Auto-Delete Cron & Keep-Alive | **GitHub Actions** (`.github/workflows/cleanup-cron.yml`) | ₹0 |
| Windows Store Publishing | **Microsoft Store Individual Account** (ID + selfie verify) | ₹0 |
| Payments | **Direct UPI** (0% commission) | ₹0 |

### Cloud Setup Steps
1. Create a free **Supabase** project and run `web/supabase/schema.sql` in the SQL Editor.
2. Copy `web/.env.example` → `web/.env.local` and fill in your Supabase keys + a 64-hex `MASTER_ENCRYPTION_KEY`.
3. Deploy `web/` to Cloudflare Pages or Vercel.
4. Set `APP_URL` and `CLEANUP_CRON_SECRET` in your GitHub Repository Secrets so the 15-minute cron cleans expired files automatically and keeps Supabase awake.
5. Build the Windows installer (`cd agent && npm run build:win`) and publish FREE on Microsoft Store (`https://storedeveloper.microsoft.com`) or GitHub Releases.

---

## Folder Structure
```text
scanseprint-pro/
├── web/                  # Next.js 14 App Router + Tailwind + APIs + AES-256-GCM vault
│   ├── src/app/          # /, /s/[slug], /dashboard, /tools, /api/*
│   ├── src/lib/          # crypto, pricing, store, events, pdf-utils, types
│   ├── src/components/   # Navbar, LangContext, StatusBadge, SoundAlert
│   └── supabase/         # Production schema.sql (RLS + Realtime + Storage)
├── agent/                # Electron + SumatraPDF silent Windows print agent
├── .github/workflows/    # Free 15-min auto-delete & keep-alive cron
└── README.md
```
