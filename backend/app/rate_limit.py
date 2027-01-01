"""Lightweight in-memory per-user sliding-window rate limiter for demo AI/voice/OCR endpoints."""
import os
import threading
import time
from collections import defaultdict, deque


def _env_limit(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
        return max(1, value)
    except ValueError:
        return default


class RateLimiter:
    """Thread-safe per-(user_id, bucket) hourly sliding-window limiter."""

    def __init__(self, window_seconds: int = 3600):
        self.window_seconds = window_seconds
        self.limits = {
            "ai": _env_limit("AI_RATE_LIMIT_PER_HOUR", 60),
            "voice": _env_limit("VOICE_RATE_LIMIT_PER_HOUR", 60),
            "ocr": _env_limit("OCR_RATE_LIMIT_PER_HOUR", 30),
        }
        self._lock = threading.Lock()
        self._events: dict[tuple[str, str], deque[float]] = defaultdict(deque)

    def allow(self, user_id: str, bucket: str) -> bool:
        if os.getenv("RATE_LIMIT_ENABLED", "true").strip().lower() == "false":
            return True
        limit = self.limits.get(bucket, 60)
        now = time.monotonic()
        cutoff = now - self.window_seconds
        key = (user_id, bucket)
        with self._lock:
            queue = self._events[key]
            while queue and queue[0] <= cutoff:
                queue.popleft()
            if len(queue) >= limit:
                return False
            queue.append(now)
            return True
