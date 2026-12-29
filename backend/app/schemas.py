from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=1, max_length=64)
    password: SecretStr = Field(min_length=1, max_length=128)


class SessionInfo(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    role: Literal["founder", "supplier"]
    expires_at: datetime
    mode: Literal["live"] = "live"


class FounderInfo(BaseModel):
    founder_id: UUID
    profile_revision: int
    confirmed_fields: dict[str, str | int | bool]
    mode: Literal["live"] = "live"


class Health(BaseModel):
    status: Literal["ready"]
    synthetic_only: Literal[True] = True


class ErrorDetail(BaseModel):
    code: str
    message: str
    retryable: bool = False


class ApiError(BaseModel):
    error: ErrorDetail
    request_id: UUID
