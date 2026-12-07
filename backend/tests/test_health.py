from fastapi.testclient import TestClient

from app.main import app


def test_health_reports_backend_and_provider_configuration() -> None:
    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["providers"]["ocr"] == "rapidocr"
    assert payload["providers"]["llm"] in {"google-gemini", "not_configured"}


def test_health_allows_only_local_frontend_origins() -> None:
    with TestClient(app) as client:
        local_response = client.get(
            "/api/health",
            headers={"Origin": "http://localhost:5173"},
        )
        remote_response = client.get(
            "/api/health",
            headers={"Origin": "https://example.com"},
        )

    assert local_response.headers["access-control-allow-origin"] == (
        "http://localhost:5173"
    )
    assert "access-control-allow-origin" not in remote_response.headers
