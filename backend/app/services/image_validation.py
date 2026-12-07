from dataclasses import dataclass
from io import BytesIO
import warnings

from PIL import Image, UnidentifiedImageError

MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_IMAGE_DIMENSION = 10_000
MAX_IMAGE_PIXELS = 40_000_000

SUPPORTED_IMAGES = {
    ".png": ("PNG", "image/png"),
    ".jpg": ("JPEG", "image/jpeg"),
    ".jpeg": ("JPEG", "image/jpeg"),
    ".webp": ("WEBP", "image/webp"),
}


class ImageInputError(ValueError):
    def __init__(self, message: str, status_code: int = 415) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class ValidatedImage:
    image: Image.Image
    width: int
    height: int
    size_bytes: int
    media_type: str


def validate_image(
    content: bytes,
    filename: str | None,
    content_type: str | None,
) -> ValidatedImage:
    if not filename:
        raise ImageInputError("Nama file gambar wajib diisi.")
    if len(content) > MAX_IMAGE_BYTES:
        raise ImageInputError("Ukuran gambar maksimal 10 MB.", status_code=413)

    extension = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    expected = SUPPORTED_IMAGES.get(extension)
    if expected is None:
        raise ImageInputError("Format gambar yang didukung hanya PNG, JPG, JPEG, dan WEBP.")

    declared_media_type = (content_type or "").split(";", 1)[0].strip().lower()
    expected_format, expected_media_type = expected
    if declared_media_type != expected_media_type:
        raise ImageInputError("Jenis MIME gambar tidak sesuai dengan ekstensi file.")

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(content)) as probe:
                width, height = probe.size
                if probe.format != expected_format:
                    raise ImageInputError(
                        "Konten gambar tidak sesuai dengan ekstensi file.",
                    )
                if (
                    width < 1
                    or height < 1
                    or width > MAX_IMAGE_DIMENSION
                    or height > MAX_IMAGE_DIMENSION
                    or width * height > MAX_IMAGE_PIXELS
                ):
                    raise ImageInputError(
                        "Dimensi gambar maksimal 10.000 piksel per sisi dan "
                        "total 40 megapiksel.",
                        status_code=422,
                    )
                probe.verify()

            with Image.open(BytesIO(content)) as decoded:
                decoded.load()
                image = decoded.convert("RGB")
    except ImageInputError:
        raise
    except (
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
        OSError,
        SyntaxError,
        UnidentifiedImageError,
    ) as error:
        raise ImageInputError(
            "File yang diunggah bukan gambar valid yang dapat dibaca.",
            status_code=422,
        ) from error

    return ValidatedImage(
        image=image,
        width=width,
        height=height,
        size_bytes=len(content),
        media_type=expected_media_type,
    )
