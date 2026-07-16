# Acceptance Criteria

## Patient assessment

- Accepts symptoms, age and existing conditions
- Returns one allowed severity value
- Returns an emergency category
- Returns required resources
- Invalid LLM JSON is rejected or repaired
- Failure does not crash the full server

## Hospital resource matching

- Only hospitals with available beds are considered
- Hospital capabilities match required resources
- Hospital location is considered
- One suitable hospital is selected
- No-match scenario returns a clear error

## Ambulance selection

- Only `AVAILABLE` ambulances are considered
- Ambulance location is considered
- Required equipment can be considered
- Lowest-ETA suitable ambulance is selected
- No-ambulance scenario returns a clear error

## Routing

- Route from ambulance to patient is returned
- Route from patient to hospital is returned
- Distance is returned
- ETA is returned
- GeoJSON geometry is returned
- Invalid coordinate and provider failure are handled

## Autonomous dispatch

- No human approval is required in the workflow
- Dispatch is created after successful matching
- Emergency receives `DISPATCHED` status
- Ambulance receives `ASSIGNED` status
- Hospital and ambulance IDs are stored
- Result can be retrieved by emergency ID

## Frontend

- Form submits successfully
- Loading indicator appears
- Errors are readable
- Result displays severity, hospital, ambulance and ETAs
- Map displays three markers and two routes
- Dashboard displays active emergencies

## Demo reliability

- Seed command is documented
- Environment setup is documented
- The full workflow can be run locally
- The deployed workflow completes without editing the database manually
