# JeevanSetu 112 — जीवनसेतु · The Bridge of Life

**Autonomous AI Emergency Response & Ambulance Dispatch**

**AAIPS1 hackathon build.** An independent AI agent that acts as a fully automated 112/108-style
dispatcher: it hears the emergency in any language, assesses severity, finds the medically
correct hospital (not just the nearest one), sends the right ambulance with the right
equipment, and keeps both the patient and the hospital informed live — with zero human dispatcher.

> Hackathon demonstration. AI-assisted triage — **not a certified medical device**.
> Bed availability, ambulance fleets and driver identities are simulated; hospitals,
> locations, specialties and phone numbers come from live map data where published.

---

## 1. Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 (App Router) · React 18 · TypeScript · Tailwind CSS |
| Design | JeevanSetu brand (जीवनसेतु — bridge of life) · "Critical Ops" dark glass system · Inter + Space Grotesk · custom SVG-style map pins |
| Maps | Leaflet + react-leaflet · CARTO dark tiles · custom SVG-style markers |
| Backend API | Next.js Route Handlers (REST) · Zod validation |
| AI Service | Python · FastAPI · **LangGraph** (agent orchestration) · Uvicorn |
| LLM | **Gemini 2.5 Flash** (structured JSON: triage, voice intake, self/other detection) |
| Database | **Neon PostgreSQL** (serverless) · Prisma ORM |
| Voice | Web Speech API (live transcript) + Gemini audio understanding (any language) |
| External APIs | TomTom (POI search + live-traffic routing) · OpenStreetMap Overpass · Nominatim · OSRM |

## 2. External APIs & What They Do

- **TomTom Search** — real hospitals (name, address, phone, category) around any coordinates.
- **TomTom Routing** (`traffic=true`) — live-traffic ETAs for both route legs.
- **OSM Overpass** — fallback hospital source + `healthcare:speciality` / `emergency` / `phone` tags.
- **Nominatim** — address → coordinates when no GPS.
- **OSRM** — routing fallback when TomTom is unavailable; haversine straight-line as last resort.
- **Gemini API** — all language understanding (rule-based fallbacks everywhere; the system never hard-fails).

## 3. The Multi-Agent Workflow (LangGraph)

```
Voice/Form ──▶ /voice-intake ──▶ POST /dispatch (FastAPI)
                                        │
              ┌─────────────────────────▼──────────────────────────┐
              │  LangGraph multi-agent graph (fan-out / fan-in)    │
              │                                                    │
              │        assessment (Gemini triage agent)            │
              │              │  FAN-OUT: parallel                  │
              │     ┌────────┴────────┐                            │
              │  hospital agent   ambulance agent  ← run AT THE    │
              │  (capability)     (equipment)        SAME TIME     │
              │     └────────┬────────┘                            │
              │            gate (fan-in on shared blackboard)      │
              │              ▼                                     │
              │        routing agent (both legs concurrently)      │
              │              ▼                                     │
              │        dispatcher + VERIFIER (plan audit)          │
              │  (any failure → graceful fallback, never dead-end) │
              └────────────────────────────────────────────────────┘
                                        │
      Next.js pipeline persists to Neon: Emergency → Dispatch → Hospital → Ambulance
      (guaranteed local auto-assign if the AI service is unreachable)
```

### What each agent does
1. **Voice Intake Agent** — any-language audio/transcript → structured fields (name, age *or unknown*,
   symptoms in English, address, `patients_count`, `for_self`). `for_self` decides — from the caller's own
   grammar — whether saved medical records may be shared with the hospital (privacy by language).
2. **Assessment Agent** — severity (LOW→CRITICAL), category (cardiac/stroke/trauma-ortho/respiratory/burn),
   required resources; multilingual rule-based fallback (e.g. "haddi toot gayi" → orthopaedic trauma).
3. **Hospital Matching Agent** — see algorithm below.
4. **Ambulance Matching Agent** — maps medical need → required instruments (cardiac→defibrillator/ECG,
   respiratory→ventilator, fracture→trauma kit, burns→burn kit) and picks the closest **fully equipped**
   unit (tiers: full → partial → any). Hospital-stationed units compete with the city fleet on ETA.
   `patients_count > 1` → up to 4 units dispatched as a convoy.
5. **Dispatcher Agent** — assembles the final decision: hospital, unit(s), both routes, reasons.

## 4. Hospital Selection Algorithm (capability > proximity)

Hospitals are discovered live around the incident with **adaptive radius**: 12 km → 25 km → 50 km,
widening until the area contains an open full-capability hospital. Each facility is classified:

- **ADVANCED** (multi-speciality/institute/trauma centre) — guaranteed cardiac + trauma + stroke floor
- **GENERAL** — trauma baseline, other specialties probabilistic
- **BASIC** (clinic/nursing home/diagnostic lab) — never receives HIGH/CRITICAL patients

Each hospital also carries **primary specialties** — what it is actually *known for*, derived
from its real name and live map data ("Heart Institute" → cardiac, "Bone & Joint Centre" → trauma).

Selection tiers (first match wins; specialist-known centre > generic big hospital > distance):
1. **Specialist centre** for the required care with beds (cardiac → heart institute, fracture → ortho centre)
2. Open hospital that offers the required specialty
3. Any open full hospital (stabilisation) — specialty unavailable nearby
4. **Capacity override** — every hospital full ⇒ nearest capable ER is alerted anyway (diversion rules)
5. Basic clinic — only for LOW severity with no specialty need

Result: different problems genuinely route to different hospitals from the same location.

**Hospital redirect engine (never fails):** when a hospital redirects a case it names a reason;
the optimiser re-selects with the case's required specialty, excluding the redirecting hospital
*and every previous redirector* (audit-tracked), escalating the search radius **15 → 30 → 60 km**,
ending in capacity override — a redirected patient always gets a next hospital. Redirect chains
(A→B→C) work and can never loop back.

Every choice ships with a human-readable `match_reason` shown on the hospital dashboard
("Offers cardiac care with beds available" / "⚠ CAPACITY OVERRIDE…").

## 5. Route & ETA Algorithm

1. **TomTom Routing** with live traffic (key present) → real congestion-aware ETA, full geometry.
2. **OSRM** fallback → road route + duration × configurable `TRAFFIC_MULTIPLIER`.
3. **Haversine** last resort → distance × 1.4 road factor ÷ 40 km/h urban speed.

Two legs are computed: ambulance→patient and patient→hospital. The live view replays the
journey along the real geometry (demo time compression 6×) with phase transitions:
`EN ROUTE → PICKUP → TO HOSPITAL → ARRIVED`, each persisted to Neon and notified.

## 6. Website Workflow

**Patient (SOS):** open site → GPS locked instantly + nearby hospitals mapped (tap-to-move pin
for incidents elsewhere) → **route race**: real road routes to the 5 nearest hospitals draw as red
candidates, the fastest *suitable* one snaps green with an ETA tag ("12 MIN — SELECTED") → tap mic, speak any language (live transcript, auto engine swap
EN↔HI) → 2 s of silence ⇒ auto-dispatch → live screen: moving ambulance, 4-step timeline,
counting ETA, driver name + phone, hospital name + phone, **first-aid steps for the specific
problem**, records-shared confirmation → milestone notifications through to hospital arrival.

**Hospital (Command Centre):** sign in with the unique access ID issued per hospital (server-side
enforced — no hospital can read another's cases) → metrics (incoming, critical, next ETA, beds,
freshness) → incoming queue with live ETAs → case panel: patient snapshot, AI-structured handoff
(+ shared medical records), inbound unit + crew, required-resource ✓/— badges, why-this-hospital →
**Accept** (emergency-specific readiness checklist → Mark Team Ready) or **Redirect** with reason
(dispatch optimiser instantly re-routes to the next suitable hospital) → incident timeline.

**Ops Dashboard:** city-wide view — active emergencies, severity, fleet status, hospital capacity
with 🚑 AMBULANCE INBOUND alerts on the receiving hospital.

## 7. Feature List

- Voice SOS in any language · live transcript · auto language switch · auto-dispatch on 2 s silence
- Editable-transcript fallback when speech is unclear — the flow never dead-ends
- Optional medical profile (blood group, conditions, meds, allergies) — attached **only** when the
  caller is the patient (detected from their own words in any language); private otherwise
- Live hospitals anywhere on Earth (TomTom/OSM) with real specialties + phone numbers, availability simulated
- **Route-racing visualisation** — candidate routes drawn live (red), best suitable route selected (green) with ETA tag
- **Primary-specialty routing** — heart institutes get cardiac cases, ortho centres get fractures; treatment chips on every hospital card marked *live data* vs *estimated*
- **Never-fail redirect engine** — reasoned redirects, specialty-aware re-selection, 15/30/60 km escalation, redirect-history exclusion
- Capability-first hospital matching, capacity override, adaptive 12/25/50 km search
- Equipment-matched ambulance classes (ALS-Cardiac / ALS / Trauma / BLS + hospital ALS-H units)
- Mass-casualty detection ("char log ghayal" → 4) with multi-unit convoy dispatch
- Driver identity: carrier, name, tap-to-call phone
- Live tracking: moving unit on real route geometry, countdown ETA, status timeline
- Notification centre: bell + toasts + native browser notifications at every milestone
- Per-emergency first-aid instructions while waiting
- Hospital Command Centre with ID-based access control, accept/conditional redirect, readiness workflow
- Guaranteed local auto-assign if the AI service is down — a dispatch always completes
- Age never invented — unknown stays unknown across all views

## 8. Setup & Run

Prereqs: Node 18+, Python 3.10+, a Neon Postgres URL, Gemini API key, TomTom key (optional but recommended).

```
frontend/.env        DATABASE_URL, AI_SERVICE_URL=http://localhost:8000, TOMTOM_API_KEY
ai-service/.env      GEMINI_API_KEY, GEMINI_MODEL=gemini-2.5-flash, TOMTOM_API_KEY,
                     OSRM_BASE_URL, NOMINATIM_BASE_URL, TRAFFIC_MULTIPLIER
```

**One-click (Windows):** `start-all.bat` — installs deps, generates Prisma client, pushes schema
to Neon, creates the Python venv, starts both servers with live reload, opens the site.

Manual: `cd frontend && npm i && npx prisma db push && npm run dev` ·
`cd ai-service && python -m venv venv && venv\Scripts\pip install -r requirements.txt &&
venv\Scripts\python -m uvicorn app:app --port 8000 --reload`

URLs: app `http://localhost:3000` · AI docs `http://localhost:8000/docs` · hospital `/hospital`

## 9. API Surface

| Endpoint | Purpose |
|---|---|
| `POST /api/emergency` · `POST /api/voice-emergency` | intake (form / voice) → full dispatch |
| `GET /api/emergencies` · `GET/PATCH /api/emergencies/[id]` | cases + live status progression |
| `GET /api/hospitals/nearby?lat&lon` | live capability-classified hospitals |
| `GET /api/ambulances` | fleet state |
| `POST /api/profile` · `GET /api/profile?id` | medical profile |
| `POST /api/hospital/login` · `GET /api/hospital/incidents?code` · `POST /api/hospital/redirect` | hospital command (ID-gated) |
| FastAPI: `GET /health` · `POST /assess` · `POST /dispatch` · `POST /voice-intake` | AI agents |

## 10. Demo Script (2 minutes)

1. Say: *"mujhe seene me tez dard ho raha hai"* → silence 2 s → CRITICAL cardiac, records attached,
   ALS-Cardiac unit, cardiac-capable hospital, first-aid on screen, ambulance driving on the map.
2. Hospital tab → sign in with issued ID → case pending → Accept → tick checklist → Team Ready.
3. Say: *"road accident, char log ghayal hai"* → 4-unit trauma convoy, ortho-capable hospital.
4. Redirect a case with "No ICU bed" → optimiser re-routes live. Close on the notification trail.
