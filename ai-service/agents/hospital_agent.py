"""Deterministic hospital matching: beds -> resources -> distance."""
from typing import Any, Dict, List, Optional, Tuple

from tools.routing_client import haversine_km

SPECIAL_NEEDS = {"cardiac", "trauma", "stroke", "pediatric", "burn"}


def _has_beds(h: Dict[str, Any], required: List[str]) -> bool:
    if "icu_bed" in required:
        return h.get("icu_beds_available", 0) > 0
    return h.get("general_beds_available", 0) > 0 or h.get("icu_beds_available", 0) > 0


def _has_resources(h: Dict[str, Any], required: List[str]) -> bool:
    if "ventilator" in required and h.get("ventilators_available", 0) <= 0:
        return False
    specs = {s.lower() for s in h.get("specializations", [])}
    needed = SPECIAL_NEEDS.intersection({r.lower() for r in required})
    return needed.issubset(specs) if needed else True


def select_hospital(
    hospitals: List[Dict[str, Any]],
    required_resources: List[str],
    patient_lat: float,
    patient_lon: float,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    with_beds = [h for h in hospitals if _has_beds(h, required_resources)]
    if not with_beds:
        return None, "No hospital with available beds"

    suitable = [h for h in with_beds if _has_resources(h, required_resources)]
    if not suitable:
        # Relax specialization requirement rather than fail the patient
        suitable = with_beds

    ranked = sorted(
        suitable,
        key=lambda h: haversine_km(patient_lat, patient_lon, h["latitude"], h["longitude"]),
    )
    best = dict(ranked[0])
    best["distance_km"] = round(
        haversine_km(patient_lat, patient_lon, best["latitude"], best["longitude"]), 2
    )
    return best, None
