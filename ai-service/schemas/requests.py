from typing import List, Optional
from pydantic import BaseModel, Field


class AssessRequest(BaseModel):
    symptoms: str
    age: int = Field(ge=0, le=130)
    existing_conditions: Optional[str] = None


class HospitalCandidate(BaseModel):
    id: str
    name: str
    address: str = ""
    care_level: str = "GENERAL"  # ADVANCED | GENERAL | BASIC
    available: bool = True
    phone: Optional[str] = None
    primary_specialties: List[str] = []
    latitude: float
    longitude: float
    general_beds_available: int = 0
    icu_beds_available: int = 0
    ventilators_available: int = 0
    emergency_doctors: int = 0
    specializations: List[str] = []


class AmbulanceCandidate(BaseModel):
    id: str
    vehicle_no: str
    status: str = "AVAILABLE"
    latitude: float
    longitude: float
    equipment: List[str] = []
    unit_type: str = "BLS"
    carrier: Optional[str] = None
    driver_name: Optional[str] = None
    driver_phone: Optional[str] = None


class DispatchRequest(BaseModel):
    emergency_id: str
    patient_name: str
    phone: str = ""
    age: int = Field(ge=0, le=130)
    symptoms: str
    existing_conditions: Optional[str] = None
    address: str = ""
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    hospitals: List[HospitalCandidate] = []
    ambulances: List[AmbulanceCandidate] = []


class VoiceIntakeRequest(BaseModel):
    audio_base64: Optional[str] = None
    mime_type: str = "audio/webm"
    transcript: Optional[str] = None
