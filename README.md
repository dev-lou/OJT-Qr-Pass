<div align="center">

<img src="https://img.shields.io/badge/Next.js-16.1.6-black?style=for-the-badge&logo=next.js&logoColor=white" />
<img src="https://img.shields.io/badge/React-19.2.3-61DAFB?style=for-the-badge&logo=react&logoColor=black" />
<img src="https://img.shields.io/badge/Supabase-PostgreSQL-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" />
<img src="https://img.shields.io/badge/PWA-Offline--ready-5A0FC8?style=for-the-badge" />

<br/><br/>

# OJT Qr Pass — QR-Based Intern Attendance System

### A QR attendance tracker and printable ID generator for ISUFST Dingle Campus (CICT)

> Replaces paper Daily Time Records with QR scanning, instant DTR reports, and printable intern passes.

</div>

---

## Overview

**OJT Qr Pass** is a Next.js web app for the ISUFST Dingle Campus CICT department. It digitizes On-the-Job Training attendance for administrators and interns.

Two portals:

| Role | Route | Capabilities |
|------|-------|-------------|
| Administrator | `/admin` | Dashboard, QR scanner, intern management, attendance logbook, DTR reports, printable IDs, offline queue |
| Intern | `/intern` | Personal QR pass, OJT progress, attendance logbook, profile update |

---

## Key Features

### Admin Portal

- **Dashboard** — live morning and afternoon check-in/out counts, intern stats, status filters, and today's logbook filters
- **QR Scanner** — hybrid scanner using native `BarcodeDetector` when available, then `jsQR`, then `zxing-wasm`; auto torch and exposure; morning/afternoon sessions, manual time entry, overtime override; audio and vibration feedback
- **Offline Scanning** — failed or offline scans are saved to IndexedDB and synced later; cross-tab queue updates
- **Intern Management** — search, delete, and open intern profiles; view progress, hours, and paginated attendance history; edit attendance per day
- **Attendance Logbook** — system-wide log with Daily, Monthly, and All-Time filters
- **DTR Reports** — fixed A4 PDF preview, single PDF export, and bulk ZIP export for all interns
- **Printable IDs** — CR80 ID cards with embedded QR codes
- **Required Hours** — one admin setting applies to all interns; new interns inherit the current value
- **Undo Delete** — 6-second undo after deleting an intern, attendance session, or queued scan

### Intern Portal

- **Personal QR Pass** — UUID-encoded QR code with a full-screen view for scanning
- **OJT Progress** — rendered hours vs required hours with percentage completion
- **Attendance Logbook** — personal, filterable, paginated attendance history
- **Profile Update** — update full name, username, and password
- **Offline Cache** — profile, attendance, and logbook stay available offline

### PWA

- Installable app with service worker caching for intern pages, static files, and the QR scanner WASM file.

---

## Tech Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Framework | Next.js (App Router) | 16.1.6 |
| UI | React | 19.2.3 |
| Components | Base UI | 1.10.0 |
| Database | Supabase (PostgreSQL) | 2.99.1 |
| Animations | Framer Motion | 12.35.2 |
| QR Scanning | jsQR + zxing-wasm | 1.4.0 / 3.1.9 |
| QR Generation | react-qr-code | 2.0.18 |
| PDF Generation | jsPDF | 4.2.0 |
| Canvas Rendering | html2canvas | 1.4.1 |
| File Downloads | file-saver | 2.0.5 |
| ZIP Packaging | JSZip | 3.10.1 |
| Alert Dialogs | SweetAlert2 | 11.26.22 |
| Styling | Vanilla CSS (custom properties) | — |
| Linting | ESLint + eslint-config-next | 9.x |

---

## System Architecture

```
ojt-attendance/
├── src/
│   ├── app/
│   │   ├── admin/
│   │   │   ├── dashboard/      # Analytics and system logbook
│   │   │   ├── scanner/        # Hybrid QR scanner
│   │   │   ├── interns/        # Intern management
│   │   │   ├── interns/[id]/   # Intern profile and per-day editing
│   │   │   ├── reports/        # DTR PDF and CSV export
│   │   │   ├── ids/            # Printable QR ID cards
│   │   │   ├── required-hours/ # Shared required hours setting
│   │   │   ├── queue/          # Offline scan queue
│   │   │   ├── more/           # More admin tools
│   │   │   └── login/          # Admin login
│   │   ├── intern/
│   │   │   ├── dashboard/      # QR pass, progress, logbook
│   │   │   ├── login/          # Intern login
│   │   │   └── register/       # Intern registration
│   │   ├── api/
│   │   │   ├── scan/           # Scan processing endpoint
│   │   │   └── admin/login/    # Admin login endpoint
│   │   ├── globals.css         # Design system
│   │   └── layout.js           # Root layout
│   ├── components/             # AdminShell, Modal, Toast, UndoToast, icons, pickers
│   ├── lib/
│   │   ├── supabase-browser.js # Browser Supabase client
│   │   └── supabase-server.js  # Server Supabase client
│   └── utils/
│       ├── debounce.js         # QR debounce and UUID validation
│       ├── qrScan.js           # Hybrid QR decoder
│       ├── scanQueue.js        # IndexedDB offline queue
│       ├── internCache.js      # Intern offline cache
│       ├── swal-configs.js     # SweetAlert2 presets
│       └── time.js             # Manila timezone helpers
├── database/
│   └── supabase_schema.sql     # Full database schema
├── public/
│   ├── sw.js                   # Service worker
│   ├── zxing_reader.wasm       # ZXing WebAssembly reader
│   ├── icons/                  # PWA icons
│   └── ...
└── next.config.mjs
```

---

## Database Schema

Four tables in Supabase (PostgreSQL):

```sql
-- Administrator accounts
admins (
  id       bigint primary key,
  email    text unique,
  password text
)

-- Registered OJT interns
interns (
  id              bigint primary key,
  uuid            uuid unique,          -- encoded in the QR code
  full_name       text,
  username        text unique,
  password        text,
  required_hours  numeric default 600,
  created_at, updated_at
)

attendance (
  id          bigint primary key,
  intern_id   bigint references interns(id),
  time_in     timestamptz,
  time_out    timestamptz,              -- null while still checked in
  created_at
)

leave_requests (
  id            uuid primary key,
  intern_id     bigint references interns(id),
  date_of_leave date,
  reason        text,
  status        text check (pending | approved | rejected),
  admin_notes   text,
  created_at, updated_at
)
```

Run `database/supabase_schema.sql` in the Supabase SQL Editor. It is safe to re-run.

> Admin login also needs an `admins` table with `email` and `password`. The `leave_requests` table is included in the schema, but leave request screens are not currently implemented in the app.

---

## Getting Started

### Prerequisites

- Node.js 18 or newer
- npm 9 or newer
- A Supabase project

### 1. Clone and install

```bash
git clone https://github.com/your-username/ojt-qr-pass.git
cd ojt-qr-pass
npm install
```

### 2. Configure environment variables

Create `.env.local` in the project root:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here
```

### 3. Set up the database

Run `database/supabase_schema.sql` in the Supabase SQL Editor.

### 4. Run the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 5. Build for production

```bash
npm run build
npm start
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Supabase anonymous key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-side key used by `/api/scan` |

Do not commit `.env.local`.

---

## API Reference

### `POST /api/scan`

Processes one scan or a batch of scans.

Request body:

```json
{
  "uuid": "intern-uuid",
  "mode": "time-in | time-out",
  "sessionType": "morning | afternoon",
  "overtime": false,
  "explicitTime": "ISO string | null",
  "entries": []
}
```

Response:

```json
{
  "results": [
    {
      "status": "ok | duplicate | already_scanned_today | invalid_time | not_checked_in | missing | error",
      "name": "Intern Full Name",
      "session": "morning | afternoon"
    }
  ]
}
```

---

## Deployment

The app is optimized for Vercel.

```bash
npm i -g vercel
vercel --prod
```

Add the three environment variables in the Vercel project settings. For self-hosting, use `npm run build` and `npm start` on Node.js 18 or newer.

---

## Contributing

1. Fork the repository
2. Create a branch: `git checkout -b feature/your-feature`
3. Commit: `git commit -m 'feat: add your feature'`
4. Push: `git push origin feature/your-feature`
5. Open a pull request

---

## License

No license file is included in this repository.

---

## Author

**Lou Vincent Baroro**  
BS Information Technology · ISUFST Dingle Campus

Built with Next.js, React, and Supabase for the College of Information and Communications Technology (CICT).