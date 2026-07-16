# Requirements and Scope

## Required frontend features

### Emergency request page

Form fields:

- Patient name
- Phone number
- Age
- Symptoms
- Existing medical conditions
- Emergency address
- Latitude and longitude, either entered automatically or generated through geocoding

### Result page

Display:

- Emergency severity
- Emergency category
- Assigned hospital
- Hospital resources
- Assigned ambulance
- Ambulance ETA to patient
- ETA from patient to hospital
- Route on map
- Dispatch status

### Admin dashboard

Display:

- Active emergencies
- Available and assigned ambulances
- Hospital bed availability
- Dispatch history
- Emergency status

### Live map

Display markers for:

- Patient
- Ambulance
- Hospital

Display route segments:

- Ambulance to patient
- Patient to hospital

## Required backend features

- Create emergency request
- Read emergency requests
- Read hospitals and hospital resources
- Read ambulances
- Update ambulance availability
- Create dispatch
- Connect to FastAPI AI service
- Store final decision in Neon

## Required AI service features

- Patient assessment
- Hospital filtering and selection
- Ambulance filtering and selection
- Route and ETA calculation
- Final autonomous dispatch decision
- Structured JSON output
- Failure handling

## Important technical constraint

OSRM provides routing but not genuine real-time traffic congestion. For the hackathon:

Option A:
- Use OSRM and label it as route-based ETA.

Option B:
- Add a configurable simulated traffic multiplier.

Option C:
- Replace the routing provider with a traffic-aware API such as Google Directions, HERE, TomTom or Mapbox if free credit is available.

The architecture must keep routing behind an adapter so the provider can be replaced without changing the rest of the project.
