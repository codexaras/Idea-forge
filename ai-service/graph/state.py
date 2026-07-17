from typing import Any, Dict, List, Optional, TypedDict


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
    assessment_source: str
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

    verification: Optional[Dict[str, Any]]
    dispatch_decision: Optional[Dict[str, Any]]
    final_status: str
    failure_reason: Optional[str]
