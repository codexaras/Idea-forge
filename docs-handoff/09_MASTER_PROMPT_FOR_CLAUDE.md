# Master Prompt for Claude

You are the lead full-stack and AI engineer for a hackathon project called:

**AAIPS1 — Automated Medical Emergency Response and Ambulance Dispatch**

Read every file in this folder before writing code.

## Goal

Build an independent AI-driven emergency dispatcher that:

1. Accepts a medical emergency request.
2. Assesses severity from symptoms, age and existing conditions.
3. Finds nearby hospitals with open beds and suitable resources.
4. Finds the closest suitable available ambulance.
5. Calculates the route from ambulance to patient and patient to hospital.
6. Automatically creates the dispatch without a human dispatcher.
7. Displays the final decision and routes in a clean frontend dashboard.

## Technology stack

Use exactly this stack:

- Next.js App Router
- TypeScript
- Tailwind CSS
- Next.js Route Handlers
- Neon PostgreSQL
- Prisma
- Python
- FastAPI
- LangGraph
- Gemini 2.5 Flash
- Nominatim
- OSRM
- Leaflet
- OpenStreetMap

Do not use Docker for the initial version.

## Repository architecture

Use a monorepo with:

```text
Emergency-AI-Dispatch/
  frontend/
  ai-service/
  docs/
```

Follow `05_PROJECT_FOLDER_STRUCTURE.md`.

## Scope rule

Implement only the required problem statement features first.

Do not begin with:

- Authentication
- SMS
- Voice input
- Push notifications
- Advanced analytics
- Government APIs

These may be added only after the end-to-end MVP works.

## Development approach

Do not generate the whole project in one uncontrolled response.

Work module by module using `08_MODULE_BY_MODULE_BUILD_PLAN.md`.

For each module:

1. State the module being implemented.
2. List files to create or modify.
3. Write complete production-quality code for those files.
4. Include commands to run.
5. Include a small test checklist.
6. Do not modify unrelated modules.
7. Keep TypeScript strict.
8. Keep Python typed using Pydantic.
9. Add reasonable error handling.
10. Never expose secrets to the browser.

## Data flow

The frontend must call Next.js APIs.

The Next.js backend must:

1. Create the emergency request in Neon.
2. Fetch candidate hospitals and ambulances.
3. Call FastAPI `/dispatch`.
4. Receive the LangGraph result.
5. Save the dispatch.
6. Mark the selected ambulance as assigned.
7. Return the complete result to the frontend.

Prefer database writes through Next.js + Prisma.

The FastAPI service should receive hospital and ambulance candidates in the request, so a second Python ORM is not required.

## LangGraph nodes

Create these nodes:

1. `assessment_node`
2. `hospital_matching_node`
3. `ambulance_matching_node`
4. `routing_node`
5. `dispatcher_node`

Use conditional edges for:

- Assessment failure
- No suitable hospital
- No available ambulance
- Routing failure

## AI behavior

Use Gemini only for patient assessment and structured reasoning that genuinely needs an LLM.

Use deterministic code for:

- Bed filtering
- Resource filtering
- Distance and ETA comparison
- Ambulance ranking
- Hospital ranking

The Gemini assessment output must contain:

```json
{
  "severity": "LOW | MEDIUM | HIGH | CRITICAL",
  "emergency_category": "string",
  "required_resources": ["string"]
}
```

Validate it with Pydantic.

Do not present the result as a definitive medical diagnosis. This is a hackathon triage demonstration.

## Routing

Use an adapter interface so OSRM can later be replaced.

OSRM does not provide real live traffic. For the MVP:

- Use OSRM route duration.
- Optionally support a configurable traffic multiplier.
- Clearly label the result as estimated travel time.

## Database

Use the schema in `06_DATABASE_DESIGN.md`.

Seed a realistic demo dataset around one city.

## Frontend requirements

Create:

- Landing page
- Emergency form
- Dispatch result page
- Dashboard
- Leaflet map

Map must show:

- Patient marker
- Ambulance marker
- Hospital marker
- Ambulance-to-patient route
- Patient-to-hospital route

## API contracts

Required Next.js endpoints:

```text
POST /api/emergency
GET  /api/emergencies
GET  /api/emergencies/[id]
GET  /api/hospitals
GET  /api/ambulances
GET  /api/health
```

Required FastAPI endpoints:

```text
GET  /health
POST /assess
POST /dispatch
```

## Quality requirements

- No hardcoded API keys
- `.env.example` files
- Clean validation errors
- API timeout handling
- One retry for OSRM and Gemini failures
- Responsive frontend
- Loading states
- Empty states
- Error states
- Seed script
- README setup instructions

## Definition of done

The MVP is complete only when this scenario works:

1. User submits emergency details and location.
2. Emergency is stored.
3. Gemini returns severity.
4. Suitable hospital with available resources is selected.
5. Available ambulance with lowest ETA is selected.
6. Two routes are calculated.
7. Dispatch is stored.
8. Ambulance status changes to assigned.
9. Result page displays all details.
10. Dashboard shows the active dispatch.

## First task

Start with **Module 1: Repository Setup** only.

Create the exact folder structure needed for the Next.js and FastAPI applications, initialize dependencies, add health endpoints, add environment templates, and provide run commands.

Do not implement later modules until Module 1 is complete and testable.
