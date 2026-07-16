"""AAIPS1 AI Service — FastAPI + LangGraph autonomous dispatch."""
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from agents.assessment_agent import assess_patient
from agents.voice_agent import extract_from_voice
from graph.workflow import workflow
from schemas.requests import AssessRequest, DispatchRequest, VoiceIntakeRequest
from schemas.responses import Assessment, DispatchResponse, RouteInfo, VoiceIntakeResponse

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="AAIPS1 AI Dispatch Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "service": "ai-dispatch"}


@app.post("/assess", response_model=Assessment)
async def assess(req: AssessRequest) -> Assessment:
    result = await assess_patient(req.symptoms, req.age, req.existing_conditions)
    return Assessment(**result)


@app.post("/dispatch", response_model=DispatchResponse)
async def dispatch(req: DispatchRequest) -> DispatchResponse:
    initial_state = {
        "emergency_id": req.emergency_id,
        "patient_name": req.patient_name,
        "age": req.age,
        "symptoms": req.symptoms,
        "existing_conditions": req.existing_conditions,
        "address": req.address,
        "patient_latitude": req.latitude,
        "patient_longitude": req.longitude,
        "hospitals": [h.model_dump() for h in req.hospitals],
        "ambulances": [a.model_dump() for a in req.ambulances],
    }
    state = await workflow.ainvoke(initial_state)

    if state.get("final_status") != "DISPATCHED":
        return DispatchResponse(
            emergency_id=req.emergency_id,
            status="FAILED",
            failure_reason=state.get("failure_reason", "Dispatch failed"),
            severity=state.get("severity"),
            emergency_category=state.get("emergency_category"),
            required_resources=state.get("required_resources", []),
            assessment_source=state.get("assessment_source"),
            patient_latitude=state.get("patient_latitude"),
            patient_longitude=state.get("patient_longitude"),
        )

    return DispatchResponse(
        emergency_id=req.emergency_id,
        status="DISPATCHED",
        severity=state.get("severity"),
        emergency_category=state.get("emergency_category"),
        required_resources=state.get("required_resources", []),
        assessment_source=state.get("assessment_source"),
        patient_latitude=state.get("patient_latitude"),
        patient_longitude=state.get("patient_longitude"),
        hospital=state.get("selected_hospital"),
        ambulance=state.get("selected_ambulance"),
        additional_units=state.get("backup_units", []),
        patients_count=state.get("patients_count", 1),
        needed_equipment=state.get("needed_equipment", []),
        route_to_patient=RouteInfo(**state["route_to_patient"]),
        route_to_hospital=RouteInfo(**state["route_to_hospital"]),
    )


@app.post("/voice-intake", response_model=VoiceIntakeResponse)
async def voice_intake(req: VoiceIntakeRequest) -> VoiceIntakeResponse:
    """Any-language emergency voice message -> structured emergency fields."""
    result = await extract_from_voice(req.audio_base64, req.mime_type, req.transcript)
    return VoiceIntakeResponse(**result)
