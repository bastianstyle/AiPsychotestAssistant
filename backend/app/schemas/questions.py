from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator


class ImagePreview(BaseModel):
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    size_bytes: int = Field(gt=0)
    media_type: str


class QuestionExtractResponse(BaseModel):
    text: str
    confidence: float = Field(ge=0.0, le=1.0)
    needs_user_review: bool
    uncertainties: list[str]
    preview: ImagePreview


class AnalyzeQuestionRequest(BaseModel):
    text: str = Field(default="", max_length=20_000)
    assessment_context: Literal["direct", "practice", "active_assessment"] = "direct"
    text_reviewed: bool = False
    provider_consent: bool = True
    auto_ocr_approved: bool = True
    image_base64: str | None = Field(default=None, max_length=13_981_016)
    image_media_type: Literal["image/png", "image/jpeg", "image/webp"] | None = None

    @field_validator("text")
    @classmethod
    def require_non_whitespace_text(cls, value: str) -> str:
        return value.strip()

    @model_validator(mode="after")
    def require_question_content(self) -> "AnalyzeQuestionRequest":
        if not self.text and not self.image_base64:
            raise ValueError("Teks soal atau gambar wajib disertakan.")
        return self


class PracticeAnalysisResponse(BaseModel):
    question_type: Literal["numerical", "verbal", "logical", "figural", "other"]
    question_summary: str = Field(min_length=1, max_length=2_000)
    practice_answer: str = Field(min_length=1, max_length=5_000)
    explanation: list[str] = Field(min_length=1, max_length=12)
    confidence: float = Field(ge=0.0, le=1.0)
    uncertainties: list[str] = Field(max_length=12)
    needs_user_review: bool
