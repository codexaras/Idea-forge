# Module-by-Module Build Plan

Build and test every module before starting the next one.

## Phase 1 — Foundation

### Module 1: Repository setup

Tasks:

- Create root folder
- Create `frontend`
- Initialize Next.js App Router with TypeScript
- Create `ai-service`
- Create Python virtual environment
- Initialize FastAPI
- Add `.gitignore`
- Add environment files

Done when:

- Next.js runs on port 3000
- FastAPI runs on port 8000
- `GET /health` returns success

### Module 2: Neon and Prisma setup

Tasks:

- Create Neon project
- Add `DATABASE_URL`
- Initialize Prisma
- Add Prisma models
- Run migration
- Create Prisma singleton

Done when:

- Next.js can connect to Neon
- Prisma Studio opens successfully

### Module 3: Seed data

Tasks:

- Seed hospitals
- Seed hospital resources
- Seed ambulances

Done when:

- Database contains enough demo data for resource matching

## Phase 2 — Core CRUD APIs

### Module 4: Hospital API

Endpoints:

- `GET /api/hospitals`
- `GET /api/hospitals/[id]`

Done when:

- Frontend or Postman receives hospital resource data

### Module 5: Ambulance API

Endpoints:

- `GET /api/ambulances`
- `PATCH /api/ambulances/[id]`

Done when:

- Ambulance availability and location can be read and updated

### Module 6: Emergency API

Endpoints:

- `POST /api/emergency`
- `GET /api/emergencies`
- `GET /api/emergencies/[id]`

Done when:

- Emergency submissions are stored in Neon

## Phase 3 — External integrations

### Module 7: Nominatim integration

Tasks:

- Create geocoding client
- Convert emergency address to coordinates
- Handle no-result and timeout errors

Done when:

- A known address returns latitude and longitude

### Module 8: OSRM integration

Tasks:

- Route from coordinate A to B
- Parse distance
- Parse duration
- Parse GeoJSON route geometry
- Add timeout and retry

Done when:

- A test route appears correctly on a Leaflet map

### Module 9: Gemini integration

Tasks:

- Configure API key
- Create triage prompt
- Force JSON response
- Validate response with Pydantic
- Add fallback rules

Done when:

- Symptoms return severity, category and required resources

## Phase 4 — LangGraph

### Module 10: Graph state and skeleton

Tasks:

- Define state
- Add placeholder nodes
- Compile graph
- Test graph execution

Done when:

- Placeholder graph reaches END successfully

### Module 11: Assessment agent

Tasks:

- Connect Gemini
- Parse structured result
- Store result in graph state

Done when:

- Valid symptoms produce valid severity

### Module 12: Hospital matching agent

Tasks:

- Filter open beds
- Match required resources
- Rank candidate hospitals
- Select one hospital

Done when:

- Agent returns a suitable hospital or a clear failure

### Module 13: Ambulance matching agent

Tasks:

- Filter available ambulances
- Calculate ETA to patient
- Select closest suitable ambulance

Done when:

- Agent returns one ambulance or a clear failure

### Module 14: Routing agent

Tasks:

- Calculate ambulance-to-patient route
- Calculate patient-to-hospital route
- Save route output to graph state

Done when:

- Both route segments return distance, time and geometry

### Module 15: Dispatcher agent

Tasks:

- Combine all outputs
- Produce final dispatch JSON
- Return final status

Done when:

- Full graph produces one valid dispatch response

## Phase 5 — Full backend integration

### Module 16: FastAPI dispatch endpoint

Endpoint:

- `POST /dispatch`

Tasks:

- Validate request
- Invoke LangGraph
- Return typed response
- Add error handling

Done when:

- FastAPI documentation can execute the full workflow

### Module 17: Next.js to FastAPI integration

Tasks:

- Create AI service client
- Send emergency and candidates to FastAPI
- Store returned dispatch
- Mark ambulance assigned

Done when:

- `POST /api/emergency` runs the entire dispatch process

## Phase 6 — Frontend

### Module 18: Emergency form

Tasks:

- Build form
- Add client and server validation
- Add loading and error states

Done when:

- User can submit an emergency

### Module 19: Dispatch result screen

Tasks:

- Show assessment
- Show selected ambulance
- Show selected hospital
- Show ETAs
- Show dispatch status

Done when:

- Result loads from the stored emergency ID

### Module 20: Leaflet map

Tasks:

- Load Leaflet client-side
- Add patient marker
- Add ambulance marker
- Add hospital marker
- Draw both routes

Done when:

- The complete dispatch route is visible

### Module 21: Dashboard

Tasks:

- Active emergency cards
- Hospital availability table
- Ambulance status table
- Dispatch history

Done when:

- Demo operator can understand the system state from one page

## Phase 7 — Reliability and demo

### Module 22: Failure handling

Test:

- Gemini unavailable
- Invalid address
- No hospital beds
- No ambulances
- OSRM unavailable
- Database write failure

### Module 23: End-to-end testing

Test at least these scenarios:

1. Critical cardiac symptoms
2. Medium-severity injury
3. No ICU bed available
4. No ambulance available
5. Invalid address

### Module 24: Deployment

- Deploy Next.js to Vercel
- Deploy FastAPI to Render or Railway
- Configure CORS
- Add environment variables
- Run production smoke test

## Features to postpone

- Authentication
- Voice input
- SMS
- Firebase notifications
- Analytics
- Multiple user roles
- Real GPS tracking
