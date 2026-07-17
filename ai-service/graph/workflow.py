"""JeevanSetu multi-agent dispatch graph (LangGraph).

                         START
                           │
                     assessment  (Gemini triage agent)
                      │ fail ─────────────► failed
                      ▼
            ┌───── FAN-OUT: parallel agents ─────┐
            ▼                                    ▼
   hospital_matching                    ambulance_matching
   (capability agent)                   (equipment agent)
            └────────────► gate ◄────────────────┘
                     (fan-in / audit)
                      │ fail ─────────────► failed
                      ▼
                   routing  (both legs concurrently)
                      │ fail ─────────────► failed
                      ▼
                  dispatcher (verifier + final decision)
                      ▼
                     END
"""
from langgraph.graph import END, START, StateGraph

from graph.conditions import after_assessment, after_routing
from graph.nodes import (
    ambulance_matching_node,
    assessment_node,
    dispatcher_node,
    hospital_matching_node,
    routing_node,
)
from graph.state import DispatchState


async def gate_node(state: DispatchState) -> DispatchState:
    """Fan-in point: both parallel agents have reported to the shared state."""
    return {}  # type: ignore[return-value]


def fan_out(state: DispatchState):
    if state.get("assessment_error"):
        return "failed"
    return ["hospital_matching", "ambulance_matching"]  # parallel branches


def after_gate(state: DispatchState) -> str:
    if state.get("hospital_error") or not state.get("selected_hospital"):
        return "failed"
    if state.get("ambulance_error") or not state.get("selected_ambulance"):
        return "failed"
    return "ok"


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
    g.add_node("gate", gate_node)
    g.add_node("routing", routing_node)
    g.add_node("dispatcher", dispatcher_node)
    g.add_node("failed", fail_node)

    g.add_edge(START, "assessment")
    # FAN-OUT: hospital + ambulance agents run in the same superstep
    g.add_conditional_edges("assessment", fan_out, ["hospital_matching", "ambulance_matching", "failed"])
    # FAN-IN: gate waits for both parallel agents
    g.add_edge("hospital_matching", "gate")
    g.add_edge("ambulance_matching", "gate")
    g.add_conditional_edges("gate", after_gate, {"ok": "routing", "failed": "failed"})
    g.add_conditional_edges("routing", after_routing, {"ok": "dispatcher", "failed": "failed"})
    g.add_edge("dispatcher", END)
    g.add_edge("failed", END)
    return g.compile()


workflow = build_workflow()
