"""Routing adapter. OSRM implementation; provider can be swapped here."""
import logging
import math
from typing import Any, Dict, Optional

import httpx

from config.settings import settings

logger = logging.getLogger(__name__)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _fallback_route(lat1: float, lon1: float, lat2: float, lon2: float) -> Dict[str, Any]:
    """Straight-line estimate used if OSRM is unreachable (keeps demo alive)."""
    km = haversine_km(lat1, lon1, lat2, lon2) * 1.4  # road factor
    minutes = km / 40.0 * 60.0 * settings.traffic_multiplier  # 40 km/h urban
    return {
        "distance_km": round(km, 2),
        "duration_min": round(minutes, 1),
        "geometry": {
            "type": "LineString",
            "coordinates": [[lon1, lat1], [lon2, lat2]],
        },
        "label": "Straight-line estimate (routing provider unavailable)",
    }


async def _tomtom_route(lat1: float, lon1: float, lat2: float, lon2: float) -> Optional[Dict[str, Any]]:
    """TomTom Routing API with LIVE traffic. Used when TOMTOM_API_KEY is set."""
    url = (
        f"https://api.tomtom.com/routing/1/calculateRoute/"
        f"{lat1},{lon1}:{lat2},{lon2}/json"
    )
    params = {
        "key": settings.tomtom_api_key,
        "traffic": "true",
        "travelMode": "car",
        "routeType": "fastest",
        "maxAlternatives": "2",
    }
    try:
        async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
            resp = await client.get(url, params=params)
            resp.raise_for_status()
            data = resp.json()
            # guaranteed least-ETA: pick the fastest among returned alternatives
            route = min(data["routes"], key=lambda r: r["summary"]["travelTimeInSeconds"])
            summary = route["summary"]
            coords = [
                [p["longitude"], p["latitude"]]
                for leg in route["legs"]
                for p in leg["points"]
            ]
            return {
                "distance_km": round(summary["lengthInMeters"] / 1000.0, 2),
                "duration_min": round(summary["travelTimeInSeconds"] / 60.0, 1),
                "geometry": {"type": "LineString", "coordinates": coords},
                "label": "Live traffic ETA (TomTom)",
            }
    except Exception as exc:  # noqa: BLE001
        logger.warning("TomTom routing failed, falling back to OSRM: %s", exc)
        return None


async def get_route(lat1: float, lon1: float, lat2: float, lon2: float) -> Optional[Dict[str, Any]]:
    """Routing adapter: TomTom live traffic if key set -> OSRM -> straight-line."""
    if settings.tomtom_api_key:
        route = await _tomtom_route(lat1, lon1, lat2, lon2)
        if route is not None:
            return route
    url = (
        f"{settings.osrm_base_url}/route/v1/driving/"
        f"{lon1},{lat1};{lon2},{lat2}"
    )
    params = {"overview": "full", "geometries": "geojson", "alternatives": "true"}
    for attempt in range(2):
        try:
            async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
                resp = await client.get(url, params=params)
                resp.raise_for_status()
                data = resp.json()
                if data.get("code") != "Ok" or not data.get("routes"):
                    return None
                # guaranteed least-ETA: fastest among returned alternatives
                route = min(data["routes"], key=lambda r: r["duration"])
                return {
                    "distance_km": round(route["distance"] / 1000.0, 2),
                    "duration_min": round(
                        route["duration"] / 60.0 * settings.traffic_multiplier, 1
                    ),
                    "geometry": route["geometry"],
                    "label": "Estimated travel time (OSRM, not live traffic)",
                }
        except Exception as exc:  # noqa: BLE001
            logger.warning("OSRM attempt %s failed: %s", attempt + 1, exc)
    return _fallback_route(lat1, lon1, lat2, lon2)
