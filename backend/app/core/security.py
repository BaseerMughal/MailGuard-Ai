import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import time
from cryptography.fernet import Fernet, InvalidToken
from app.core.config import get_settings


def _get_fernet() -> Fernet:
    settings = get_settings()
    raw_key = settings.TOKEN_ENCRYPTION_KEY.strip()
    if raw_key:
        try:
            return Fernet(raw_key.encode("utf-8"))
        except Exception:
            pass
    digest = hashlib.sha256(settings.APP_SECRET_KEY.encode("utf-8")).digest()
    derived_key = base64.urlsafe_b64encode(digest)
    return Fernet(derived_key)


def encrypt_token(plaintext: str | None) -> str | None:
    if not plaintext:
        return None
    f = _get_fernet()
    return f.encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_token(ciphertext: str | None) -> str | None:
    if not ciphertext:
        return None
    f = _get_fernet()
    try:
        return f.decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken:
        return None


# ============================================================
# User Password Hashing (PBKDF2-HMAC-SHA256) & Signed Sessions
# ============================================================

PBKDF2_ITERATIONS = 310_000


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${base64.urlsafe_b64encode(dk).decode('ascii')}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not stored_hash or not password:
        return False
    try:
        scheme, iter_str, salt, expected_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            salt.encode("utf-8"),
            int(iter_str),
        )
        actual_b64 = base64.urlsafe_b64encode(dk).decode("ascii")
        return hmac.compare_digest(actual_b64, expected_b64)
    except Exception:
        return False


def create_access_token(user_id: int, email: str, name: str, expires_in_seconds: int = 60 * 60 * 24 * 7) -> str:
    """Create an HMAC-SHA256 signed bearer token valid for 7 days by default."""
    settings = get_settings()
    payload = {
        "sub": user_id,
        "email": email,
        "name": name,
        "iat": int(time.time()),
        "exp": int(time.time()) + expires_in_seconds,
    }
    payload_b64 = base64.urlsafe_b64encode(
        json.dumps(payload, separators=(",", ":")).encode("utf-8")
    ).decode("ascii").rstrip("=")
    sig = hmac.new(
        settings.APP_SECRET_KEY.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{payload_b64}.{sig_b64}"


def verify_access_token(token: str) -> dict | None:
    if not token or "." not in token:
        return None
    settings = get_settings()
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(
            settings.APP_SECRET_KEY.encode("utf-8"),
            payload_b64.encode("ascii"),
            hashlib.sha256,
        ).digest()
        expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
        if not hmac.compare_digest(sig_b64, expected_b64):
            return None
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def sanitize_untrusted_text(text: str | None, max_length: int = 8000) -> str:
    """Sanitize untrusted email text before sending to LLM or storing snippets."""
    if not text:
        return ""
    cleaned = text.replace("\x00", "")
    # Collapse extreme whitespace runs while keeping line breaks readable
    cleaned = re.sub(r"\r\n?", "\n", cleaned)
    cleaned = re.sub(r"\n{4,}", "\n\n\n", cleaned)
    cleaned = cleaned.strip()
    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length] + "\n...[truncated for safety]"
    return cleaned


def redact_sensitive_content(text: str) -> str:
    """Prevent accidental leakage of passwords, OTPs, or bearer tokens into WhatsApp or logs."""
    if not text:
        return text
    # Mask Bearer tokens or long API keys
    masked = re.sub(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", r"\1[REDACTED]", text, flags=re.IGNORECASE)
    masked = re.sub(r"\b(AIza[0-9A-Za-z\-_]{25,})\b", "[REDACTED_API_KEY]", masked)
    masked = re.sub(r"\b(EAA[0-9A-Za-z]{25,})\b", "[REDACTED_META_TOKEN]", masked)
    masked = re.sub(
        r"(?i)(password|passcode|otp|verification code|secret key|pin)\s*[:=]\s*([^\s,;\n]{3,})",
        r"\1: [REDACTED]",
        masked,
    )
    return masked


class SecretMaskingFilter(logging.Filter):
    """Logging filter that redacts configured secrets from log messages."""

    def filter(self, record: logging.LogRecord) -> bool:
        settings = get_settings()
        secrets = [
            settings.GEMINI_API_KEY,
            settings.GOOGLE_CLIENT_SECRET,
            settings.WHATSAPP_ACCESS_TOKEN,
            settings.APP_SECRET_KEY,
            settings.TOKEN_ENCRYPTION_KEY,
        ]
        msg = record.getMessage()
        for secret in secrets:
            if secret and len(secret) > 6 and secret in msg:
                msg = msg.replace(secret, "[REDACTED_SECRET]")
        msg = redact_sensitive_content(msg)
        record.msg = msg
        record.args = ()
        return True


def configure_logging() -> logging.Logger:
    logger = logging.getLogger("mailguard")
    if not logger.handlers:
        handler = logging.StreamHandler()
        formatter = logging.Formatter(
            "%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
            datefmt="%Y-%m-%d %H:%M:%S",
        )
        handler.setFormatter(formatter)
        handler.addFilter(SecretMaskingFilter())
        logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    return logger
