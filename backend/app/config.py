from dataclasses import dataclass
import os
from pathlib import Path

from dotenv import load_dotenv

DEFAULT_LLM_PROVIDER = "gemini"
DEFAULT_GOOGLE_MODEL = "gemini-3.5-flash-lite"

PROVIDER_ENV_VARS: dict[str, tuple[str, str, str]] = {
    "gemini": ("GOOGLE_API_KEY", "GOOGLE_MODEL", "gemini-3.5-flash-lite"),
    "groq": ("GROQ_API_KEY", "GROQ_MODEL", "meta-llama/llama-4-scout-17b-16e-instruct"),
    "openai": ("OPENAI_API_KEY", "OPENAI_MODEL", "gpt-4.1-mini"),
    "openrouter": ("OPENROUTER_API_KEY", "OPENROUTER_MODEL", "google/gemini-2.5-flash"),
    "anthropic": ("ANTHROPIC_API_KEY", "ANTHROPIC_MODEL", "claude-3-5-haiku-latest"),
}


def normalize_provider_name(provider: str | None) -> str:
    raw = (provider or "").strip().lower()
    if raw == "google-gemini":
        return "gemini"
    if raw in PROVIDER_ENV_VARS:
        return raw
    return DEFAULT_LLM_PROVIDER


def get_env_path() -> Path:
    override = os.getenv("PSYCHOTEST_ENV_PATH", "").strip()
    if override:
        return Path(override)
    return Path(__file__).resolve().parents[1] / ".env"


BACKEND_ENV_PATH = get_env_path()
load_dotenv(BACKEND_ENV_PATH, override=False)


def get_configured_providers() -> dict[str, bool]:
    return {
        name: bool(os.getenv(key_var, "").strip())
        for name, (key_var, _, _) in PROVIDER_ENV_VARS.items()
    }


@dataclass(frozen=True)
class LLMSettings:
    api_key: str | None
    model: str
    provider: str = DEFAULT_LLM_PROVIDER

    @classmethod
    def from_environment(cls) -> "LLMSettings":
        provider = normalize_provider_name(os.getenv("LLM_PROVIDER", DEFAULT_LLM_PROVIDER))
        key_var, model_var, default_model = PROVIDER_ENV_VARS[provider]
        api_key = os.getenv(key_var, "").strip() or None
        model = os.getenv(model_var, default_model).strip() or default_model
        return cls(api_key=api_key, model=model, provider=provider)


def save_llm_settings(
    api_key: str | None,
    model: str | None = None,
    provider: str | None = None,
) -> LLMSettings:
    env_path = get_env_path()
    env_path.parent.mkdir(parents=True, exist_ok=True)

    current = LLMSettings.from_environment()
    next_provider = (
        normalize_provider_name(provider)
        if provider is not None
        else current.provider
    )
    key_var, model_var, default_model = PROVIDER_ENV_VARS[next_provider]

    current_key = os.getenv(key_var, "").strip() or None
    current_model = os.getenv(model_var, default_model).strip() or default_model

    next_api_key = (
        api_key.strip() or None
        if api_key is not None
        else current_key
    )
    next_model = (
        model.strip() or default_model
        if model is not None
        else current_model
    )

    existing_lines: list[str] = []
    if env_path.exists():
        existing_lines = env_path.read_text(encoding="utf-8").splitlines()

    filtered_lines = [
        line
        for line in existing_lines
        if not line.startswith("LLM_PROVIDER=")
        and not line.startswith(f"{key_var}=")
        and not line.startswith(f"{model_var}=")
    ]
    filtered_lines.append(f"LLM_PROVIDER={next_provider}")
    if next_api_key:
        filtered_lines.append(f"{key_var}={next_api_key}")
    filtered_lines.append(f"{model_var}={next_model}")

    env_path.write_text("\n".join(filtered_lines) + "\n", encoding="utf-8")

    os.environ["LLM_PROVIDER"] = next_provider
    if next_api_key:
        os.environ[key_var] = next_api_key
    else:
        os.environ.pop(key_var, None)
    os.environ[model_var] = next_model

    return LLMSettings(api_key=next_api_key, model=next_model, provider=next_provider)
