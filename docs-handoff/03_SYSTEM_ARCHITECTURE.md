# System Architecture

## Recommended architecture

```text
                         User
                           |
                           v
                  Next.js Frontend
                           |
                           v
             Next.js Backend Route Handlers
                 |                     |
                 |                     |
                 v                     v
          Neon PostgreSQL       FastAPI AI Service
            through Prisma              |
                                        v
                                   LangGraph
               _________________________|_________________________
              |                         |                         |
              v                         v                         v
        Gemini API                Nominatim API                OSRM API
  patient assessment          address to coordinates      routes and ETA
```

## Responsibilities

### Next.js frontend

- Emergency form
- Dashboard
- Map
- Result screens
- Client-side state
- Calling Next.js API endpoints

### Next.js backend

- Validate frontend requests
- Query Neon through Prisma
- Save emergencies
- Call FastAPI
- Save dispatch results
- Return normalized responses

### FastAPI service

- Run LangGraph workflow
- Call Gemini
- Query or receive available hospital and ambulance data
- Call Nominatim
- Call OSRM
- Return a final structured dispatch decision

### Neon PostgreSQL

Stores:

- Hospitals
- Hospital resources
- Ambulances
- Emergency requests
- Dispatches

### LangGraph

Coordinates these nodes:

1. Assessment node
2. Hospital matching node
3. Ambulance matching node
4. Routing node
5. Dispatcher node

## End-to-end request flow

```text
POST /api/emergency
        |
        v
Validate request
        |
        v
Store EmergencyRequest in Neon
        |
        v
Fetch candidate hospitals and ambulances
        |
        v
Call FastAPI POST /dispatch
        |
        v
LangGraph runs all nodes
        |
        v
Return assessment + hospital + ambulance + routes
        |
        v
Create Dispatch in Neon
        |
        v
Mark ambulance ASSIGNED
        |
        v
Return result to frontend
```

## Why Docker is not required

For the hackathon, run:

- Next.js on `localhost:3000`
- FastAPI on `localhost:8000`
- Neon as a hosted database

Docker can be added after the hackathon but is not necessary for development or the demo.
