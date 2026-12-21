import json

import httpx
import pytest

from telemetry.config import settings
from telemetry.services import ai_coach
from telemetry.services.ai_coach import (
    CoachInsights,
    generate_coach_insights,
    parse_coach_response,
)

SAMPLE_INSIGHTS = {
    "overall_score": 82,
    "summary": "Good pace, but braking too early into Turn 3.",
    "critical_mistakes": [
        {"corner": "Turn 3", "description": "Brakes 15m early", "time_loss": 0.35}
    ],
    "corner_analyses": [
        {
            "name": "Turn 3",
            "time_loss": 0.35,
            "brake_delta_m": -15.0,
            "apex_speed_delta": -4.2,
            "advice": "Carry more speed to the apex.",
        }
    ],
}


def _completion_response(content: str, status_code: int = 200) -> httpx.Response:
    return httpx.Response(status_code, json={"choices": [{"message": {"content": content}}]})


def _mock_client(handler) -> httpx.Client:
    return httpx.Client(transport=httpx.MockTransport(handler))


@pytest.fixture
def llm_settings(monkeypatch):
    monkeypatch.setattr(settings, "llm_api_key", "test-api-key")
    monkeypatch.setattr(settings, "llm_model", "test-model")
    monkeypatch.setattr(settings, "llm_base_url", "https://llm.example.test/v1")
    return settings


@pytest.fixture
def sleep_calls(monkeypatch) -> list[float]:
    calls: list[float] = []
    monkeypatch.setattr(ai_coach, "_sleep", calls.append)
    return calls


def test_parse_plain_json():
    insights = parse_coach_response(json.dumps(SAMPLE_INSIGHTS))

    assert isinstance(insights, CoachInsights)
    assert insights.overall_score == 82.0
    assert insights.summary == SAMPLE_INSIGHTS["summary"]
    assert len(insights.critical_mistakes) == 1
    assert insights.critical_mistakes[0].corner == "Turn 3"
    assert insights.critical_mistakes[0].time_loss == 0.35
    assert insights.corner_analyses[0].name == "Turn 3"
    assert insights.corner_analyses[0].advice == "Carry more speed to the apex."


@pytest.mark.parametrize(
    "raw",
    [
        "```json\n" + json.dumps(SAMPLE_INSIGHTS) + "\n```",
        "```\n" + json.dumps(SAMPLE_INSIGHTS) + "\n```",
        "```JSON\n" + json.dumps(SAMPLE_INSIGHTS) + "\n```",
        "  ```json\n" + json.dumps(SAMPLE_INSIGHTS) + "\n```  ",
        "```json\n" + json.dumps(SAMPLE_INSIGHTS) + "\n```\nHope this helps!",
    ],
)
def test_parse_fenced_json(raw):
    insights = parse_coach_response(raw)

    assert insights.overall_score == 82.0
    assert insights.corner_analyses[0].name == "Turn 3"


def test_parse_fenced_json_without_closing_fence():
    insights = parse_coach_response("```json\n" + json.dumps(SAMPLE_INSIGHTS))

    assert insights.summary == SAMPLE_INSIGHTS["summary"]


def test_parse_invalid_json_raises_value_error():
    with pytest.raises(ValueError, match="invalid JSON"):
        parse_coach_response("{not valid json")


def test_parse_schema_invalid_payload_raises_value_error():
    payload = {"overall_score": "not-a-number", "summary": "Missing required fields"}
    with pytest.raises(ValueError, match="coach schema"):
        parse_coach_response(json.dumps(payload))

    with pytest.raises(ValueError, match="coach schema"):
        parse_coach_response(json.dumps(["not", "an", "object"]))


def test_parse_ignores_extra_fields():
    payload = {
        **SAMPLE_INSIGHTS,
        "unexpected": "ignored",
        "critical_mistakes": [{**SAMPLE_INSIGHTS["critical_mistakes"][0], "confidence": 0.9}],
        "corner_analyses": [{**SAMPLE_INSIGHTS["corner_analyses"][0], "sector": 2}],
    }

    dumped = parse_coach_response(json.dumps(payload)).model_dump()

    assert "unexpected" not in dumped
    assert "confidence" not in dumped["critical_mistakes"][0]
    assert "sector" not in dumped["corner_analyses"][0]


def test_parse_tolerates_missing_or_null_lists():
    minimal = {"overall_score": 90, "summary": "Clean lap."}

    insights = parse_coach_response(json.dumps(minimal))
    assert insights.critical_mistakes == []
    assert insights.corner_analyses == []

    with_nulls = {**minimal, "critical_mistakes": None, "corner_analyses": None}
    insights = parse_coach_response(json.dumps(with_nulls))
    assert insights.critical_mistakes == []
    assert insights.corner_analyses == []


def test_generate_coach_insights_success_adds_model_name(llm_settings, sleep_calls):
    captured: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured.append(request)
        content = "```json\n" + json.dumps(SAMPLE_INSIGHTS) + "\n```"
        return _completion_response(content)

    with _mock_client(handler) as client:
        result = generate_coach_insights(
            track_name="Spa",
            car_name="GT3",
            lap_time=90.0,
            ref_lap_time=89.5,
            corners_data=[{"name": "Turn 3", "time_loss": 0.35}],
            client=client,
        )

    assert result["model_name"] == "test-model"
    assert result["overall_score"] == 82.0
    assert result["summary"] == SAMPLE_INSIGHTS["summary"]
    assert result["critical_mistakes"][0]["description"] == "Brakes 15m early"
    assert result["corner_analyses"][0]["name"] == "Turn 3"
    assert sleep_calls == []

    assert len(captured) == 1
    request = captured[0]
    assert str(request.url) == "https://llm.example.test/v1/chat/completions"
    assert request.headers["Authorization"] == "Bearer test-api-key"
    body = json.loads(request.content)
    assert body["model"] == "test-model"
    assert body["response_format"] == {"type": "json_object"}
    user_payload = json.loads(body["messages"][1]["content"].split("\n", 1)[1])
    assert user_payload["track"] == "Spa"
    assert user_payload["car"] == "GT3"
    assert user_payload["time_delta_total"] == 0.5


def test_generate_coach_insights_creates_default_client(llm_settings, sleep_calls, monkeypatch):
    transport_client = _mock_client(
        lambda request: _completion_response(json.dumps(SAMPLE_INSIGHTS))
    )
    created: dict[str, object] = {}

    def fake_client(*, timeout: float) -> httpx.Client:
        created["timeout"] = timeout
        return transport_client

    monkeypatch.setattr(ai_coach.httpx, "Client", fake_client)

    result = generate_coach_insights("Spa", "GT3", 90.0, 89.5, [])

    assert created["timeout"] == 20.0
    assert result["model_name"] == "test-model"
    assert sleep_calls == []


@pytest.mark.parametrize("transient_status", [429, 500, 503])
def test_generate_coach_insights_retries_then_succeeds(llm_settings, sleep_calls, transient_status):
    attempts = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        if attempts["count"] == 1:
            return httpx.Response(transient_status, text="upstream glitch")
        return _completion_response(json.dumps(SAMPLE_INSIGHTS))

    with _mock_client(handler) as client:
        result = generate_coach_insights("Spa", "GT3", 90.0, 89.5, [], client=client)

    assert result["overall_score"] == 82.0
    assert result["model_name"] == "test-model"
    assert attempts["count"] == 2
    assert sleep_calls == [1.0]


def test_generate_coach_insights_persistent_error_raises_without_body(llm_settings, sleep_calls):
    attempts = {"count": 0}
    secret_body = "internal provider body with sensitive details"

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        return httpx.Response(503, text=secret_body)

    with _mock_client(handler) as client, pytest.raises(RuntimeError) as exc_info:
        generate_coach_insights("Spa", "GT3", 90.0, 89.5, [], client=client)

    assert "503" in str(exc_info.value)
    assert secret_body not in str(exc_info.value)
    assert attempts["count"] == 3
    assert sleep_calls == [1.0, 2.0]


def test_generate_coach_insights_does_not_retry_client_errors(llm_settings, sleep_calls):
    attempts = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        return httpx.Response(400, text="bad request body")

    with _mock_client(handler) as client, pytest.raises(RuntimeError, match="400") as exc_info:
        generate_coach_insights("Spa", "GT3", 90.0, 89.5, [], client=client)

    assert "bad request body" not in str(exc_info.value)
    assert attempts["count"] == 1
    assert sleep_calls == []


def test_generate_coach_insights_retries_transport_errors(llm_settings, sleep_calls):
    attempts = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise httpx.ReadTimeout("timed out", request=request)
        return _completion_response(json.dumps(SAMPLE_INSIGHTS))

    with _mock_client(handler) as client:
        result = generate_coach_insights("Spa", "GT3", 90.0, 89.5, [], client=client)

    assert result["model_name"] == "test-model"
    assert attempts["count"] == 2
    assert sleep_calls == [1.0]


def test_generate_coach_insights_persistent_transport_error_raises(llm_settings, sleep_calls):
    attempts = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        raise httpx.ConnectError("connection refused", request=request)

    with (
        _mock_client(handler) as client,
        pytest.raises(RuntimeError, match="LLM API request failed"),
    ):
        generate_coach_insights("Spa", "GT3", 90.0, 89.5, [], client=client)

    assert attempts["count"] == 3
    assert sleep_calls == [1.0, 2.0]


@pytest.mark.parametrize(
    "response_body",
    [
        {"choices": []},
        {"choices": [{"message": {"content": None}}]},
    ],
)
def test_generate_coach_insights_rejects_malformed_provider_payload(
    llm_settings, sleep_calls, response_body
):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=response_body)

    with (
        _mock_client(handler) as client,
        pytest.raises(RuntimeError, match="unexpected completion payload"),
    ):
        generate_coach_insights("Spa", "GT3", 90.0, 89.5, [], client=client)


def test_sleep_delegates_to_time_sleep(monkeypatch):
    recorded: list[float] = []
    monkeypatch.setattr(ai_coach.time, "sleep", recorded.append)

    ai_coach._sleep(0.25)

    assert recorded == [0.25]


def test_generate_coach_insights_rejects_invalid_coach_json(llm_settings, sleep_calls):
    def handler(request: httpx.Request) -> httpx.Response:
        return _completion_response("not json at all")

    with (
        _mock_client(handler) as client,
        pytest.raises(RuntimeError, match="unparseable coach response"),
    ):
        generate_coach_insights("Spa", "GT3", 90.0, 89.5, [], client=client)


@pytest.mark.parametrize("api_key", [None, "", "   "])
def test_generate_coach_insights_requires_api_key(monkeypatch, api_key, sleep_calls):
    monkeypatch.setattr(settings, "llm_api_key", api_key)

    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("network should not be called without an API key")

    with (
        _mock_client(handler) as client,
        pytest.raises(RuntimeError, match="LLM_API_KEY"),
    ):
        generate_coach_insights("Spa", "GT3", 90.0, 89.5, [], client=client)

    assert sleep_calls == []
