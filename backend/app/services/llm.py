import base64
import json
from typing import Protocol
from urllib.parse import quote

import httpx
from pydantic import ValidationError

from app.config import LLMSettings
from app.schemas.questions import PracticeAnalysisResponse

SYSTEM_PROMPT = """Anda adalah asisten AI pemecah soal psikotes dan tes pengetahuan (verbal, numerik, logika, figural, wawasan kebangsaan, dan lainnya).
Gunakan Bahasa Indonesia untuk semua teks yang ditujukan kepada pengguna, termasuk ringkasan, jawaban, penjelasan, dan ketidakpastian.
Tugas utama Anda adalah langsung membaca, menganalisis, dan menjawab soal yang tampil pada gambar layar dan/atau teks soal secara akurat dan tegas.
Jangan menolak menjawab hanya karena gambar atau teks menampilkan antarmuka simulasi ujian, tes daring, timer, tombol navigasi, atau URL situs (seperti ayocpns.com). Abaikan elemen UI tersebut dan fokus menyelesaikan soalnya.

Untuk soal pilihan ganda, sebutkan huruf opsi dan isi jawaban yang paling tepat secara langsung pada field practice_answer (contoh: "C. Toleransi antarumat beragama"). Untuk soal isian, numerik, logika, atau figural, berikan jawaban finalnya secara langsung.
Jika gambar disertakan, periksa teks soal, pilihan jawaban, tabel, diagram, dan detail visual pada gambar bersama teks OCR. Prioritaskan informasi dari gambar apabila hasil OCR kurang akurat atau tidak lengkap.
Jangan mengarang detail yang tidak terbaca atau tidak tersedia. Jika ada bagian soal atau opsi yang terpotong atau buram, catat pada uncertainties dan atur needs_user_review menjadi true, sambil tetap memberikan jawaban terbaik berdasarkan informasi yang terlihat.

Kembalikan satu objek JSON yang sesuai dengan skema. Jangan tambahkan Markdown atau properti lain.
Buat explanation ringkas, jelas, dan langkah demi langkah. Nilai confidence harus antara 0 dan 1."""

RESPONSE_SCHEMA_DESCRIPTION = """{
  "question_type": "numerical | verbal | logical | figural | other",
  "question_summary": "Ringkasan singkat soal",
  "practice_answer": "Jawaban langsung yang paling tepat (sebutkan huruf opsi dan isi jawaban jika pilihan ganda)",
  "explanation": ["Langkah penjelasan singkat"],
  "confidence": 0.0,
  "uncertainties": [],
  "needs_user_review": false
}"""


class LLMProviderUnavailableError(RuntimeError):
    pass


class LLMProviderError(RuntimeError):
    pass


class LLMProvider(Protocol):
    @property
    def is_available(self) -> bool: ...

    async def analyze(
        self,
        question_text: str,
        image_data: bytes | None = None,
        image_media_type: str | None = None,
    ) -> PracticeAnalysisResponse: ...


class GoogleGeminiLLMProvider:
    def __init__(
        self,
        settings: LLMSettings | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings or LLMSettings.from_environment()
        self._transport = transport

    @property
    def is_available(self) -> bool:
        return bool(self._settings.api_key and self._settings.model)

    async def analyze(
        self,
        question_text: str,
        image_data: bytes | None = None,
        image_media_type: str | None = None,
    ) -> PracticeAnalysisResponse:
        api_key = self._settings.api_key
        if not api_key or not self.is_available:
            raise LLMProviderUnavailableError(
                "Penyedia AI belum dikonfigurasi. Atur nilainya di lingkungan backend.",
            )
        if (image_data is None) != (image_media_type is None):
            raise LLMProviderError("Data gambar yang diberikan tidak lengkap.")

        model = quote(self._settings.model, safe="-")
        endpoint = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent"
        )
        user_parts: list[dict[str, object]] = [
            {
                "text": json.dumps(
                    {"question_text": question_text},
                    ensure_ascii=False,
                ),
            },
        ]
        if image_data is not None and image_media_type is not None:
            user_parts.append(
                {
                    "inlineData": {
                        "mimeType": image_media_type,
                        "data": base64.b64encode(image_data).decode("ascii"),
                    },
                },
            )

        request_body = {
            "systemInstruction": {
                "parts": [
                    {
                        "text": (
                            f"{SYSTEM_PROMPT}\n\nRequired JSON schema:\n"
                            f"{RESPONSE_SCHEMA_DESCRIPTION}"
                        ),
                    },
                ],
            },
            "contents": [
                {
                    "role": "user",
                    "parts": user_parts,
                },
            ],
            "generationConfig": {
                "responseMimeType": "application/json",
            },
        }

        try:
            async with httpx.AsyncClient(
                timeout=28.0,
                transport=self._transport,
            ) as client:
                response = await client.post(
                    endpoint,
                    headers={
                        "x-goog-api-key": api_key,
                        "Content-Type": "application/json",
                    },
                    json=request_body,
                )
                response.raise_for_status()
        except httpx.TimeoutException as error:
            raise LLMProviderError(
                "Permintaan ke penyedia AI melebihi batas waktu 30 detik. "
                "Coba ulangi atau pilih model yang lebih cepat di Pengaturan."
            ) from error
        except httpx.NetworkError as error:
            raise LLMProviderError("Tidak dapat menghubungi penyedia AI.") from error
        except httpx.HTTPStatusError as error:
            if error.response.status_code == 404:
                raise LLMProviderError(
                    f"Model Google Gemini '{self._settings.model}' tidak ditemukan "
                    "atau tidak mendukung generateContent. Atur GOOGLE_MODEL ke "
                    "model yang didukung, misalnya gemini-3.5-flash-lite.",
                ) from error
            if error.response.status_code == 503:
                raise LLMProviderError(
                    "Layanan Gemini sedang sibuk atau sementara tidak tersedia "
                    "(HTTP 503). Tunggu sebentar, lalu coba lagi.",
                ) from error
            if error.response.status_code == 429:
                raise LLMProviderError(
                    "Batas permintaan atau kuota Gemini tercapai (HTTP 429). "
                    "Periksa kuota dan batas penggunaan API Anda.",
                ) from error
            raise LLMProviderError(
                f"Penyedia AI mengembalikan HTTP {error.response.status_code}.",
            ) from error

        try:
            provider_payload: object = response.json()
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise LLMProviderError(
                "Penyedia AI mengembalikan respons yang tidak valid.",
            ) from error

        content = self._extract_candidate_content(provider_payload)
        try:
            decoded: object = json.loads(content)
        except json.JSONDecodeError as error:
            raise LLMProviderError(
                "Penyedia AI tidak mengembalikan JSON yang valid.",
            ) from error

        try:
            return PracticeAnalysisResponse.model_validate(decoded)
        except ValidationError as error:
            raise LLMProviderError(
                "Respons penyedia AI tidak sesuai dengan skema yang diperlukan.",
            ) from error

    @staticmethod
    def _extract_candidate_content(payload: object) -> str:
        if not isinstance(payload, dict):
            raise LLMProviderError("Penyedia AI mengembalikan respons yang tidak valid.")

        candidates = payload.get("candidates")
        if not isinstance(candidates, list) or not candidates:
            raise LLMProviderError("Penyedia AI mengembalikan respons kosong.")

        first_candidate = candidates[0]
        if not isinstance(first_candidate, dict):
            raise LLMProviderError("Penyedia AI mengembalikan respons yang tidak valid.")
        content = first_candidate.get("content")
        if not isinstance(content, dict):
            raise LLMProviderError("Penyedia AI mengembalikan respons yang tidak valid.")
        parts = content.get("parts")
        if not isinstance(parts, list) or not parts:
            raise LLMProviderError("Penyedia AI mengembalikan respons kosong.")
        first_part = parts[0]
        if not isinstance(first_part, dict):
            raise LLMProviderError("Penyedia AI mengembalikan respons yang tidak valid.")
        text = first_part.get("text")
        if not isinstance(text, str) or not text:
            raise LLMProviderError("Penyedia AI mengembalikan respons kosong.")
        return text


def _strip_json_fences(raw_text: str) -> str:
    trimmed = raw_text.strip()
    if trimmed.startswith("```"):
        lines = trimmed.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        return "\n".join(lines).strip()
    return trimmed


def _parse_analysis_json(raw_text: str) -> PracticeAnalysisResponse:
    cleaned = _strip_json_fences(raw_text)
    try:
        decoded: object = json.loads(cleaned)
    except json.JSONDecodeError as error:
        raise LLMProviderError(
            "Penyedia AI tidak mengembalikan JSON yang valid.",
        ) from error

    try:
        return PracticeAnalysisResponse.model_validate(decoded)
    except ValidationError as error:
        raise LLMProviderError(
            "Respons penyedia AI tidak sesuai dengan skema yang diperlukan.",
        ) from error


def _map_http_status_error(
    provider_label: str,
    model_name: str,
    status_code: int,
) -> LLMProviderError:
    if status_code in (401, 403):
        return LLMProviderError(
            f"API key {provider_label} tidak valid atau ditolak (HTTP {status_code}).",
        )
    if status_code == 404:
        return LLMProviderError(
            f"Model {provider_label} '{model_name}' tidak ditemukan. "
            "Pilih model lain di menu Pengaturan.",
        )
    if status_code == 429:
        return LLMProviderError(
            f"Batas permintaan atau kuota {provider_label} tercapai (HTTP 429). "
            "Periksa kuota API Anda atau coba lagi sebentar.",
        )
    if status_code == 503:
        return LLMProviderError(
            f"Layanan {provider_label} sedang sibuk atau sementara tidak tersedia "
            "(HTTP 503). Tunggu sebentar, lalu coba lagi.",
        )
    return LLMProviderError(
        f"Penyedia AI ({provider_label}) mengembalikan HTTP {status_code}.",
    )


OPENAI_COMPATIBLE_ENDPOINTS: dict[str, tuple[str, str]] = {
    "groq": ("Groq", "https://api.groq.com/openai/v1/chat/completions"),
    "openai": ("OpenAI", "https://api.openai.com/v1/chat/completions"),
    "openrouter": ("OpenRouter", "https://openrouter.ai/api/v1/chat/completions"),
}


class OpenAICompatibleLLMProvider:
    def __init__(
        self,
        settings: LLMSettings | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings or LLMSettings.from_environment()
        self._transport = transport

    @property
    def is_available(self) -> bool:
        return bool(self._settings.api_key and self._settings.model)

    async def analyze(
        self,
        question_text: str,
        image_data: bytes | None = None,
        image_media_type: str | None = None,
    ) -> PracticeAnalysisResponse:
        api_key = self._settings.api_key
        if not api_key or not self.is_available:
            raise LLMProviderUnavailableError(
                "Penyedia AI belum dikonfigurasi. Atur API key di menu Pengaturan.",
            )
        if (image_data is None) != (image_media_type is None):
            raise LLMProviderError("Data gambar yang diberikan tidak lengkap.")

        provider_label, endpoint = OPENAI_COMPATIBLE_ENDPOINTS.get(
            self._settings.provider,
            OPENAI_COMPATIBLE_ENDPOINTS["openai"],
        )

        user_content: list[dict[str, object]] = [
            {
                "type": "text",
                "text": json.dumps(
                    {"question_text": question_text},
                    ensure_ascii=False,
                ),
            },
        ]
        if image_data is not None and image_media_type is not None:
            encoded = base64.b64encode(image_data).decode("ascii")
            user_content.append(
                {
                    "type": "image_url",
                    "image_url": {
                        "url": f"data:{image_media_type};base64,{encoded}",
                    },
                },
            )

        request_body = {
            "model": self._settings.model,
            "response_format": {"type": "json_object"},
            "messages": [
                {
                    "role": "system",
                    "content": (
                        f"{SYSTEM_PROMPT}\n\nRequired JSON schema:\n"
                        f"{RESPONSE_SCHEMA_DESCRIPTION}"
                    ),
                },
                {
                    "role": "user",
                    "content": user_content,
                },
            ],
        }

        try:
            async with httpx.AsyncClient(
                timeout=28.0,
                transport=self._transport,
            ) as client:
                response = await client.post(
                    endpoint,
                    headers={
                        "Authorization": f"Bearer {api_key}",
                        "Content-Type": "application/json",
                    },
                    json=request_body,
                )
                response.raise_for_status()
        except httpx.TimeoutException as error:
            raise LLMProviderError(
                "Permintaan ke penyedia AI melebihi batas waktu 30 detik. "
                "Coba ulangi atau pilih model yang lebih cepat di Pengaturan."
            ) from error
        except httpx.NetworkError as error:
            raise LLMProviderError("Tidak dapat menghubungi penyedia AI.") from error
        except httpx.HTTPStatusError as error:
            raise _map_http_status_error(
                provider_label,
                self._settings.model,
                error.response.status_code,
            ) from error

        try:
            payload: object = response.json()
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise LLMProviderError(
                "Penyedia AI mengembalikan respons yang tidak valid.",
            ) from error

        if not isinstance(payload, dict):
            raise LLMProviderError("Penyedia AI mengembalikan respons yang tidak valid.")
        choices = payload.get("choices")
        if not isinstance(choices, list) or not choices:
            raise LLMProviderError("Penyedia AI mengembalikan respons kosong.")
        first_choice = choices[0]
        if not isinstance(first_choice, dict):
            raise LLMProviderError("Penyedia AI mengembalikan respons yang tidak valid.")
        message = first_choice.get("message")
        if not isinstance(message, dict):
            raise LLMProviderError("Penyedia AI mengembalikan respons yang tidak valid.")
        content = message.get("content")
        if not isinstance(content, str) or not content:
            raise LLMProviderError("Penyedia AI mengembalikan respons kosong.")

        return _parse_analysis_json(content)


class AnthropicLLMProvider:
    def __init__(
        self,
        settings: LLMSettings | None = None,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._settings = settings or LLMSettings.from_environment()
        self._transport = transport

    @property
    def is_available(self) -> bool:
        return bool(self._settings.api_key and self._settings.model)

    async def analyze(
        self,
        question_text: str,
        image_data: bytes | None = None,
        image_media_type: str | None = None,
    ) -> PracticeAnalysisResponse:
        api_key = self._settings.api_key
        if not api_key or not self.is_available:
            raise LLMProviderUnavailableError(
                "Penyedia AI belum dikonfigurasi. Atur API key di menu Pengaturan.",
            )
        if (image_data is None) != (image_media_type is None):
            raise LLMProviderError("Data gambar yang diberikan tidak lengkap.")

        user_content: list[dict[str, object]] = [
            {
                "type": "text",
                "text": json.dumps(
                    {"question_text": question_text},
                    ensure_ascii=False,
                ),
            },
        ]
        if image_data is not None and image_media_type is not None:
            user_content.append(
                {
                    "type": "image",
                    "source": {
                        "type": "base64",
                        "media_type": image_media_type,
                        "data": base64.b64encode(image_data).decode("ascii"),
                    },
                },
            )

        request_body = {
            "model": self._settings.model,
            "max_tokens": 1500,
            "system": (
                f"{SYSTEM_PROMPT}\n\nRequired JSON schema:\n"
                f"{RESPONSE_SCHEMA_DESCRIPTION}"
            ),
            "messages": [
                {
                    "role": "user",
                    "content": user_content,
                },
            ],
        }

        try:
            async with httpx.AsyncClient(
                timeout=28.0,
                transport=self._transport,
            ) as client:
                response = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": api_key,
                        "anthropic-version": "2023-06-01",
                        "Content-Type": "application/json",
                    },
                    json=request_body,
                )
                response.raise_for_status()
        except httpx.TimeoutException as error:
            raise LLMProviderError(
                "Permintaan ke penyedia AI melebihi batas waktu 30 detik. "
                "Coba ulangi atau pilih model yang lebih cepat di Pengaturan."
            ) from error
        except httpx.NetworkError as error:
            raise LLMProviderError("Tidak dapat menghubungi penyedia AI.") from error
        except httpx.HTTPStatusError as error:
            raise _map_http_status_error(
                "Anthropic",
                self._settings.model,
                error.response.status_code,
            ) from error

        try:
            payload: object = response.json()
        except (json.JSONDecodeError, UnicodeDecodeError) as error:
            raise LLMProviderError(
                "Penyedia AI mengembalikan respons yang tidak valid.",
            ) from error

        if not isinstance(payload, dict):
            raise LLMProviderError("Penyedia AI mengembalikan respons yang tidak valid.")
        content_blocks = payload.get("content")
        if not isinstance(content_blocks, list) or not content_blocks:
            raise LLMProviderError("Penyedia AI mengembalikan respons kosong.")
        text = next(
            (
                block.get("text")
                for block in content_blocks
                if isinstance(block, dict)
                and block.get("type") == "text"
                and isinstance(block.get("text"), str)
            ),
            None,
        )
        if not text:
            raise LLMProviderError("Penyedia AI mengembalikan respons kosong.")

        return _parse_analysis_json(text)


def create_llm_provider(
    settings: LLMSettings | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> LLMProvider:
    resolved = settings or LLMSettings.from_environment()
    if resolved.provider == "anthropic":
        return AnthropicLLMProvider(settings=resolved, transport=transport)
    if resolved.provider in OPENAI_COMPATIBLE_ENDPOINTS:
        return OpenAICompatibleLLMProvider(settings=resolved, transport=transport)
    return GoogleGeminiLLMProvider(settings=resolved, transport=transport)
