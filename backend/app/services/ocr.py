from dataclasses import dataclass
import importlib.util
import math
from typing import Callable, Protocol

import numpy as np
from PIL import Image


class OCRProviderUnavailableError(RuntimeError):
    pass


@dataclass(frozen=True)
class OCRResult:
    text: str
    confidence: float


class OCRProvider(Protocol):
    name: str

    @property
    def is_available(self) -> bool: ...

    def extract(self, image: Image.Image) -> OCRResult: ...


class RapidOCRProvider:
    name = "rapidocr"

    def __init__(self) -> None:
        self._engine: (
            Callable[
                [np.ndarray],
                tuple[list[list[object]] | None, object],
            ]
            | None
        ) = None

    @property
    def is_available(self) -> bool:
        return importlib.util.find_spec("rapidocr_onnxruntime") is not None

    def extract(self, image: Image.Image) -> OCRResult:
        engine = self._get_engine()
        rgb_image = np.asarray(image.convert("RGB"))
        bgr_image = np.ascontiguousarray(rgb_image[:, :, ::-1])
        lines, _ = engine(bgr_image)

        recognized_lines: list[str] = []
        confidences: list[float] = []
        for line in lines or []:
            if len(line) < 3 or not isinstance(line[1], str):
                continue
            text = line[1].strip()
            if not text:
                continue
            try:
                confidence = float(line[2])
            except (TypeError, ValueError):
                continue
            if not math.isfinite(confidence):
                continue

            recognized_lines.append(text)
            confidences.append(min(max(confidence, 0.0), 1.0))

        if not confidences:
            return OCRResult(text="", confidence=0.0)

        return OCRResult(
            text="\n".join(recognized_lines),
            confidence=sum(confidences) / len(confidences),
        )

    def _get_engine(
        self,
    ) -> Callable[[np.ndarray], tuple[list[list[object]] | None, object]]:
        if self._engine is None:
            try:
                from rapidocr_onnxruntime import RapidOCR
            except ImportError as error:
                raise OCRProviderUnavailableError(
                    "RapidOCR tidak tersedia. Pasang dependensi backend.",
                ) from error
            self._engine = RapidOCR()
        return self._engine
