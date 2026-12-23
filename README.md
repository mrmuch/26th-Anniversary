# Subisu 26th Anniversary Celebration — Live Virtual Portal

A responsive, full-stack web application built in Subisu Limited's brand palette (`#002752` Dark Blue, `#0C4DA2` Primary Blue, `#9FCDFF` Light Blue) accented with 26th Jubilee champagne gold (`#D4AF37` / `#F3C969`).

Designed for **100 invited in-person guests** and **2,000+ virtual employees** joining live online **with no login required**.

## Quick Start (Windows)

Double-click [`start.bat`](start.bat) — or run:

```powershell
# (Only needed once or to re-import data.xlsx)
python seed_from_excel.py

# Start the zero-dependency Node.js server
node server.js
```

Then open:
- **Public Virtual Audience Portal (No Login):** `http://localhost:3026`
- **Admin Control Studio:** `http://localhost:3026/admin`
- **LED Stage Spotlight Screen:** `http://localhost:3026/stage`

### Default Admin Credentials
- **Username:** `admin`
- **Password:** `Subisu@26` *(change immediately inside **Admin → Settings & Data**, or set `SUBISU_ADMIN_PASSWORD` before seeding)*

## Pre-Seeded Directly from `data.xlsx`
- **43 Program Itinerary Items** (`8:30 AM – 2:00 PM NPT`) with one-click **Set LIVE** cue
- **4 Service Award Milestone Groups** (`10`, `15`, `20`, `25 Years` — Cotton Jacket & Silver Medals 4 / 6 / 8 tola)
- **71 Long Service Awardees** with EmpCode, Anniversary Date, Department, and Award Handover By
- **17 Award Categories** totaling **NPR 340,000** prize pool (Draft → Publish workflow for Nominees & Winners)
- **4 Executive Message Cards** (Sudhir Parajuli, Binaya Mohan Saud, Anil Kumar Bohara, Subash Adhikari)

## Key Features
1. **No-Login Public Experience (Mobile / Tablet / Laptop):** Adaptive navbar, fluid typography, live 16:9 video feed (YouTube Live, Vimeo, Facebook Live, MP4, or standby slate), backup feed switcher, live viewer counter, and real-time Server-Sent Events (SSE) updates.
2. **Draft → Publish Awards Workflow:** Admin privately uploads nominee & winner photos, departments, citations, and selects a celebratory frame style (*Royal Blue & Gold*, *Silver Jubilee Crest*, or *Grand Trophy Spotlight*). Nothing appears publicly until Admin clicks **Publish**.
3. **Downloadable Congratulatory Picture Frames (PNG):** Every unveiled winner and service awardee can be viewed in an ornate frame and downloaded as a crisp `1080×1350` shareable PNG poster (generated client-side via HTML5 Canvas).
4. **Active / Inactive Visibility Controls Everywhere:** Every section (15 global switches) and every individual card/nominee/winner/awardee/schedule item/wish has an instant **Active (Visible) / Inactive (Hidden)** toggle enforced on the backend.
5. **LED Stage Spotlight Mode (`/stage`):** Fullscreen projector view controlled live from Admin (winners with confetti, service awardees, executives, or custom messages).
6. **Additional Suggestions Built In:**
   - Live celebratory reaction bursts (`👏 ❤️ 🏆 ✨ 🎉`) synced across viewers
   - **Moment of Silence / Tribute Mode** (for item #7: Bhotekoshi flood victims) that softens animations & displays a respectful banner
   - **Top 100 In-Person vs 2,000 Virtual Access Card**
   - **Moderated Wishes Wall** (pending approval before display)
   - **Virtual Participant Feedback** with overall + sub-ratings (Stream, Program, Awards) and **CSV Report Export**
   - **JSON Backup / Restore & One-Click Excel Re-Seed**

## Files
- `server.js` — Zero-dependency Node.js HTTP server, SSE broadcaster, salted `scrypt` auth, image upload handler, and REST API
- `seed_from_excel.py` — Imports `data.xlsx` into `data/store.json`
- `public/index.html` — Virtual Audience Portal
- `public/admin.html` — Admin Control Studio
- `public/stage.html` — LED Stage Spotlight View
- `uploads/` — Uploaded photos/videos (created automatically)
- `data/store.json` — Live persistent data store
- `data/seed-template.json` — Clean credential-free seed template used on first cloud boot

## Deploy Online (Full Admin, Uploads & Live SSE Supported)

Because this app saves uploaded photos/videos and live data on disk with real-time SSE, deploy it to a persistent Node.js host (**Render**, **Railway**, or **Docker/VPS**) rather than serverless Vercel:

### Option A: Render.com (1-Click Blueprint via `render.yaml`)
1. Go to [render.com](https://render.com) → **New** → **Blueprint** → select `mrmuch/26th-Anniversary`.
2. Set `SUBISU_ADMIN_PASSWORD` to your chosen strong Admin password.
3. Click **Apply** — Render automatically mounts the persistent 5 GB disk at `/var/data` (`STORAGE_DIR=/var/data`) for both `store.json` and `uploads/`, auto-seeds from `seed-template.json` on first boot, and starts `node server.js`.

### Option B: Railway.app (`railway.json`)
1. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub Repo** → select `mrmuch/26th-Anniversary`.
2. Add a **Volume** mounted at `/var/data`.
3. Set environment variables: `STORAGE_DIR=/var/data`, `SUBISU_ADMIN_PASSWORD=<your-password>`.
4. Railway auto-runs `node server.js` with health checks on `/api/public/state`.

### Option C: Docker / VPS
```bash
docker build -t subisu-26th-anniversary .
docker run -d -p 3026:3026 -v subisu_data:/var/data -e SUBISU_ADMIN_PASSWORD="YourStrongPassword" subisu-26th-anniversary
```

