# PulseDispatch AI (AAIPS1) — Automated Medical Emergency Response & Ambulance Dispatch

A fully autonomous AI dispatcher: assesses emergency severity (Gemini 2.5 Flash),
matches hospitals with open beds, selects the closest available ambulance,
calculates routes/ETAs (OSRM), and dispatches — no human dispatcher.

**Hackathon demo — not a certified medical device.**

## Stack

Next.js 14 (App Router, TypeScript, Tailwind) · Prisma + Neon PostgreSQL ·
FastAPI + LangGraph · Gemini 2.5 Flash · Nominatim · OSRM · Leaflet + OpenStreetMap

## Prerequisites

- Node.js 18+ (https://nodejs.org)
- Python 3.10+ (https://python.org — check "Add to PATH" during install)

## Quick start (Windows)

1. Double-click **`setup.bat`** (one time — installs deps, creates the Python
   venv for LangGraph, pushes the schema to Neon and seeds demo data).
2. Double-click **`start-all.bat`** — opens http://localhost:3000

## Manual start

```bash
# Terminal 1 — AI service
cd ai-service
python -m venv venv
venv\Scripts\pip install -r requirements.txt
venv\Scripts\uvicorn app:app --port 8000

# Terminal 2 — Frontend
cd frontend
npm install
npx prisma db push && npm run db:seed
npm run dev
```

## Environment

- `frontend/.env` — `DATABASE_URL` (Neon), `AI_SERVICE_URL`
- `ai-service/.env` — `GEMINI_API_KEY`, `GEMINI_MODEL`, OSRM/Nominatim URLs,
  `TRAFFIC_MULTIPLIER` (simulated traffic factor), optional `TOMTOM_API_KEY` —
  set it (free at developer.tomtom.com) to get REAL live-traffic ETAs; the
  routing adapter automatically switches TomTom → OSRM → straight-line

If the Gemini key is missing/invalid the service automatically falls back to
rule-based triage, and if OSRM is unreachable it falls back to straight-line
ETA estimates — the demo never hard-fails.

## 🎤 Voice SOS (any language)

A dying patient can't fill a form. Open **http://localhost:3000/voice**, tap the
mic, and speak in ANY language (Hindi, Telugu, English…). Gemini transcribes the
audio, translates it, extracts patient details, your device GPS provides the
location, and the same autonomous dispatch flow runs — zero typing.

- Voice SOS is the home page (http://localhost:3000): tap the mic, and the map
  below already shows your live GPS location and all nearby hospitals with beds.
- Requires a valid `GEMINI_API_KEY` for speech understanding.
- If Gemini is unavailable, the browser transcript (Chrome) is used as backup;
  worst case the call is dispatched as an unknown emergency at your GPS location.
- Endpoint: `POST /voice-intake` (FastAPI), `POST /api/voice-emergency` (Next.js).

## Screens (PulseDispatch "Critical Ops" design system)

| Route | Screen |
|---|---|
| `/` | Landing — hero, Voice SOS mic, live GPS + nearby-hospitals map, workflow |
| `/dispatch` | Emergency Request Intake (typed form, GPS button) |
| `/live/[id]` | Live Operations — full-screen dark map, active incident panel, fleet status, hospital capacity |
| `/dashboard` | Ops dashboard — stat cards, emergency request table, capacity bars, fleet, live map |

Dark glassmorphic ops-center UI · Inter + Material Symbols · CARTO dark map tiles.

## Demo flow

1. Open http://localhost:3000 → **Report Emergency**
2. Try: *"severe chest pain and difficulty breathing"*, age 67, address
   "Banjara Hills, Hyderabad" (seed data is around Hyderabad — edit
   `frontend/prisma/seed.ts` to change city)
3. Watch the AI assess → match hospital → pick ambulance → route → dispatch
4. Result page shows severity, hospital, ambulance, ETAs and both routes on the map
5. **Dashboard** shows live emergencies, hospital beds and fleet status (5s polling)

## Endpoints

| Service | Endpoint |
|---|---|
| Next.js | `POST /api/emergency`, `GET /api/emergencies`, `GET /api/emergencies/[id]`, `GET /api/hospitals`, `GET /api/ambulances`, `GET /api/health` |
| FastAPI | `GET /health`, `POST /assess`, `POST /dispatch` (docs at http://localhost:8000/docs) |

## Architecture

See `docs-handoff/` for the full specification (architecture, DB design,
LangGraph workflow, acceptance criteria).
