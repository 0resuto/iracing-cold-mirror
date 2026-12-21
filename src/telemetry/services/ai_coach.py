import json
import logging
import re
import time
from typing import Any

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from telemetry.config import settings

logger = logging.getLogger(__name__)

MAX_RETRIES = 2
_FENCE_RE = re.compile(r"^```[A-Za-z0-9_+-]*\s*(.*?)\s*```$", re.DOTALL)


def _sleep(seconds: float) -> None:
    """Indirection over ``time.sleep`` so tests can avoid real waits."""
    time.sleep(seconds)


class CriticalMistake(BaseModel):
    model_config = ConfigDict(extra="ignore")

    corner: str
    description: str
    time_loss: float


class CornerAnalysis(BaseModel):
    model_config = ConfigDict(extra="ignore")

    name: str
    time_loss: float
    brake_delta_m: float
    apex_speed_delta: float
    advice: str


class CoachInsights(BaseModel):
    model_config = ConfigDict(extra="ignore")

    overall_score: float
    summary: str
    critical_mistakes: list[CriticalMistake] = Field(default_factory=list)
    corner_analyses: list[CornerAnalysis] = Field(default_factory=list)

    @field_validator("critical_mistakes", "corner_analyses", mode="before")
    @classmethod
    def _none_as_empty_list(cls, value: object) -> object:
        return [] if value is None else value


def _strip_code_fences(raw_text: str) -> str:
    """Extract the JSON payload from an optional markdown code fence."""
    text = raw_text.strip()
    if not text.startswith("```"):
        return text

    match = _FENCE_RE.match(text)
    if match:
        return match.group(1).strip()

    # Unterminated or trailing-prose fence: drop the opening fence and anything after the last ```
    text = re.sub(r"^```[A-Za-z0-9_+-]*\s*", "", text)
    if "```" in text:
        text = text[: text.rfind("```")]
    return text.strip()


def parse_coach_response(raw_text: str) -> CoachInsights:
    """Strip optional markdown fences, then parse and validate the LLM JSON payload."""
    text = _strip_code_fences(raw_text)
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValueError(f"LLM returned invalid JSON: {exc}") from exc

    try:
        return CoachInsights.model_validate(payload)
    except ValidationError as exc:
        raise ValueError(f"LLM response does not match coach schema: {exc}") from exc


def _is_retryable_status(status_code: int) -> bool:
    return status_code == 429 or 500 <= status_code < 600


def _post_with_retries(
    client: httpx.Client,
    endpoint_url: str,
    payload: dict[str, Any],
    headers: dict[str, str],
) -> httpx.Response:
    attempts = MAX_RETRIES + 1
    for attempt in range(attempts):
        try:
            response = client.post(endpoint_url, json=payload, headers=headers)
        except httpx.TransportError as exc:
            logger.warning(
                "LLM API request failed (attempt %d/%d): %s",
                attempt + 1,
                attempts,
                exc,
            )
            if attempt >= MAX_RETRIES:
                raise RuntimeError(f"LLM API request failed after {attempts} attempts") from exc
            _sleep(2.0**attempt)
            continue

        if response.status_code == 200:
            return response

        logger.error(
            "LLM API request failed: %s - %s",
            response.status_code,
            response.text[:200],
        )
        if _is_retryable_status(response.status_code) and attempt < MAX_RETRIES:
            _sleep(2.0**attempt)
            continue
        raise RuntimeError(f"LLM API returned status {response.status_code}")

    raise RuntimeError(f"LLM API request failed after {attempts} attempts")  # pragma: no cover


def generate_coach_insights(
    track_name: str,
    car_name: str,
    lap_time: float,
    ref_lap_time: float,
    corners_data: list[dict],
    client: httpx.Client | None = None,
) -> dict:
    """
    Sends synthesized physics telemetry metrics to LLM via OpenAI-compatible endpoint
    and returns structured race engineer feedback.
    """
    if not settings.llm_api_key or not settings.llm_api_key.strip():
        raise RuntimeError("LLM_API_KEY is not configured in .env")

    system_prompt = (
        "You are an elite GT3 / Formula Race Engineer and Telemetry Data Coach. "
        "Analyze driver telemetry data against the reference lap. "
        "Be concise, technical, and actionable. Focus on braking markers, apex speeds, and throttle pickup. "
        "Return strictly valid JSON matching this schema:\n"
        "{\n"
        '  "overall_score": number (0-100),\n'
        '  "summary": string (1-2 sentences),\n'
        '  "critical_mistakes": [{"corner": string, "description": string, "time_loss": number}],\n'
        '  "corner_analyses": [{"name": string, "time_loss": number, "brake_delta_m": number, "apex_speed_delta": number, "advice": string}]\n'
        "}"
    )

    user_content = json.dumps(
        {
            "track": track_name,
            "car": car_name,
            "lap_time": lap_time,
            "reference_lap_time": ref_lap_time,
            "time_delta_total": round(lap_time - ref_lap_time, 2),
            "corners": corners_data,
        }
    )

    endpoint_url = f"{settings.llm_base_url.rstrip('/')}/chat/completions"

    payload = {
        "model": settings.llm_model,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": f"Lap comparison data:\n{user_content}"},
        ],
        "temperature": 0.2,
    }

    headers = {
        "Authorization": f"Bearer {settings.llm_api_key}",
        "Content-Type": "application/json",
    }

    if client is None:
        with httpx.Client(timeout=20.0) as http_client:
            response = _post_with_retries(http_client, endpoint_url, payload, headers)
    else:
        response = _post_with_retries(client, endpoint_url, payload, headers)

    try:
        data = response.json()
        raw_text = data["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise RuntimeError("LLM API returned an unexpected completion payload") from exc

    if not isinstance(raw_text, str):
        raise RuntimeError("LLM API returned an unexpected completion payload")

    try:
        insights = parse_coach_response(raw_text)
    except ValueError as exc:
        logger.error("Failed to parse LLM coach response: %s", exc)
        raise RuntimeError("LLM API returned an unparseable coach response") from exc

    result = insights.model_dump()
    result["model_name"] = settings.llm_model
    return result
