# API and Service Matrix

| Task or agent | Recommended service | Free status | API key required | Notes |
|---|---|---:|---:|---|
| Patient assessment | Gemini 2.5 Flash | Free tier | Yes | Use structured JSON output |
| Agent orchestration | LangGraph | Open source | No | Runs inside Python |
| Database | Neon PostgreSQL | Free tier | No API key; connection string | Stores hospitals, beds, ambulances, emergencies and dispatches |
| ORM | Prisma | Open source | No | Used by Next.js |
| Address geocoding | Nominatim | Free with fair-use limits | No | Converts address to latitude and longitude |
| Route calculation | OSRM | Free/open source | No | Calculates distance, route geometry and ETA |
| Map rendering | Leaflet | Open source | No | Frontend map library |
| Map tiles/data | OpenStreetMap | Free with usage policy | No | Used with Leaflet |
| Live traffic | OSRM does not provide it | Not applicable | No | Simulate or replace with traffic-aware provider |
| Optional traffic-aware routing | Google Directions / HERE / TomTom / Mapbox | Limited free credits or tiers | Yes | Use only if hackathon credits are available |
| Hospital search | Neon mock dataset | Free | No | Better than relying on Google Places for the demo |
| Hospital bed availability | Neon mock dataset | Free | No | Set predefined bed counts for each hospital |
| Ambulance availability | Neon mock dataset | Free | No | Set ambulance status and location |
| Real-time dashboard refresh | Polling or Server-Sent Events | Free | No | Polling is simplest for the MVP |
| Speech-to-text | Skip in MVP | Optional | Depends | Not required by the problem statement |
| SMS alerts | Skip in MVP | Trial/paid | Yes | Not required |
| Push notifications | Skip in MVP | Firebase free tier | Yes/config | Not required |

## Final free-first selection

Use:

- Gemini 2.5 Flash
- LangGraph
- Neon PostgreSQL
- Prisma
- Nominatim
- OSRM
- Leaflet
- OpenStreetMap

## API key checklist

Required:

- `GEMINI_API_KEY`
- `DATABASE_URL`

Potentially required if an optional traffic provider is used:

- `GOOGLE_MAPS_API_KEY`
- `HERE_API_KEY`
- `TOMTOM_API_KEY`
- `MAPBOX_ACCESS_TOKEN`
