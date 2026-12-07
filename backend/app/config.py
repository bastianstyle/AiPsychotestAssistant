from dataclasses import dataclass
import os
from pathlib import Path

from dotenv import load_dotenv

DEFAULT_GOOGLE_MODEL = "gemini-3.5-flash-lite"


def get_env_path() -> Path:
    override = os.getenv("PSYCHOTEST_ENV_PATH", "").strip()
    if override:
        return Path(override)
    return Path(__file__).resolve().parents[1] / ".env"


BACKEND_ENV_PATH = get_env_path()
load_dotenv(BACKEND_ENV_PATH, override=False)


@dataclass(frozen=True)
class LLMSettings:
    api_key: str | None
    model: str

    @classmethod
    def from_environment(cls) -> "LLMSettings":
        api_key = os.getenv("GOOGLE_API_KEY", "").strip() or None
        model = os.getenv("GOOGLE_MODEL", DEFAULT_GOOGLE_MODEL).strip() or DEFAULT_GOOGLE_MODEL
        return cls(api_key=api_key, model=model)


def save_llm_settings(
    api_key: str | None,
    model: str | None = None,
) -> LLMSettings:
    env_path = get_env_path()
    env_path.parent.mkdir(parents=True, exist_ok=True)

    current = LLMSettings.from_environment()
    next_api_key = (
        api_key.strip() or None
        if api_key is not None
        else current.api_key
    )
    next_model = (
        model.strip() or DEFAULT_GOOGLE_MODEL
        if model is not None
        else current.model
    )

    existing_lines: list[str] = []
    if env_path.exists():
        existing_lines = env_path.read_text(encoding="utf-8").splitlines()

    filtered_lines = [
        line
        for line in existing_lines
        if not line.startswith("GOOGLE_API_KEY=")
        and not line.startswith("GOOGLE_MODEL=")
    ]
    if next_api_key:
        filtered_lines.append(f"GOOGLE_API_KEY={next_api_key}")
    filtered_lines.append(f"GOOGLE_MODEL={next_model}")

    env_path.write_text("\n".join(filtered_lines) + "\n", encoding="utf-8")

    if next_api_key:
        os.environ["GOOGLE_API_KEY"] = next_api_key
    else:
        os.environ.pop("GOOGLE_API_KEY", None)
    os.environ["GOOGLE_MODEL"] = next_model

    return LLMSettings(api_key=next_api_key, model=next_model)
