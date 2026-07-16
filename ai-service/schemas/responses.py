from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class Assessment(BaseModel):
    severity: str
    emergency_category: str
    required_resources: List[str] = []
    source: str = "gemini"  # gemini | fallback_rules


class RouteInfo(BaseModel):
    distance_km: float
    duration_min: float
    geometry: Optional[Dict[str, Any]] = None
    label: str = "Estimated travel time (OSRM, not live traffic)"


class DispatchResponse(BaseModel):
    emergency_id: str
    status: str  # DISPATCHED | FAILED
    failure_reason: Optional[str] = None
    severity: Optional[str] = None
    emergency_category: Optional[str] = None
    required_resources: List[str] = []
    assessment_source: Optional[str] = None
    patient_latitude: Optional[float] = None
    patient_longitude: Optional[float] = None
    hospital: Optional[Dict[str, Any]] = None
    ambulance: Optional[Dict[str, Any]] = None
    additional_units: List[Dict[str, Any]] = []
    patients_count: int = 1
    needed_equipment: List[str] = []
    route_to_patient: Optional[RouteInfo] = None
    route_to_hospital: Optional[RouteInfo] = None


class VoiceIntakeResponse(BaseModel):
    patient_name: str = "Unknown"
    for_self: bool = False
    age: Optional[int] = None
    symptoms: str
    existing_conditions: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    detected_language: str = "Unknown"
    transcript: Optional[str] = None
    source: str = "fallback"
