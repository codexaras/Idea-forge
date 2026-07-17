"""Ambulance matching: equipment-by-need -> distance, with multi-unit support.

The unit sent must carry the instruments the emergency requires:
cardiac -> defibrillator/ECG, respiratory -> ventilator/oxygen,
trauma -> trauma kit, burns -> burn kit. For mass-casualty incidents
(patients_count > 1) multiple units are dispatched.
"""
from typing import Any, Dict, List, Optional, Tuple

from tools.routing_client import haversine_km

# medical need -> equipment the ambulance must carry
NEED_EQUIPMENT = {
    "cardiac": ["defibrillator", "oxygen"],
    "ventilator": ["ventilator", "oxygen"],
    "stroke": ["oxygen"],
    "trauma": ["trauma_kit", "oxygen"],
    "burn": ["burn_kit"],
    "icu_bed": ["oxygen"],
    "oxygen": ["oxygen"],
}


def required_equipment(required_resources: List[str], severity: str) -> List[str]:
    eq: List[str] = []
    for r in required_resources:
        eq += NEED_EQUIPMENT.get(r.lower(), [])
    if severity.upper() in ("HIGH", "CRITICAL") and "oxygen" not in eq:
        eq.append("oxygen")
    return sorted(set(eq))


def _has_all(a: Dict[str, Any], eq: List[str]) -> bool:
    have = {e.lower() for e in a.get("equipment", [])}
    return all(e in have for e in eq)


def _has_some(a: Dict[str, Any], eq: List[str]) -> bool:
    have = {e.lower() for e in a.get("equipment", [])}
    return any(e in have for e in eq)


def select_ambulances(
    ambulances: List[Dict[str, Any]],
    patient_lat: float,
    patient_lon: float,
    severity: str = "MEDIUM",
    required_resources: Optional[List[str]] = None,
    patients_count: int = 1,
) -> Tuple[List[Dict[str, Any]], Optional[str], List[str]]:
    """Returns (selected_units, error, needed_equipment)."""
    needed = required_equipment(required_resources or [], severity)
    available = [a for a in ambulances if a.get("status", "").upper() == "AVAILABLE"]
    if not available:
        return [], "No available ambulance", needed

    def dist(a: Dict[str, Any]) -> float:
        return haversine_km(patient_lat, patient_lon, a["latitude"], a["longitude"])

    # PROXIMITY-FIRST with equipment bonus: a fully-equipped unit is worth at
    # most ~4 km of extra driving, a partial one ~2 km — a unit from a far
    # suburb must NEVER beat a nearby unit just because it carries more kit.
    def score(a: Dict[str, Any]) -> float:
        if _has_all(a, needed):
            penalty = 0.0
        elif _has_some(a, needed):
            penalty = 2.0
        else:
            penalty = 4.0
        return dist(a) + penalty

    # Hard sanity cap: if ANY unit is within 12 km, ignore everything farther.
    near = [a for a in available if dist(a) <= 12.0]
    pool = near if near else available
    ranked = sorted(pool, key=score)

    count = max(1, min(int(patients_count or 1), 4, len(ranked)))
    selected = []
    for a in ranked[:count]:
        u = dict(a)
        u["distance_km"] = round(dist(a), 2)
        u["equipment_match"] = "FULL" if _has_all(a, needed) else ("PARTIAL" if _has_some(a, needed) else "BASIC")
        selected.append(u)
    return selected, None, needed


# Backwards-compatible single-unit API
def select_ambulance(
    ambulances: List[Dict[str, Any]],
    patient_lat: float,
    patient_lon: float,
    severity: str = "MEDIUM",
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    units, err, _ = select_ambulances(ambulances, patient_lat, patient_lon, severity)
    return (units[0] if units else None), err
