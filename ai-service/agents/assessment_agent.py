
import logging
import re
from typing import Any, Dict, Optional

from pydantic import BaseModel, ValidationError, field_validator

from prompts.assessment_prompt import build_assessment_prompt
from tools.gemini_client import generate_json

logger = logging.getLogger(__name__)

ALLOWED_SEVERITIES = {"LOW", "MEDIUM", "HIGH", "CRITICAL"}


class AssessmentResult(BaseModel):
    severity: str
    emergency_category: str
    required_resources: list[str] = []
    patients_count: int = 1

    @field_validator("patients_count", mode="before")
    @classmethod
    def _cnt(cls, v):
        try:
            n = int(float(v))
            return max(1, min(n, 10))
        except (TypeError, ValueError):
            return 1

    @field_validator("severity")
    @classmethod
    def _sev(cls, v: str) -> str:
        v = v.upper().strip()
        if v not in ALLOWED_SEVERITIES:
            raise ValueError(f"invalid severity {v}")
        return v


CRITICAL_KEYWORDS = [
    "silent sos", "unconscious", "not breathing", "no pulse", "cardiac arrest", "severe bleeding",
    "anaphyla", "choking", "seizure", "stroke", "unresponsive",
]
HIGH_KEYWORDS = [
    "chest pain", "difficulty breathing", "shortness of breath", "heart",
    "head injury", "broken", "fracture", "burn", "overdose", "poison",
    "high fever", "bleeding", "accident", "crash", "fell", "fall",
]
MEDIUM_KEYWORDS = [
    "fever", "vomit", "dehydra", "pain", "dizzy", "faint", "allergic", "cut", "sprain",
]


WORD_NUMBERS = {"two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "do": 2, "teen": 3, "char": 4, "panch": 5, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5}


def detect_patients_count(text: str) -> int:
    t = text.lower()
    m = re.search(r"(\d+)\s*(patients|people|persons|log|लोग|injured|victims|casualt)", t)
    if m:
        return max(1, min(int(m.group(1)), 10))
    for word, n in WORD_NUMBERS.items():
        if re.search(rf"{word}\s*(patients|people|persons|log|लोग|injured|victims)", t):
            return n
    if re.search(r"multiple (people|patients|injured)|mass casualty|many (people|injured)|sab log|कई लोग", t):
        return 3
    return 1


def rule_based_assessment(symptoms: str, age: int, existing_conditions: Optional[str]) -> AssessmentResult:
    text = f"{symptoms} {existing_conditions or ''}".lower()

    if any(k in text for k in CRITICAL_KEYWORDS):
        severity = "CRITICAL"
    elif any(k in text for k in HIGH_KEYWORDS):
        severity = "HIGH"
    elif any(k in text for k in MEDIUM_KEYWORDS):
        severity = "MEDIUM"
    else:
        severity = "LOW"

    # Age / comorbidity escalation
    order = ["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    if (age >= 65 or (0 < age <= 5) or existing_conditions) and severity != "CRITICAL":
        severity = order[min(order.index(severity) + 1, 3)]

    if "silent sos" in text:
        category = "Unknown critical emergency (Silent SOS)"
        resources = ["icu_bed", "general_bed", "oxygen"]
    elif "chest" in text or "heart" in text or "cardiac" in text:
        category = "Possible cardiac emergency"
        resources = ["icu_bed", "cardiac", "defibrillator"]
    elif "stroke" in text or "slurred" in text:
        category = "Possible stroke"
        resources = ["icu_bed", "stroke"]
    elif "breath" in text or "choking" in text:
        category = "Respiratory emergency"
        resources = ["icu_bed", "ventilator", "oxygen"]
    elif any(k in text for k in ("accident", "crash", "fracture", "bleeding", "broken", "bone", "fall", "fell", "injury", "haddi", "toot")):
        category = "Trauma / injury (orthopaedic)"
        resources = ["general_bed", "trauma"]
    elif "burn" in text:
        category = "Burn injury"
        resources = ["general_bed", "burn"]
    else:
        category = "General medical emergency"
        resources = ["general_bed"]

    if severity in ("HIGH", "CRITICAL") and "icu_bed" not in resources:
        resources.insert(0, "icu_bed")
    return AssessmentResult(severity=severity, emergency_category=category, required_resources=resources, patients_count=detect_patients_count(text))


async def assess_patient(symptoms: str, age: int, existing_conditions: Optional[str]) -> Dict[str, Any]:
    raw = await generate_json(build_assessment_prompt(symptoms, age, existing_conditions))
    if raw is not None:
        try:
            result = AssessmentResult.model_validate(raw)
            return {**result.model_dump(), "source": "gemini"}
        except ValidationError as exc:
            logger.warning("Gemini JSON failed validation, using fallback: %s", exc)
    result = rule_based_assessment(symptoms, age, existing_conditions)
    return {**result.model_dump(), "source": "fallback_rules"}
