"""LangGraph nodes for the dispatch workflow."""
import logging

from agents.ambulance_agent import select_ambulances
from agents.assessment_agent import assess_patient
from agents.hospital_agent import select_hospital
from graph.state import DispatchState
from tools.geocoding_client import geocode
from tools.routing_client import get_route

logger = logging.getLogger(__name__)


async def assessment_node(state: DispatchState) -> DispatchState:
    try:
        result = await assess_patient(
            state["symptoms"], state.get("age", 0), state.get("existing_conditions")
        )
        state["severity"] = result["severity"]
        state["emergency_category"] = result["emergency_category"]
        state["required_resources"] = result["required_resources"]
        state["patients_count"] = result.get("patients_count", 1)
        state["assessment_source"] = result["source"]

        # Resolve coordinates if missing
        if state.get("patient_latitude") is None or state.get("patient_longitude") is None:
            coords = await geocode(state.get("address", ""))
            if coords is None:
                state["assessment_error"] = "Could not resolve patient location from address"
                return state
            state["patient_latitude"], state["patient_longitude"] = coords
    except Exception as exc:  # noqa: BLE001
        logger.exception("Assessment node failed")
        state["assessment_error"] = str(exc)
    return state


async def hospital_matching_node(state: DispatchState) -> DispatchState:
    """Runs IN PARALLEL with ambulance_matching_node (LangGraph fan-out).
    Returns only its own keys so concurrent state merges never conflict."""
    hospital, error = select_hospital(
        state.get("hospitals", []),
        state.get("required_resources", []),
        state["patient_latitude"],
        state["patient_longitude"],
        state.get("severity", "MEDIUM"),
    )
    return {"selected_hospital": hospital, "hospital_error": error}  # type: ignore[return-value]


async def ambulance_matching_node(state: DispatchState) -> DispatchState:
    """Runs IN PARALLEL with hospital_matching_node (LangGraph fan-out)."""
    units, error, needed_eq = select_ambulances(
        state.get("ambulances", []),
        state["patient_latitude"],
        state["patient_longitude"],
        state.get("severity", "MEDIUM"),
        state.get("required_resources", []),
        state.get("patients_count", 1),
    )
    return {  # type: ignore[return-value]
        "selected_ambulance": units[0] if units else None,
        "backup_units": units[1:],
        "needed_equipment": needed_eq,
        "ambulance_error": error,
    }


async def routing_node(state: DispatchState) -> DispatchState:
    import asyncio

    amb = state["selected_ambulance"]
    hosp = state["selected_hospital"]
    plat, plon = state["patient_latitude"], state["patient_longitude"]

    # both route legs computed CONCURRENTLY
    to_patient, to_hospital = await asyncio.gather(
        get_route(amb["latitude"], amb["longitude"], plat, plon),
        get_route(plat, plon, hosp["latitude"], hosp["longitude"]),
    )

    if to_patient is None or to_hospital is None:
        state["routing_error"] = "Route calculation failed"
        return state
    state["route_to_patient"] = to_patient
    state["route_to_hospital"] = to_hospital
    return state


async def dispatcher_node(state: DispatchState) -> DispatchState:
    # VERIFIER: audit the combined plan before committing the dispatch
    hosp = state.get("selected_hospital") or {}
    amb = state.get("selected_ambulance") or {}
    needed = {r.lower() for r in state.get("required_resources", [])}
    specs = {s.lower() for s in hosp.get("specializations", [])}
    special = needed & {"cardiac", "trauma", "stroke", "pediatric", "burn"}
    verification = {
        "specialty_ok": special.issubset(specs) if special else True,
        "equipment_ok": amb.get("equipment_match", "BASIC") in ("FULL", "PARTIAL"),
        "eta_sane": bool(state.get("route_to_patient")) and state["route_to_patient"].get("duration_min", 999) < 120,
        "capacity_override": "OVERRIDE" in str(hosp.get("match_reason", "")).upper(),
    }
    state["verification"] = verification

    state["dispatch_decision"] = {
        "emergency_id": state["emergency_id"],
        "severity": state.get("severity"),
        "emergency_category": state.get("emergency_category"),
        "ambulance": state.get("selected_ambulance"),
        "additional_units": state.get("backup_units", []),
        "hospital": state.get("selected_hospital"),
        "route_to_patient": state.get("route_to_patient"),
        "route_to_hospital": state.get("route_to_hospital"),
        "status": "DISPATCHED",
    }
    state["final_status"] = "DISPATCHED"
    return state
