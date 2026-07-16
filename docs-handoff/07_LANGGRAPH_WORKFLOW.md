# LangGraph Workflow

## Graph state

```python
from typing import TypedDict, Optional, List, Dict, Any

class DispatchState(TypedDict, total=False):
    emergency_id: str

    patient_name: str
    age: int
    symptoms: str
    existing_conditions: Optional[str]
    address: str
    patient_latitude: Optional[float]
    patient_longitude: Optional[float]

    severity: str
    emergency_category: str
    required_resources: List[str]
    assessment_error: Optional[str]

    hospitals: List[Dict[str, Any]]
    selected_hospital: Optional[Dict[str, Any]]
    hospital_error: Optional[str]

    ambulances: List[Dict[str, Any]]
    selected_ambulance: Optional[Dict[str, Any]]
    ambulance_error: Optional[str]

    route_to_patient: Optional[Dict[str, Any]]
    route_to_hospital: Optional[Dict[str, Any]]
    routing_error: Optional[str]

    dispatch_decision: Optional[Dict[str, Any]]
    final_status: str
```

## Required nodes

### 1. Assessment node

Uses Gemini.

Input:

- Symptoms
- Age
- Existing conditions

Output:

- Severity
- Emergency category
- Required hospital resources

The output must be valid JSON.

### 2. Hospital node

Uses deterministic filtering, not unnecessary LLM reasoning.

Steps:

1. Remove hospitals without open beds.
2. Remove hospitals that do not satisfy required resources.
3. Calculate patient-to-hospital route or distance.
4. Select the best suitable hospital.

### 3. Ambulance node

Steps:

1. Filter `AVAILABLE` ambulances.
2. Ensure equipment is suitable.
3. Calculate ambulance-to-patient ETA.
4. Select the ambulance with the lowest ETA.

### 4. Routing node

Calls OSRM twice:

1. Ambulance to patient
2. Patient to selected hospital

Returns:

- Distance
- Duration
- Route geometry

### 5. Dispatcher node

Creates a final structured decision:

```json
{
  "emergency_id": "string",
  "severity": "CRITICAL",
  "emergency_category": "Possible cardiac emergency",
  "ambulance": {},
  "hospital": {},
  "route_to_patient": {},
  "route_to_hospital": {},
  "status": "DISPATCHED"
}
```

## Required conditional edges

```text
START
  |
  v
assessment
  |
  +-- assessment failed --> END with FAILED
  |
  v
hospital matching
  |
  +-- no suitable hospital --> END with FAILED
  |
  v
ambulance matching
  |
  +-- no available ambulance --> END with FAILED
  |
  v
routing
  |
  +-- route failed --> retry once or END with FAILED
  |
  v
dispatcher
  |
  v
END
```

## Medical safety rule

The system is a hackathon demonstration and must not claim to be a certified diagnostic tool. The AI should classify urgency and resource needs, not issue definitive diagnoses.
