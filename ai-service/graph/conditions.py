"""Conditional edges for the dispatch graph."""
from graph.state import DispatchState


def after_assessment(state: DispatchState) -> str:
    return "failed" if state.get("assessment_error") else "ok"


def after_hospital(state: DispatchState) -> str:
    return "failed" if state.get("hospital_error") or not state.get("selected_hospital") else "ok"


def after_ambulance(state: DispatchState) -> str:
    return "failed" if state.get("ambulance_error") or not state.get("selected_ambulance") else "ok"


def after_routing(state: DispatchState) -> str:
    return "failed" if state.get("routing_error") else "ok"
