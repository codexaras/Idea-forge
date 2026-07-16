# Project Folder Structure

```text
Emergency-AI-Dispatch/
|
|-- frontend/
|   |-- app/
|   |   |-- page.tsx
|   |   |-- layout.tsx
|   |   |-- globals.css
|   |   |
|   |   |-- emergency/
|   |   |   |-- page.tsx
|   |   |   |-- loading.tsx
|   |   |   `-- result/
|   |   |       `-- [id]/
|   |   |           `-- page.tsx
|   |   |
|   |   |-- dashboard/
|   |   |   |-- page.tsx
|   |   |   |-- emergencies/
|   |   |   |   `-- page.tsx
|   |   |   |-- hospitals/
|   |   |   |   `-- page.tsx
|   |   |   `-- ambulances/
|   |   |       `-- page.tsx
|   |   |
|   |   `-- api/
|   |       |-- emergency/
|   |       |   `-- route.ts
|   |       |-- emergencies/
|   |       |   `-- route.ts
|   |       |-- hospitals/
|   |       |   `-- route.ts
|   |       |-- ambulances/
|   |       |   `-- route.ts
|   |       `-- health/
|   |           `-- route.ts
|   |
|   |-- components/
|   |   |-- emergency/
|   |   |   |-- EmergencyForm.tsx
|   |   |   |-- PatientDetailsFields.tsx
|   |   |   |-- SymptomsField.tsx
|   |   |   `-- DispatchResult.tsx
|   |   |-- dashboard/
|   |   |   |-- EmergencyCard.tsx
|   |   |   |-- HospitalTable.tsx
|   |   |   |-- AmbulanceTable.tsx
|   |   |   `-- StatusBadge.tsx
|   |   |-- map/
|   |   |   |-- EmergencyMap.tsx
|   |   |   |-- PatientMarker.tsx
|   |   |   |-- AmbulanceMarker.tsx
|   |   |   |-- HospitalMarker.tsx
|   |   |   `-- RoutePolyline.tsx
|   |   `-- ui/
|   |
|   |-- lib/
|   |   |-- prisma.ts
|   |   |-- validation.ts
|   |   |-- env.ts
|   |   `-- constants.ts
|   |
|   |-- services/
|   |   |-- ai-service.ts
|   |   |-- emergency-service.ts
|   |   |-- hospital-service.ts
|   |   `-- ambulance-service.ts
|   |
|   |-- types/
|   |   |-- emergency.ts
|   |   |-- dispatch.ts
|   |   |-- hospital.ts
|   |   `-- ambulance.ts
|   |
|   |-- prisma/
|   |   |-- schema.prisma
|   |   |-- seed.ts
|   |   `-- migrations/
|   |
|   |-- public/
|   |-- package.json
|   |-- tsconfig.json
|   |-- next.config.ts
|   `-- .env.local
|
|-- ai-service/
|   |-- app.py
|   |
|   |-- graph/
|   |   |-- workflow.py
|   |   |-- state.py
|   |   |-- nodes.py
|   |   `-- conditions.py
|   |
|   |-- agents/
|   |   |-- assessment_agent.py
|   |   |-- hospital_agent.py
|   |   |-- ambulance_agent.py
|   |   |-- routing_agent.py
|   |   `-- dispatcher_agent.py
|   |
|   |-- tools/
|   |   |-- gemini_client.py
|   |   |-- geocoding_client.py
|   |   |-- routing_client.py
|   |   `-- database_client.py
|   |
|   |-- prompts/
|   |   |-- assessment_prompt.py
|   |   `-- dispatcher_prompt.py
|   |
|   |-- schemas/
|   |   |-- requests.py
|   |   |-- responses.py
|   |   `-- graph_state.py
|   |
|   |-- config/
|   |   `-- settings.py
|   |
|   |-- tests/
|   |   |-- test_assessment.py
|   |   |-- test_routing.py
|   |   `-- test_workflow.py
|   |
|   |-- requirements.txt
|   `-- .env
|
|-- docs/
|   |-- architecture.md
|   |-- api-contracts.md
|   `-- demo-script.md
|
|-- .gitignore
|-- README.md
`-- LICENSE
```

## Important note

Authentication has intentionally not been placed in the critical MVP path because it is not required by the problem statement. Add it only after the emergency dispatch workflow is working.
