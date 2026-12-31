"""Sarvam AI text-to-speech adapter with sentence-safe chunking (never truncates)."""
import base64
import binascii
import re

import httpx

from .voice import key

SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"
SARVAM_TTS_MODEL = "bulbul:v3"
SARVAM_TTS_SPEAKER = "priya"
SARVAM_TTS_MAX_CHARS = 2400
SARVAM_LANG_CODES = {"mr": "mr-IN", "hi": "hi-IN", "en": "en-IN"}


class TtsError(Exception):
    def __init__(self, status_code: int, code: str, message: str, *, retryable: bool = False):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.retryable = retryable


def chunk_text(text: str, max_chars: int = SARVAM_TTS_MAX_CHARS) -> list[str]:
    """Split text into chunks <= max_chars at sentence or word boundaries without dropping characters."""
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    if len(cleaned) <= max_chars:
        return [cleaned]

    sentences = [s.strip() for s in re.split(r"(?<=[।.?!])\s+", cleaned) if s.strip()]
    chunks: list[str] = []
    current = ""

    for sentence in sentences:
        if len(sentence) <= max_chars:
            candidate = f"{current} {sentence}".strip() if current else sentence
            if len(candidate) <= max_chars:
                current = candidate
            else:
                if current:
                    chunks.append(current)
                current = sentence
        else:
            if current:
                chunks.append(current)
                current = ""
            # Break an overly long single sentence on whitespace (or hard slice only if a token exceeds max_chars).
            for word in sentence.split(" "):
                if len(word) > max_chars:
                    if current:
                        chunks.append(current)
                        current = ""
                    for i in range(0, len(word), max_chars):
                        chunks.append(word[i : i + max_chars])
                else:
                    candidate = f"{current} {word}".strip() if current else word
                    if len(candidate) <= max_chars:
                        current = candidate
                    else:
                        chunks.append(current)
                        current = word
    if current:
        chunks.append(current)
    return chunks


def _synthesize_chunk(api_key: str, text_chunk: str, lang_code: str, pace: float) -> bytes:
    try:
        response = httpx.post(
            SARVAM_TTS_URL,
            headers={
                "api-subscription-key": api_key,
                "Content-Type": "application/json",
            },
            json={
                "text": text_chunk,
                "language_code": lang_code,
                "model": SARVAM_TTS_MODEL,
                "speaker": SARVAM_TTS_SPEAKER,
                "output_audio_codec": "mp3",
                "pace": pace,
            },
            timeout=25,
        )
    except (httpx.TimeoutException, httpx.ConnectError, httpx.NetworkError) as exc:
        raise TtsError(
            503,
            "TTS_NETWORK_ERROR",
            "Could not reach Sarvam text-to-speech. Check connection and retry.",
            retryable=True,
        ) from exc
    except httpx.HTTPError as exc:
        raise TtsError(
            502,
            "TTS_PROVIDER_ERROR",
            "Sarvam text-to-speech request failed. Please retry.",
            retryable=True,
        ) from exc

    if response.status_code in {401, 403}:
        raise TtsError(502, "TTS_AUTH_ERROR", "Sarvam authentication failed. Check SARVAM_API_KEY on the backend.")
    if response.status_code == 429:
        raise TtsError(429, "TTS_QUOTA_EXCEEDED", "Sarvam rate limit or credit quota reached. Retry shortly.", retryable=True)
    if response.status_code in {400, 413, 422}:
        raise TtsError(422, "TTS_INVALID_INPUT", "Sarvam could not synthesize this response text.")
    if response.status_code != 200:
        raise TtsError(502, "TTS_PROVIDER_ERROR", "Sarvam text-to-speech failed. Please retry.", retryable=True)

    try:
        audios = response.json()["audios"]
        if not isinstance(audios, list) or not audios:
            raise ValueError("Missing audio list")
        decoded = b"".join(base64.b64decode(part, validate=True) for part in audios)
    except (ValueError, KeyError, TypeError, binascii.Error) as exc:
        raise TtsError(502, "TTS_PROVIDER_ERROR", "Sarvam returned invalid speech audio.", retryable=True) from exc
    if not decoded:
        raise TtsError(502, "TTS_PROVIDER_ERROR", "Sarvam returned empty speech audio.", retryable=True)
    return decoded


def synthesize(text: str, language: str = "mr", pace: float = 1.0) -> bytes:
    api_key = key("SARVAM_API_KEY")
    if not api_key:
        raise TtsError(503, "TTS_NOT_CONFIGURED", "Sarvam text-to-speech is not configured on the backend.")
    if language not in SARVAM_LANG_CODES:
        raise TtsError(422, "TTS_INVALID_INPUT", "Unsupported speech language.")
    chunks = chunk_text(text)
    if not chunks:
        raise TtsError(422, "TTS_INVALID_INPUT", "Speech text cannot be empty.")
    lang_code = SARVAM_LANG_CODES[language]
    return b"".join(_synthesize_chunk(api_key, chunk, lang_code, pace) for chunk in chunks)
