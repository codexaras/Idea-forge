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

    # Tier 1: fully equipped for this emergency -> Tier 2: partially -> Tier 3: any
    fully = sorted([a for a in available if _has_all(a, needed)], key=dist)
    partly = sorted([a for a in available if not _has_all(a, needed) and _has_some(a, needed)], key=dist)
    rest = sorted([a for a in available if not _has_some(a, needed)], key=dist)
    ranked = fully + partly + rest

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
