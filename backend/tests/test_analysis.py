import base64
from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image
import pytest

from app.main import app
from app.schemas.questions import PracticeAnalysisResponse


PRACTICE_ANALYSIS = PracticeAnalysisResponse(
    question_type="numerical",
    question_summary="Add 12 and 8.",
    practice_answer="20",
    explanation=["Add the two numbers: 12 + 8 = 20."],
    confidence=0.98,
    uncertainties=[],
    needs_user_review=False,
)


class StubLLMProvider:
    is_available = True

    def __init__(self) -> None:
        self.calls: list[str] = []
        self.images: list[tuple[bytes | None, str | None]] = []

    async def analyze(
        self,
        question_text: str,
        image_data: bytes | None = None,
        image_media_type: str | None = None,
    ) -> PracticeAnalysisResponse:
        self.calls.append(question_text)
        self.images.append((image_data, image_media_type))
        return PRACTICE_ANALYSIS


def create_png_base64() -> str:
    image_buffer = BytesIO()
    Image.new("RGB", (2, 2), color="white").save(image_buffer, format="PNG")
    return base64.b64encode(image_buffer.getvalue()).decode("ascii")


def test_practice_question_uses_provider_and_returns_analysis(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = StubLLMProvider()
    monkeypatch.setattr("app.main.llm_provider", provider)

    with TestClient(app) as client:
        response = client.post(
            "/api/questions/analyze",
            json={
                "text": "  12 + 8 = ?  ",
                "assessment_context": "practice",
                "text_reviewed": True,
                "provider_consent": True,
            },
        )

    assert response.status_code == 200
    assert response.json() == PRACTICE_ANALYSIS.model_dump()
    assert provider.calls == ["12 + 8 = ?"]
    assert provider.images == [(None, None)]


def test_practice_analysis_sends_consented_image_to_provider(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = StubLLMProvider()
    monkeypatch.setattr("app.main.llm_provider", provider)

    image_data = base64.b64decode(create_png_base64())
    with TestClient(app) as client:
        response = client.post(
            "/api/questions/analyze",
            json={
                "text": "Identify the shape.",
                "assessment_context": "practice",
                "text_reviewed": True,
                "provider_consent": True,
                "image_base64": base64.b64encode(image_data).decode("ascii"),
                "image_media_type": "image/png",
            },
        )

    assert response.status_code == 200
    assert provider.images == [(image_data, "image/png")]


def test_practice_analysis_can_use_image_when_ocr_found_no_text(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = StubLLMProvider()
    monkeypatch.setattr("app.main.llm_provider", provider)

    image_data = base64.b64decode(create_png_base64())
    with TestClient(app) as client:
        response = client.post(
            "/api/questions/analyze",
            json={
                "assessment_context": "practice",
                "provider_consent": True,
                "image_base64": base64.b64encode(image_data).decode("ascii"),
                "image_media_type": "image/png",
            },
        )

    assert response.status_code == 200
    assert provider.calls == [""]
    assert provider.images == [(image_data, "image/png")]


def test_practice_analysis_rejects_invalid_image_before_provider_call(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = StubLLMProvider()
    monkeypatch.setattr("app.main.llm_provider", provider)

    with TestClient(app) as client:
        response = client.post(
            "/api/questions/analyze",
            json={
                "text": "Identify the shape.",
                "assessment_context": "practice",
                "text_reviewed": True,
                "provider_consent": True,
                "image_base64": "not-base64!",
                "image_media_type": "image/png",
            },
        )

    assert response.status_code == 422
    assert provider.calls == []


def test_practice_analysis_accepts_explicit_automatic_ocr_approval(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = StubLLMProvider()
    monkeypatch.setattr("app.main.llm_provider", provider)

    with TestClient(app) as client:
        response = client.post(
            "/api/questions/analyze",
            json={
                "text": "12 + 8 = ?",
                "assessment_context": "practice",
                "provider_consent": True,
                "auto_ocr_approved": True,
            },
        )

    assert response.status_code == 200
    assert response.json() == PRACTICE_ANALYSIS.model_dump()
    assert provider.calls == ["12 + 8 = ?"]


def test_active_assessment_is_refused_without_calling_provider(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = StubLLMProvider()
    monkeypatch.setattr("app.main.llm_provider", provider)

    with TestClient(app) as client:
        response = client.post(
            "/api/questions/analyze",
            json={
                "text": "Question from my current exam",
                "assessment_context": "active_assessment",
            },
        )

    body = response.json()
    assert response.status_code == 200
    assert body["practice_answer"].startswith("Saya tidak dapat menjawab")
    assert body["explanation"]
    assert body["needs_user_review"] is True
    assert provider.calls == []


def test_practice_analysis_reports_missing_provider(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    provider = StubLLMProvider()
    provider.is_available = False
    monkeypatch.setattr("app.main.llm_provider", provider)

    with TestClient(app) as client:
        response = client.post(
            "/api/questions/analyze",
            json={
                "text": "12 + 8 = ?",
                "assessment_context": "practice",
                "text_reviewed": True,
                "provider_consent": True,
            },
        )

    assert response.status_code == 503
    assert "GOOGLE_API_KEY" in response.json()["detail"]


@pytest.mark.parametrize(
    ("text_reviewed", "provider_consent", "auto_ocr_approved", "status_code"),
    [
        (False, True, False, 400),
        (True, False, False, 403),
        (False, False, True, 403),
    ],
)
def test_practice_analysis_requires_review_and_provider_consent(
    monkeypatch: pytest.MonkeyPatch,
    text_reviewed: bool,
    provider_consent: bool,
    auto_ocr_approved: bool,
    status_code: int,
) -> None:
    provider = StubLLMProvider()
    monkeypatch.setattr("app.main.llm_provider", provider)

    with TestClient(app) as client:
        response = client.post(
            "/api/questions/analyze",
            json={
                "text": "12 + 8 = ?",
                "assessment_context": "practice",
                "text_reviewed": text_reviewed,
                "provider_consent": provider_consent,
                "auto_ocr_approved": auto_ocr_approved,
            },
        )

    assert response.status_code == status_code
    assert provider.calls == []


@pytest.mark.parametrize(
    ("text", "assessment_context"),
    [
        ("   ", "practice"),
        ("12 + 8 = ?", "unknown"),
    ],
)
def test_analysis_rejects_invalid_request(
    text: str,
    assessment_context: str,
) -> None:
    with TestClient(app) as client:
        response = client.post(
            "/api/questions/analyze",
            json={
                "text": text,
                "assessment_context": assessment_context,
            },
        )

    assert response.status_code == 422
