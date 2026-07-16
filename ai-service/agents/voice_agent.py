"""Voice intake agent: any-language audio -> structured emergency fields."""
import logging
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
        ).model_dump(),
        "source": "fallback",
    }
