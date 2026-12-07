from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
import pytest

from app.main import app
from app.services.image_validation import MAX_IMAGE_BYTES
from app.services.ocr import OCRResult


def create_png(width: int = 640, height: int = 200) -> bytes:
    image = Image.new("RGB", (width, height), "white")
    ImageDraw.Draw(image).text((20, 40), "Practice question: 1 + 1 = ?", fill="black")
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


class StubOCRProvider:
    name = "test-ocr"
    is_available = True

    def __init__(self, result: OCRResult) -> None:
        self.result = result

    def extract(self, image: Image.Image) -> OCRResult:
        assert image.mode == "RGB"
        return self.result


def post_image(
    content: bytes,
    filename: str = "question.png",
    content_type: str = "image/png",
):
    with TestClient(app) as client:
        return client.post(
            "/api/questions/extract",
            files={"file": (filename, content, content_type)},
        )


def test_extract_returns_text_confidence_and_preview_metadata(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        "app.main.ocr_provider",
        StubOCRProvider(OCRResult("Practice question: 1 + 1 = ?", 0.94)),
    )

    response = post_image(create_png())

    assert response.status_code == 200
    assert response.json() == {
        "text": "Practice question: 1 + 1 = ?",
        "confidence": 0.94,
        "needs_user_review": False,
        "uncertainties": [],
        "preview": {
            "width": 640,
            "height": 200,
            "size_bytes": len(create_png()),
            "media_type": "image/png",
        },
    }


@pytest.mark.parametrize(
    ("result", "expected_uncertainty"),
    [
        (
            OCRResult("Unclear line", 0.4),
            "Keyakinan OCR rendah. Periksa atau koreksi teksnya.",
        ),
        (
            OCRResult("", 0.0),
            "Tidak ada teks yang terbaca. Periksa atau masukkan teksnya.",
        ),
    ],
)
def test_uncertain_or_empty_ocr_requires_user_review(
    monkeypatch: pytest.MonkeyPatch,
    result: OCRResult,
    expected_uncertainty: str,
) -> None:
    monkeypatch.setattr("app.main.ocr_provider", StubOCRProvider(result))

    response = post_image(create_png())

    assert response.status_code == 200
    assert response.json()["needs_user_review"] is True
    assert response.json()["uncertainties"] == [expected_uncertainty]


@pytest.mark.parametrize(
    ("filename", "content_type", "content", "status_code"),
    [
        ("question.gif", "image/gif", b"gif", 415),
        ("question.png", "image/jpeg", b"not an image", 415),
        ("question.png", "image/png", b"not an image", 422),
    ],
)
def test_extract_rejects_unsupported_or_invalid_uploads(
    filename: str,
    content_type: str,
    content: bytes,
    status_code: int,
) -> None:
    response = post_image(content, filename, content_type)

    assert response.status_code == status_code


def test_extract_rejects_oversized_upload() -> None:
    content = b"x" * (MAX_IMAGE_BYTES + 1)

    response = post_image(content)

    assert response.status_code == 413


def test_extract_rejects_image_dimensions_over_limit() -> None:
    oversized_dimensions = create_png(width=10_001, height=1)

    response = post_image(oversized_dimensions)

    assert response.status_code == 422
    assert "dimensi" in response.json()["detail"].lower()


def test_extract_rejects_total_pixel_count_over_limit() -> None:
    image = Image.new("1", (7_000, 6_000), 1)
    output = BytesIO()
    image.save(output, format="PNG")

    response = post_image(output.getvalue())

    assert response.status_code == 422
    assert "40 megapiksel" in response.json()["detail"]


def test_extract_allows_only_local_cors_origins_for_post() -> None:
    with TestClient(app) as client:
        response = client.options(
            "/api/questions/extract",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
            },
        )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == (
        "http://localhost:5173"
    )
    assert "POST" in response.headers["access-control-allow-methods"]
