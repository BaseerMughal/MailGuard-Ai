from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = Path(__file__).resolve().parents[2]


def _resolve_env_files() -> tuple[str, ...]:
    files: list[str] = []
    root_env = ROOT_DIR / ".env"
    backend_env = BACKEND_DIR / ".env"
    if root_env.exists():
        files.append(str(root_env))
    if backend_env.exists():
        files.append(str(backend_env))
    return tuple(files) if files else (str(root_env), str(backend_env))


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_resolve_env_files(),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # App
    APP_NAME: str = "MailGuard AI"
    APP_ENV: str = "development"
    BACKEND_HOST: str = "0.0.0.0"
    BACKEND_PORT: int = 8000
    FRONTEND_URL: str = "http://localhost:5173"
    BACKEND_URL: str = "http://localhost:8000"
    DEFAULT_TIMEZONE: str = "Asia/Karachi"

    # Security
    APP_SECRET_KEY: str = "mailguard-local-dev-secret-change-me"
    TOKEN_ENCRYPTION_KEY: str = ""

    # Database (SQLite default; PostgreSQL-ready)
    DATABASE_URL: str = f"sqlite:///{(BACKEND_DIR / 'mailguard.db').as_posix()}"

    # Google OAuth 2.0 (Gmail Read-Only)
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/auth/google/callback"

    # Gemini API
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.5-flash-lite"

    # Official Meta WhatsApp Cloud API
    WHATSAPP_ACCESS_TOKEN: str = ""
    WHATSAPP_PHONE_NUMBER_ID: str = ""
    WHATSAPP_BUSINESS_ACCOUNT_ID: str = ""
    WHATSAPP_RECIPIENT_NUMBER: str = ""
    WHATSAPP_VERIFY_TOKEN: str = "mailguard-verify-token"
    WHATSAPP_API_VERSION: str = "v22.0"
    WHATSAPP_TEMPLATE_NAME: str = ""
    WHATSAPP_TEMPLATE_LANGUAGE: str = "en_US"

    # Monitoring & Scheduler Defaults
    DEFAULT_POLL_INTERVAL_MINUTES: int = 3
    DEFAULT_SCAN_DAYS: int = 30
    DEFAULT_DAILY_DIGEST_HOUR: int = 8
    DEFAULT_DAILY_DIGEST_MINUTE: int = 0

    @property
    def is_google_oauth_configured(self) -> bool:
        return bool(self.GOOGLE_CLIENT_ID.strip() and self.GOOGLE_CLIENT_SECRET.strip())

    @property
    def is_gemini_configured(self) -> bool:
        return bool(self.GEMINI_API_KEY.strip())

    @property
    def is_whatsapp_configured(self) -> bool:
        return bool(
            self.WHATSAPP_ACCESS_TOKEN.strip()
            and self.WHATSAPP_PHONE_NUMBER_ID.strip()
            and self.WHATSAPP_RECIPIENT_NUMBER.strip()
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


def reload_settings() -> Settings:
    """Reload Settings from .env files at runtime without restarting uvicorn."""
    get_settings.cache_clear()
    return get_settings()
