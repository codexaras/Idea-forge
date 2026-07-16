# AAIPS1 — Automated Medical Emergency Response & Ambulance Dispatch

## Purpose of this folder

This folder is a complete handoff package for Claude to continue building the hackathon project.

The project addresses the following problem statement:

> Build an independent AI agent that acts as a fully automated 911 dispatcher to get ambulances to patients faster.

The system must:

1. Assess the patient and determine the severity of the emergency.
2. Check nearby hospitals and their available beds/resources.
3. Find the closest suitable available ambulance.
4. use routing and traffic information to calculate the fastest journey.
5. Automatically dispatch the ambulance to the patient and then to the selected hospital.
6. Operate without requiring a human dispatcher.

## Final technology stack

- Frontend: Next.js with App Router and TypeScript
- Backend APIs: Next.js Route Handlers
- AI service: FastAPI + Python
- Agent orchestration: LangGraph
- LLM: Gemini 2.5 Flash
- Database: Neon PostgreSQL
- ORM: Prisma
- Maps: Leaflet
- Map data: OpenStreetMap
- Geocoding: Nominatim
- Routing: OSRM
- Deployment:
  - Next.js: Vercel
  - FastAPI: Render or Railway
  - Database: Neon
- Docker: Not required for the hackathon

## Folder contents

- `01_PROBLEM_STATEMENT.md` — Exact problem statement and scope
- `02_REQUIREMENTS_AND_SCOPE.md` — Functional requirements and MVP boundaries
- `03_SYSTEM_ARCHITECTURE.md` — Final architecture and data flow
- `04_API_AND_SERVICE_MATRIX.md` — APIs/services required for each task
- `05_PROJECT_FOLDER_STRUCTURE.md` — Recommended monorepo structure
- `06_DATABASE_DESIGN.md` — Minimal Prisma/Neon data model
- `07_LANGGRAPH_WORKFLOW.md` — Agents, graph state and execution flow
- `08_MODULE_BY_MODULE_BUILD_PLAN.md` — Incremental implementation order
- `09_MASTER_PROMPT_FOR_CLAUDE.md` — Main prompt to give Claude
- `10_ACCEPTANCE_CRITERIA.md` — Definition of done for each feature
- `11_FULL_CHAT_TRANSCRIPT.md` — Full relevant conversation transcript
- `.env.example` — Environment variable template

## Important implementation rule

Build only the features required by the problem statement first. Do not spend hackathon time on optional features until the complete emergency-to-dispatch workflow works end to end.
