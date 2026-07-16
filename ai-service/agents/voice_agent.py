"""Voice intake agent: any-language audio/transcript -> structured emergency fields.

Also decides for_self: whether the CALLER is the patient. Medical records from a
saved profile are only shared with the hospital when the emergency is for the
caller themself — never when they call for someone else.
"""
import logging
import re
from typing import Any, Dict, Optional

from pydantic import BaseModel, ValidationError, field_validator

from prompts.voice_intake_prompt import TEXT_INTAKE_PROMPT_TEMPLATE, VOICE_INTAKE_PROMPT
from tools.gemini_client import generate_json

logger = logging.getLogger(__name__)


class VoiceExtraction(BaseModel):
    patient_name: str = "Unknown"
    age: Optional[int] = None
    symptoms: str
    existing_conditions: Optional[str] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    detected_language: str = "Unknown"
    transcript: Optional[str] = None
    for_self: bool = False

    @field_validator("age", mode="before")
    @classmethod
    def _age(cls, v):
        if v in (None, "", "null", "Unknown"):
            return None
        try:
            n = int(float(v))
            return n if 0 <= n <= 130 else None
        except (TypeError, ValueError):
            return None

    @field_validator("for_self", mode="before")
    @classmethod
    def _self(cls, v):
        if isinstance(v, bool):
            return v
        return str(v).strip().lower() in ("true", "yes", "1")


# Heuristic fallback when the LLM is unavailable: multi-language cues.
THIRD_PARTY = re.compile(
    r"\b(father|mother|dad|mom|brother|sister|wife|husband|son|daughter|friend|"
    r"uncle|aunt|grandfather|grandmother|neighbou?r|he |she |him |her |his |"
    r"pita|papa|amma|maa|mere (papa|pita|bhai|pati)|meri (maa|behen|patni)|"
    r"unko|unhe|usko|use|uske|inko|nanna|thandri|appa|bhai|behen)\b",
    re.IGNORECASE,
)
FIRST_PERSON = re.compile(
    r"\b(i |i'm|i am|me |my |mujhe|mera|meri|main |mai |naaku|naa |nenu|"
    r"enakku|naan|nanage|nanna |mala|mazha)\b",
    re.IGNORECASE,
)


def heuristic_for_self(text: str) -> bool:
    if not text:
        return False
    if THIRD_PARTY.search(text):
        return False
    return bool(FIRST_PERSON.search(text))


async def extract_from_voice(
    audio_base64: Optional[str],
    mime_type: str,
    transcript: Optional[str],
) -> Dict[str, Any]:
    """Try Gemini audio understanding, then transcript extraction, then heuristics."""
    raw = None
    source = "gemini_audio"

    if audio_base64:
        raw = await generate_json(VOICE_INTAKE_PROMPT, audio_base64, mime_type)

    if raw is None and transcript:
        source = "gemini_text"
        raw = await generate_json(TEXT_INTAKE_PROMPT_TEMPLATE.format(transcript=transcript))

    if raw is not None:
        try:
            return {**VoiceExtraction.model_validate(raw).model_dump(), "source": source}
        except ValidationError as exc:
            logger.warning("Voice extraction failed validation: %s", exc)

    # Last-resort heuristic: keep the flow alive even with no AI available.
    return {
        **VoiceExtraction(
            symptoms=transcript or "Emergency voice call — speech could not be transcribed. Treat as unknown medical emergency.",
            transcript=transcript,
            for_self=heuristic_for_self(transcript or ""),
        ).model_dump(),
        "source": "fallback",
    }
