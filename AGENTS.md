# JeevanSetu ✚ — The Agent Architecture

How every agent in the system works, what technology powers it, where it lives
in the code, and how they cooperate on one emergency.

---

## 1. The big picture

JeevanSetu runs a **hybrid multi-agent system**: five server-side AI agents
orchestrated by **LangGraph** (a true fan-out/fan-in graph, not a script), plus
five client-side "reflex agents" that live in the browser/phone and handle
sensing, language, and communication. All server agents read and write one
shared state object (blackboard architecture) — no agent calls another agent
directly; the graph routes control.

```
                              START
                                │
                        ┌───────▼────────┐
                        │  TRIAGE AGENT  │  Gemini 2.5 Flash
                        │  (assessment)  │  + rule-based fallback
                        └───────┬────────┘
                       fail ────┼──────────────► FAILED
                                ▼
              ┌───── FAN-OUT: run IN PARALLEL ─────┐
              ▼                                    ▼
   ┌─────────────────────┐              ┌──────────────────────┐
   │ HOSPITAL MATCHING   │              │ AMBULANCE / EQUIPMENT │
   │ AGENT (capability   │              │ AGENT (proximity-first│
   │ sorting)            │              │ + kit matching)       │
   └──────────┬──────────┘              └──────────┬───────────┘
              └────────────► GATE ◄────────────────┘
                        (fan-in / audit)
                       fail ────┼──────────────► FAILED
                                ▼
                        ┌───────────────┐
                        │ ROUTING AGENT │  TomTom live traffic,
                        │ (both legs    │  min-ETA of alternatives,
                        │  concurrently)│  OSRM fallback
                        └───────┬───────┘
                                ▼
                        ┌───────────────┐
                        │ VERIFIER /    │  audits the whole plan
                        │ DISPATCHER    │  before committing
                        └───────┬───────┘
                                ▼
                               END
```

Orchestration file: `ai-service/graph/workflow.py` — LangGraph `StateGraph`
with `add_conditional_edges` returning a **list** of node names, which is what
makes hospital + ambulance matching genuinely concurrent. Each parallel node
returns only its own state keys so concurrent merges never conflict
(`ai-service/graph/nodes.py`).

---

## 2. Server-side agents (FastAPI + LangGraph, Python)

### 2.1 Voice Intake Agent — `ai-service/agents/voice_agent.py`
- **Job:** turn a raw voice call (any language) into structured emergency data.
- **Tech:** Gemini 2.5 Flash multimodal — accepts either the live transcript
  (fast path, ~2s) or the recorded audio blob (fallback path).
- **Outputs:** patient name, age (0 = unknown, never invented), symptoms,
  detected language, and **`for_self`** — whether the caller is talking about
  themselves (regex heuristics for first-person vs third-person phrases across
  languages + Gemini judgement). `for_self` gates two privacy-critical
  behaviours: attaching the saved medical profile and firing the automatic
  WhatsApp alert to the emergency contact.

### 2.2 Triage / Assessment Agent — `ai-service/agents/assessment_agent.py`
- **Job:** severity (LOW→CRITICAL), emergency category, required resources
  (icu_bed, cardiac, trauma, ventilator…), and patient count for mass-casualty.
- **Tech:** Gemini structured-JSON call; if Gemini is down, a **rule-based
  fallback** (keyword tables per category, age-escalation rules) produces the
  same schema — triage never fails.

### 2.3 Hospital Matching Agent (the capability sorter) — `ai-service/agents/hospital_agent.py`
- **Job:** pick the ONE right hospital. Sorting is strict and deterministic:
  1. **Specialist centre** for the exact need (a Heart Institute beats a bigger
     generic hospital for cardiac — `primary_specialties`);
  2. any hospital **offering** the needed care with beds;
  3. nearest real hospital for **stabilization** (golden-hour protocol);
  4. **capacity override** — a critical patient is never left unassigned;
  5. clinics allowed **only** for low-severity, non-specialty cases.
- **Safety guard (agent's own second opinion):** every candidate is re-checked
  **by name** — anything matching clinic/dental/eye/nursing/lab/scan patterns
  is demoted to BASIC *inside the agent*, whatever the data source claimed.
  A heart attack can never be routed to a polyclinic. If only clinics exist in
  range, the agent **refuses** and the adaptive radius search (12→25→50 km)
  supplies real hospitals instead.
- **Data:** live hospitals from TomTom POI (category 7321, humans only) + OSM
  `healthcare:speciality` tags; capabilities are **never invented** — they come
  from live data or ironclad name-class proof (`frontend/lib/nearby.ts`).

### 2.4 Ambulance / Equipment Agent — `ai-service/agents/ambulance_agent.py`
- **Job:** pick the unit(s). **Proximity-first with an equipment bonus**: full
  kit (defibrillator/ventilator/trauma kit per the triage needs) is worth at
  most ~4 km of extra driving; a hard 12 km cap ignores far units when anything
  is nearby. Hospital-stationed ambulances compete with the city fleet on ETA
  but only from hospitals within 10 km.
- **Mass casualty:** "3 people injured" → up to 4 units dispatched as a convoy.

### 2.5 Routing Agent — `ai-service/tools/routing_client.py` + `routing_node`
- **Job:** compute both legs (unit→patient, patient→hospital) **concurrently**
  (`asyncio.gather`).
- **Tech:** TomTom Routing with `traffic=true`, `routeType=fastest`,
  `maxAlternatives=2` — the agent picks the **minimum-ETA route among all
  alternatives**; OSRM (also with alternatives) as fallback; straight-line
  estimate as the never-fail last resort.

### 2.6 Verifier / Dispatcher — `dispatcher_node` in `ai-service/graph/nodes.py`
- **Job:** final audit before the plan is committed: does the hospital's
  specialty set actually cover the need? is the equipment match FULL/PARTIAL?
  is the ETA sane (<120 min)? was a capacity override used? The verification
  report ships with the dispatch decision.

---

## 3. Client-side reflex agents (Next.js, browser/phone)

### 3.1 Live Voice Agent — `frontend/components/emergency/VoiceEmergency.tsx`
- Web Speech API with a **language-guard loop**: Unicode script detection for
  Telugu/Tamil/Kannada/Bengali/Gujarati, Devanagari Hindi-vs-Marathi marker
  words, romanized-word tables for 6 languages — the engine hot-swaps to the
  right recognizer mid-sentence and wipes wrong-script text (no mixing, max 3
  swaps). Android quirks handled: recognizer auto-restart after every pause
  with **overlap-deduplicated transcript merging** (no repeated words), and
  phones give the recognizer exclusive mic access (no recorder conflict).
- **Auto-dispatch:** 2 s of silence after speech → dispatch, no button.

### 3.2 Silent SOS Watchdog — same file
- Mic open but zero speech → 6 s grace → visible countdown → at 12 s dispatches
  an "unknown critical emergency" to the GPS location. Cancellable.

### 3.3 Hardware SOS Agent (shake sensor + guard mode) — same file
- DeviceMotion accelerometer: 3 hard shakes within 2.5 s → vibration burst →
  5 s cancellable countdown → Silent SOS. **SOS Guard** mode holds a screen
  wake-lock so the sensor stays hot in a pocket. App-icon long-press shortcut
  (`/?sos=silent`) triggers the same flow from a closed app.

### 3.4 Voice Reassurance Agent (TTS) — `frontend/lib/speak.ts`
- Speaks dispatch confirmation and arrival milestones back to the caller **in
  their detected language** (8 languages, native script), with a
  voice-availability fallback chain so the wrong voice never garbles the
  message.

### 3.5 Family Alert Agent — `frontend/app/api/voice-emergency/route.ts`
- Fires **only when `for_self` is true** (or Silent/shake SOS — own device).
  Sends the full picture (condition, severity, caller's own words, medical
  file, live-location link, ambulance + driver + ETA, destination hospital) to
  the saved emergency contact through a **four-channel failover chain**:
  Meta WhatsApp Cloud API → Twilio WhatsApp sandbox → own WhatsApp bridge
  (`whatsapp-bridge/`, whatsapp-web.js) → Telegram bot. Fire-and-forget — it
  can never delay a dispatch.

### 3.6 Never-fail layers around the graph
- **Local fallback dispatcher** — `frontend/lib/dispatch-pipeline.ts`
  (`localAutoAssign`): if the AI service is unreachable, the Next.js backend
  itself performs rule-based triage + the same clinic-guarded hospital sort +
  proximity-first unit pick + real road routes. A patient is never left
  without an assignment.
- **Redirect engine** — `frontend/app/api/hospital/redirect/route.ts`: hospital
  declines → specialty-aware re-selection with radius escalation (15/30/60 km),
  excluding every hospital that already declined, capacity-override as last
  resort. Cannot fail silently.

### 3.7 Map visual agents
- **SearchRadarMap** (`components/map/SearchRadarMap.tsx`): during dispatch the
  caller sees a real map with a breathing Uber-style search bubble and the
  *actual* candidate fleet the ambulance agent is evaluating (same
  deterministic seed) — what's on screen is what's being decided.
- **Route race** (`components/map/LiveHospitalsMap.tsx`): candidate hospital
  routes drawn live; the fastest *suitable* (clinic-guard applied) wins green.
- **Live tracking** (`components/map/EmergencyMap.tsx`): auto-fits the incident,
  phase-aware route display (active leg bold, next leg dotted), simulated
  movement along the real route geometry.

---

## 4. One emergency, end to end

1. Caller speaks (any language) / stays silent / shakes the phone.
2. Browser voice agent streams the transcript, guards the language, and
   auto-submits on silence; GPS is attached.
3. `POST /api/voice-emergency` → Voice Intake Agent (Gemini) understands the
   call **in parallel** with the live hospital discovery around the caller.
4. LangGraph: Triage → **fan-out** (Hospital ∥ Ambulance) → gate → Routing
   (both legs, min-ETA alternatives) → Verifier → dispatch decision.
5. Persisted to Neon Postgres (hospital, resources, ambulance, dispatch, routes).
6. Family Alert Agent messages the emergency contact (if `for_self`).
7. Caller lands on live tracking: TTS reassurance in their language, first-aid
   steps, driver's phone, WhatsApp button, phase-aware moving map.
8. Hospital Command (isolated, access-ID gated) shows the case: two-axis state
   (decision × transport), computed primary action, readiness checklist,
   redirect if needed — which re-enters the matching agents.

## 5. Why this is genuinely agentic

- **Shared-state blackboard**, not function calls: agents communicate only
  through the LangGraph state; the graph decides control flow.
- **True parallelism**: hospital and ambulance agents execute concurrently
  (fan-out list edges), and the routing agent runs its two legs concurrently.
- **Specialisation with veto power**: the hospital agent can *refuse* (only
  clinics in range) and the verifier audits the combined plan — disagreement
  is handled by the graph's failure edges, not ignored.
- **Graceful autonomy**: every agent has a deterministic fallback (rule-based
  triage, OSRM/straight-line routing, local dispatcher), so the system remains
  autonomous even when models or APIs are down.
