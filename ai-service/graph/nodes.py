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
    hospital, error = select_hospital(
        state.get("hospitals", []),
        state.get("required_resources", []),
        state["patient_latitude"],
        state["patient_longitude"],
        state.get("severity", "MEDIUM"),
    )
    state["selected_hospital"] = hospital
    state["hospital_error"] = error
    return state


async def ambulance_matching_node(state: DispatchState) -> DispatchState:
    units, error, needed_eq = select_ambulances(
        state.get("ambulances", []),
        state["patient_latitude"],
        state["patient_longitude"],
        state.get("severity", "MEDIUM"),
        state.get("required_resources", []),
        state.get("patients_count", 1),
    )
    state["selected_ambulance"] = units[0] if units else None
    state["backup_units"] = units[1:]
    state["needed_equipment"] = needed_eq
    state["ambulance_error"] = error
    return state


async def routing_node(state: DispatchState) -> DispatchState:
    amb = state["selected_ambulance"]
    hosp = state["selected_hospital"]
    plat, plon = state["patient_latitude"], state["patient_longitude"]

    to_patient = await get_route(amb["latitude"], amb["longitude"], plat, plon)
    to_hospital = await get_route(plat, plon, hosp["latitude"], hosp["longitude"])

    if to_patient is None or to_hospital is None:
        state["routing_error"] = "Route calculation failed"
        return state
    state["route_to_patient"] = to_patient
    state["route_to_hospital"] = to_hospital
    return state


async def dispatcher_node(state: DispatchState) -> DispatchState:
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
