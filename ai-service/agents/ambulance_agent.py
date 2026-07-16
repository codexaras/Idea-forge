"""Deterministic ambulance matching: AVAILABLE + closest ETA."""
from typing import Any, Dict, List, Optional, Tuple

from tools.routing_client import haversine_km


def select_ambulance(
    ambulances: List[Dict[str, Any]],
    patient_lat: float,
    patient_lon: float,
    severity: str = "MEDIUM",
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    available = [a for a in ambulances if a.get("status", "").upper() == "AVAILABLE"]
    if not available:
        return None, "No available ambulance"

    if severity in ("HIGH", "CRITICAL"):
        equipped = [
            a for a in available
            if {"defibrillator", "oxygen", "ventilator"} & {e.lower() for e in a.get("equipment", [])}
        ]
        if equipped:
            available = equipped

    ranked = sorted(
        available,
        key=lambda a: haversine_km(patient_lat, patient_lon, a["latitude"], a["longitude"]),
    )
    best = dict(ranked[0])
    best["distance_km"] = round(
        haversine_km(patient_lat, patient_lon, best["latitude"], best["longitude"]), 2
    )
    return best, None
