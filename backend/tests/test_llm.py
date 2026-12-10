import asyncio
import base64
import json

import httpx
import pytest

from app.config import LLMSettings
from app.services.llm import (
    AnthropicLLMProvider,
    GoogleGeminiLLMProvider,
    LLMProviderError,
    OpenAICompatibleLLMProvider,
    create_llm_provider,
)


VALID_ANALYSIS = {
    "question_type": "numerical",
    "question_summary": "Add 12 and 8.",
    "practice_answer": "20",
    "explanation": ["Add 12 and 8 to get 20."],
    "confidence": 0.98,
    "uncertainties": [],
    "needs_user_review": False,
}


def create_provider(
    handler: httpx.MockTransport,
) -> GoogleGeminiLLMProvider:
    return GoogleGeminiLLMProvider(
        settings=LLMSettings(
            api_key="unit-test-key",
            model="gemini-test",
        ),
        transport=handler,
    )


def test_provider_sends_text_and_validates_json_contract() -> None:
    observed: dict[str, object] = {}

    def handle(request: httpx.Request) -> httpx.Response:
        observed["api_key"] = request.headers["x-goog-api-key"]
        observed["url"] = str(request.url)
        payload = json.loads(request.content)
        observed["payload"] = payload
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": json.dumps(VALID_ANALYSIS)}],
                        },
                    },
                ],
            },
        )

    provider = create_provider(httpx.MockTransport(handle))

    result = asyncio.run(provider.analyze("12 + 8 = ?"))

    assert result.model_dump() == VALID_ANALYSIS
    assert observed["api_key"] == "unit-test-key"
    assert observed["url"] == (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        "gemini-test:generateContent"
    )
    payload = observed["payload"]
    assert isinstance(payload, dict)
    user_message = payload["contents"][0]["parts"][0]["text"]
    assert json.loads(user_message) == {"question_text": "12 + 8 = ?"}
    assert payload["generationConfig"]["responseMimeType"] == "application/json"
    assert len(payload["contents"][0]["parts"]) == 1
    system_instruction = payload["systemInstruction"]["parts"][0]["text"].lower()
    assert "gunakan bahasa indonesia" in system_instruction
    assert "jika gambar disertakan" in system_instruction
    assert "langsung membaca, menganalisis, dan menjawab soal" in system_instruction
    assert "jangan menyelesaikannya" not in system_instruction


def test_provider_sends_image_as_gemini_inline_data() -> None:
    observed: dict[str, object] = {}

    def handle(request: httpx.Request) -> httpx.Response:
        observed["payload"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": json.dumps(VALID_ANALYSIS)}],
                        },
                    },
                ],
            },
        )

    provider = create_provider(httpx.MockTransport(handle))
    image_data = b"example-image-bytes"

    result = asyncio.run(
        provider.analyze("What shape is shown?", image_data, "image/png"),
    )

    assert result.model_dump() == VALID_ANALYSIS
    payload = observed["payload"]
    assert isinstance(payload, dict)
    image_part = payload["contents"][0]["parts"][1]["inlineData"]
    assert image_part == {
        "mimeType": "image/png",
        "data": base64.b64encode(image_data).decode("ascii"),
    }


def test_provider_rejects_output_outside_response_schema() -> None:
    invalid_analysis = {**VALID_ANALYSIS, "confidence": 2.0}
    transport = httpx.MockTransport(
        lambda request: httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": json.dumps(invalid_analysis)}],
                        },
                    },
                ],
            },
        ),
    )
    provider = create_provider(transport)

    with pytest.raises(LLMProviderError, match="skema yang diperlukan"):
        asyncio.run(provider.analyze("12 + 8 = ?"))


def test_provider_surfaces_http_failures_without_response_body() -> None:
    transport = httpx.MockTransport(
        lambda request: httpx.Response(429, text="sensitive provider details"),
    )
    provider = create_provider(transport)

    with pytest.raises(LLMProviderError, match="HTTP 429") as error:
        asyncio.run(provider.analyze("12 + 8 = ?"))

    assert "sensitive provider details" not in str(error.value)


def test_provider_explains_temporary_gemini_unavailability() -> None:
    transport = httpx.MockTransport(
        lambda request: httpx.Response(503, text="provider details"),
    )
    provider = create_provider(transport)

    with pytest.raises(
        LLMProviderError,
        match="sementara tidak tersedia.*HTTP 503",
    ):
        asyncio.run(provider.analyze("12 + 8 = ?"))


def test_provider_explains_unavailable_gemini_model() -> None:
    transport = httpx.MockTransport(
        lambda request: httpx.Response(404, text="provider details"),
    )
    provider = create_provider(transport)

    with pytest.raises(LLMProviderError, match="gemini-test.*GOOGLE_MODEL"):
        asyncio.run(provider.analyze("12 + 8 = ?"))


def test_openai_compatible_provider_sends_image_and_parses_json() -> None:
    observed: dict[str, object] = {}

    def handle(request: httpx.Request) -> httpx.Response:
        observed["auth"] = request.headers["authorization"]
        observed["url"] = str(request.url)
        observed["payload"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(VALID_ANALYSIS),
                        },
                    },
                ],
            },
        )

    provider = create_llm_provider(
        settings=LLMSettings(
            api_key="groq-test-key",
            model="meta-llama/llama-4-scout-17b-16e-instruct",
            provider="groq",
        ),
        transport=httpx.MockTransport(handle),
    )
    assert isinstance(provider, OpenAICompatibleLLMProvider)

    result = asyncio.run(
        provider.analyze("What is 12 + 8?", b"png-bytes", "image/png"),
    )

    assert result.model_dump() == VALID_ANALYSIS
    assert observed["auth"] == "Bearer groq-test-key"
    assert observed["url"] == "https://api.groq.com/openai/v1/chat/completions"
    payload = observed["payload"]
    assert isinstance(payload, dict)
    assert payload["model"] == "meta-llama/llama-4-scout-17b-16e-instruct"
    user_parts = payload["messages"][1]["content"]
    assert user_parts[1]["type"] == "image_url"
    assert user_parts[1]["image_url"]["url"].startswith("data:image/png;base64,")


def test_anthropic_provider_sends_image_and_parses_json() -> None:
    observed: dict[str, object] = {}

    def handle(request: httpx.Request) -> httpx.Response:
        observed["api_key"] = request.headers["x-api-key"]
        observed["url"] = str(request.url)
        observed["payload"] = json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "content": [
                    {
                        "type": "text",
                        "text": json.dumps(VALID_ANALYSIS),
                    },
                ],
            },
        )

    provider = create_llm_provider(
        settings=LLMSettings(
            api_key="anthropic-test-key",
            model="claude-3-5-haiku-latest",
            provider="anthropic",
        ),
        transport=httpx.MockTransport(handle),
    )
    assert isinstance(provider, AnthropicLLMProvider)

    result = asyncio.run(
        provider.analyze("What is 12 + 8?", b"png-bytes", "image/png"),
    )

    assert result.model_dump() == VALID_ANALYSIS
    assert observed["api_key"] == "anthropic-test-key"
    assert observed["url"] == "https://api.anthropic.com/v1/messages"
    payload = observed["payload"]
    assert isinstance(payload, dict)
    assert payload["model"] == "claude-3-5-haiku-latest"
    user_parts = payload["messages"][0]["content"]
    assert user_parts[1]["type"] == "image"
    assert user_parts[1]["source"]["media_type"] == "image/png"
