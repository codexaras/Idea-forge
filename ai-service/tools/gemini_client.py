import json
import logging
from typing import Any, Dict, List, Optional

import httpx

from config.settings import settings

logger = logging.getLogger(__name__)

GEMINI_URL = (
    "https://generativelanguage.googleapis.com/v1beta/models/"
    "{model}:generateContent"
)


async def generate_json(
    prompt: str,
    audio_base64: Optional[str] = None,
    audio_mime_type: str = "audio/webm",
) -> Optional[Dict[str, Any]]:
    """Call Gemini (text, optionally with inline audio) and return parsed JSON.

    Retries once. Never raises — returns None on any failure.
    """
    if not settings.gemini_api_key or settings.gemini_api_key == "replace_me":
        return None

    parts: List[Dict[str, Any]] = [{"text": prompt}]
    if audio_base64:
        parts.append({"inline_data": {"mime_type": audio_mime_type, "data": audio_base64}})

    url = GEMINI_URL.format(model=settings.gemini_model)
    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.1,
        },
    }
    headers = {"x-goog-api-key": settings.gemini_api_key}
    timeout = settings.request_timeout_seconds * (3 if audio_base64 else 1)

    for attempt in range(2):
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                resp = await client.post(url, json=payload, headers=headers)
                resp.raise_for_status()
                data = resp.json()
                text = data["candidates"][0]["content"]["parts"][0]["text"]
                text = text.strip().removeprefix("```json").removesuffix("```").strip()
                return json.loads(text)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Gemini attempt %s failed: %s", attempt + 1, exc)
    return None
