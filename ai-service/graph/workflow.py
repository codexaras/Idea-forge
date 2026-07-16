"""Compile the LangGraph dispatch workflow."""
from langgraph.graph import END, START, StateGraph

from graph.conditions import after_ambulance, after_assessment, after_hospital, after_routing
from graph.nodes import (
    ambulance_matching_node,
    assessment_node,
    dispatcher_node,
    hospital_matching_node,
    routing_node,
)
from graph.state import DispatchState


async def fail_node(state: DispatchState) -> DispatchState:
    state["final_status"] = "FAILED"
    state["failure_reason"] = (
        state.get("assessment_error")
        or state.get("hospital_error")
        or state.get("ambulance_error")
        or state.get("routing_error")
        or "Unknown failure"
    )
    return state


def build_workflow():
    g = StateGraph(DispatchState)
    g.add_node("assessment", assessment_node)
    g.add_node("hospital_matching", hospital_matching_node)
    g.add_node("ambulance_matching", ambulance_matching_node)
    g.add_node("routing", routing_node)
    g.add_node("dispatcher", dispatcher_node)
    g.add_node("failed", fail_node)

    g.add_edge(START, "assessment")
    g.add_conditional_edges("assessment", after_assessment, {"ok": "hospital_matching", "failed": "failed"})
    g.add_conditional_edges("hospital_matching", after_hospital, {"ok": "ambulance_matching", "failed": "failed"})
    g.add_conditional_edges("ambulance_matching", after_ambulance, {"ok": "routing", "failed": "failed"})
    g.add_conditional_edges("routing", after_routing, {"ok": "dispatcher", "failed": "failed"})
    g.add_edge("dispatcher", END)
    g.add_edge("failed", END)
    return g.compile()


workflow = build_workflow()
