import logging
from typing import Optional, Tuple

import httpx

from config.settings import settings

logger = logging.getLogger(__name__)


async def geocode(address: str) -> Optional[Tuple[float, float]]:
    """Convert an address to (lat, lon) via Nominatim. Returns None on failure."""
    if not address:
        return None
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
            resp = await client.get(
                f"{settings.nominatim_base_url}/search",
                params={"q": address, "format": "json", "limit": 1},
                headers={"User-Agent": "AAIPS1-hackathon-demo/1.0"},
            )
            resp.raise_for_status()
            results = resp.json()
            if not results:
                return None
            return float(results[0]["lat"]), float(results[0]["lon"])
    except Exception as exc:  # noqa: BLE001
        logger.warning("Geocoding failed for %r: %s", address, exc)
        return None
