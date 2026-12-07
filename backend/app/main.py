import base64
import binascii
import os
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from app.config import LLMSettings, save_llm_settings

from app.schemas.questions import (
    AnalyzeQuestionRequest,
    ImagePreview,
    PracticeAnalysisResponse,
    QuestionExtractResponse,
)
from app.services.image_validation import ImageInputError, validate_image
from app.services.llm import (
    GoogleGeminiLLMProvider,
    LLMProviderError,
    LLMProviderUnavailableError,
)
from app.services.ocr import (
    OCRProviderUnavailableError,
    RapidOCRProvider,
)

app = FastAPI(title="AI Psychotest API", version="0.1.0")
ocr_provider = RapidOCRProvider()
llm_provider = GoogleGeminiLLMProvider()
IMAGE_FILENAMES_BY_MEDIA_TYPE = {
    "image/png": "question.png",
    "image/jpeg": "question.jpg",
    "image/webp": "question.webp",
}

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class SettingsResponse(BaseModel):
    has_api_key: bool
    model: str


class UpdateSettingsRequest(BaseModel):
    api_key: str | None = Field(default=None, max_length=512)
    model: str | None = Field(default=None, max_length=128)


@app.get("/api/health")
def health_check() -> dict[str, object]:
    return {
        "status": "ok",
        "providers": {
            "ocr": ocr_provider.name if ocr_provider.is_available else "unavailable",
            "llm": "google-gemini" if llm_provider.is_available else "not_configured",
        },
    }


@app.get("/api/settings", response_model=SettingsResponse)
def get_settings() -> SettingsResponse:
    settings = LLMSettings.from_environment()
    return SettingsResponse(
        has_api_key=bool(settings.api_key),
        model=settings.model,
    )


@app.post("/api/settings", response_model=SettingsResponse)
def update_settings(request: UpdateSettingsRequest) -> SettingsResponse:
    global llm_provider
    settings = save_llm_settings(
        api_key=request.api_key,
        model=request.model,
    )
    llm_provider = GoogleGeminiLLMProvider(settings=settings)
    return SettingsResponse(
        has_api_key=bool(settings.api_key),
        model=settings.model,
    )


@app.post(
    "/api/questions/extract",
    response_model=QuestionExtractResponse,
)
async def extract_question(
    file: UploadFile = File(...),
) -> QuestionExtractResponse:
    try:
        content = await file.read(10 * 1024 * 1024 + 1)
        image = validate_image(content, file.filename, file.content_type)
    except ImageInputError as error:
        raise HTTPException(
            status_code=error.status_code,
            detail=str(error),
        ) from error
    finally:
        await file.close()

    if not ocr_provider.is_available:
        raise HTTPException(
            status_code=503,
            detail="Layanan OCR tidak tersedia. Pasang dependensi backend.",
        )

    try:
        result = await run_in_threadpool(ocr_provider.extract, image.image)
    except OCRProviderUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error

    needs_user_review = not result.text.strip() or result.confidence < 0.75
    uncertainties: list[str] = []
    if not result.text.strip():
        uncertainties.append("Tidak ada teks yang terbaca. Periksa atau masukkan teksnya.")
    elif needs_user_review:
        uncertainties.append("Keyakinan OCR rendah. Periksa atau koreksi teksnya.")

    return QuestionExtractResponse(
        text=result.text,
        confidence=result.confidence,
        needs_user_review=needs_user_review,
        uncertainties=uncertainties,
        preview=ImagePreview(
            width=image.width,
            height=image.height,
            size_bytes=image.size_bytes,
            media_type=image.media_type,
        ),
    )


@app.post(
    "/api/questions/analyze",
    response_model=PracticeAnalysisResponse,
)
async def analyze_question(
    request: AnalyzeQuestionRequest,
) -> PracticeAnalysisResponse:
    if request.assessment_context == "active_assessment":
        return PracticeAnalysisResponse(
            question_type="other",
            question_summary=(
                "Soal ini tidak dianalisis karena ditandai sebagai bagian dari "
                "asesmen yang sedang berlangsung."
            ),
            practice_answer=(
                "Saya tidak dapat menjawab soal dari asesmen yang sedang berlangsung."
            ),
            explanation=[
                "Saya dapat menjelaskan konsep dasarnya secara umum.",
                "Saya dapat membantu membuat soal latihan terpisah yang bukan "
                "bagian dari asesmen tersebut.",
            ],
            confidence=0.0,
            uncertainties=["Konten asesmen tidak dievaluasi."],
            needs_user_review=True,
        )

    if (
        request.text
        and not request.text_reviewed
        and not request.auto_ocr_approved
    ):
        raise HTTPException(
            status_code=400,
            detail=(
                "Periksa atau koreksi teks soal, atau setujui secara eksplisit "
                "analisis OCR otomatis."
            ),
        )
    if not request.provider_consent:
        raise HTTPException(
            status_code=403,
            detail=(
                "Persetujuan eksplisit diperlukan untuk mengirim teks soal dan "
                "gambar ke penyedia AI."
            ),
        )

    image_data: bytes | None = None
    image_media_type = request.image_media_type
    if (request.image_base64 is None) != (image_media_type is None):
        raise HTTPException(
            status_code=422,
            detail="Data gambar dan jenis medianya harus disertakan.",
        )
    if request.image_base64 is not None and image_media_type is not None:
        try:
            image_data = base64.b64decode(request.image_base64, validate=True)
            validate_image(
                image_data,
                IMAGE_FILENAMES_BY_MEDIA_TYPE[image_media_type],
                image_media_type,
            )
        except (binascii.Error, ValueError) as error:
            if isinstance(error, ImageInputError):
                raise HTTPException(
                    status_code=error.status_code,
                    detail=str(error),
                ) from error
            raise HTTPException(
                status_code=422,
                detail="Data gambar yang diberikan bukan base64 yang valid.",
            ) from error

    if not llm_provider.is_available:
        raise HTTPException(
            status_code=503,
            detail=(
                "Penyedia AI belum dikonfigurasi. Salin backend/.env.example "
                "menjadi backend/.env lalu atur GOOGLE_API_KEY."
            ),
        )

    try:
        return await llm_provider.analyze(
            request.text,
            image_data,
            image_media_type if image_data is not None else None,
        )
    except LLMProviderUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    except LLMProviderError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error


def _configure_static_frontend() -> None:
    static_dir_env = os.getenv("PSYCHOTEST_STATIC_DIR", "").strip()
    if not static_dir_env:
        return
    static_dir = Path(static_dir_env).resolve()
    index_file = static_dir / "index.html"
    if not index_file.is_file():
        return

    assets_dir = static_dir / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/", include_in_schema=False)
    def serve_frontend_root() -> FileResponse:
        return FileResponse(index_file)

    @app.get("/{asset_path:path}", include_in_schema=False)
    def serve_frontend_asset(asset_path: str) -> FileResponse:
        if asset_path.startswith("api/") or asset_path == "api":
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = (static_dir / asset_path).resolve()
        try:
            candidate.relative_to(static_dir)
        except ValueError as error:
            raise HTTPException(status_code=404, detail="Not Found") from error
        if candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(index_file)


_configure_static_frontend()
