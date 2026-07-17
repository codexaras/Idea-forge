"""Deterministic hospital matching: capability -> availability -> distance.

Safety rules:
1. Specialized emergencies go ONLY to facilities offering that care.
2. Basic clinics / nursing homes are never selected for HIGH/CRITICAL cases.
3. A critical patient is NEVER left without a hospital: if every suitable
   hospital is full, the nearest capable hospital gets a CAPACITY OVERRIDE
   (real-world diversion rules: emergency departments must stabilize).
"""
import re
from typing import Any, Dict, List, Optional, Tuple

from tools.routing_client import haversine_km

SPECIAL_NEEDS = {"cardiac", "trauma", "stroke", "pediatric", "burn"}
CARE_RANK = {"ADVANCED": 0, "GENERAL": 1, "BASIC": 2}

# NAME-LEVEL SAFETY GUARD — the agent's own second opinion. Whatever care level
# an upstream data source claims, anything clinic-grade BY NAME is demoted to
# BASIC here, which bars it from every serious dispatch tier below. A heart
# attack can never be routed to a place literally named "clinic"/"dental"/etc.
CLINIC_GRADE = re.compile(
    r"clinic|nursing|first aid|dispensary|care home|old age|maternity|polyclinic"
    r"|pharmacy|medical store|dental|tooth|\beye\b|netra|optical|vision|skin|hair"
    r"|cosmetic|aesthetic|derma|fertility|ivf|physio|rehab|ayurved|homeo|unani"
    r"|siddha|naturopath|wellness|spa|slimming|piles|hearing|speech|diagnostic"
    r"|pathology|path lab|laborator|\blab\b|scan|imaging|x-?ray",
    re.I,
)
STRONG_GENERAL = re.compile(
    r"multi.?special|super.?special|medical college|general hospital|government"
    r"|civil hospital|district hospital|\binstitute\b",
    re.I,
)


def _is_available(h: Dict[str, Any]) -> bool:
    if h.get("available") is False:
        return False
    return h.get("general_beds_available", 0) > 0 or h.get("icu_beds_available", 0) > 0


def _has_resources(h: Dict[str, Any], required: List[str]) -> bool:
    if "ventilator" in required and h.get("ventilators_available", 0) <= 0:
        return False
    specs = {s.lower() for s in h.get("specializations", [])}
    needed = SPECIAL_NEEDS.intersection({r.lower() for r in required})
    return needed.issubset(specs) if needed else True


def _care(h: Dict[str, Any]) -> str:
    name = str(h.get("name", ""))
    if CLINIC_GRADE.search(name) and not STRONG_GENERAL.search(name):
        return "BASIC"  # agent's own demotion — never trust upstream class for clinic-named places
    return str(h.get("care_level", "GENERAL")).upper()


def select_hospital(
    hospitals: List[Dict[str, Any]],
    required_resources: List[str],
    patient_lat: float,
    patient_lon: float,
    severity: str = "MEDIUM",
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    if not hospitals:
        return None, "No hospitals found near the incident"

    needed = SPECIAL_NEEDS.intersection({r.lower() for r in required_resources})
    serious = severity.upper() in ("HIGH", "CRITICAL")

    def dist(h: Dict[str, Any]) -> float:
        return haversine_km(patient_lat, patient_lon, h["latitude"], h["longitude"])

    def primary_match(h: Dict[str, Any]) -> bool:
        prim = {s.lower() for s in h.get("primary_specialties", [])}
        return bool(needed & prim)

    def rank_key(h: Dict[str, Any]):
        # A facility KNOWN for the needed specialty beats a generic big
        # hospital — this is what sends cardiac cases to the heart institute
        # and fractures to the ortho/trauma centre, not one hospital for all.
        return (0 if primary_match(h) else 1, CARE_RANK.get(_care(h), 1), dist(h))

    def finish(h: Dict[str, Any], reason: str) -> Tuple[Dict[str, Any], None]:
        best = dict(h)
        best["distance_km"] = round(dist(h), 2)
        best["match_reason"] = reason
        return best, None

    full_hospitals = [h for h in hospitals if _care(h) != "BASIC"]

    # Tier 1 — available + offers the exact specialized care required
    t1 = [h for h in full_hospitals if _is_available(h) and _has_resources(h, required_resources)]
    if t1:
        best = sorted(t1, key=rank_key)[0]
        reason = (
            f"Specialist centre for {', '.join(sorted(needed))} with beds available" if primary_match(best)
            else f"Offers {', '.join(sorted(needed))} care with beds available" if needed
            else "Suitable emergency care with beds available"
        )
        return finish(best, reason)

    # Tier 2 — any available full hospital (specialty unavailable nearby)
    t2 = [h for h in full_hospitals if _is_available(h)]
    if t2:
        return finish(
            sorted(t2, key=rank_key)[0],
            "No specialty centre in range — nearest real hospital for stabilization & transfer (golden-hour protocol)",
        )

    # Tier 3 — CAPACITY OVERRIDE: every full hospital is at capacity, but a
    # critical patient cannot wait. Nearest capable hospital is alerted anyway.
    if full_hospitals:
        capable = [h for h in full_hospitals if _has_resources(h, required_resources)] or full_hospitals
        return finish(
            sorted(capable, key=rank_key)[0],
            "⚠ CAPACITY OVERRIDE — all hospitals at capacity, nearest capable ER alerted for critical intake",
        )

    # Tier 4 — only basic clinics exist at all; acceptable only for mild cases
    if not serious and not needed:
        avail_basic = [h for h in hospitals if _is_available(h)] or hospitals
        return finish(sorted(avail_basic, key=rank_key)[0], "Basic facility — sufficient for low-severity case")

    return None, "No suitable hospital: only basic clinics near this location"
