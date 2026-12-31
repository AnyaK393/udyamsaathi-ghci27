from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr, StrictInt, field_validator


class Login(BaseModel):
    model_config = ConfigDict(extra="forbid")
    username: str = Field(min_length=1, max_length=64)
    password: SecretStr = Field(min_length=1, max_length=128)

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        return value.strip().lower()


class Signup(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str = Field(min_length=2, max_length=80)
    username: str = Field(min_length=3, max_length=32, pattern=r"^[a-zA-Z][a-zA-Z0-9_]*$")
    password: SecretStr = Field(min_length=8, max_length=128)
    city: str = Field(min_length=2, max_length=80)
    role: Literal["founder", "mentor", "supplier"]
    language: Literal["mr", "hi", "en"]

    @field_validator("username")
    @classmethod
    def normalize_username(cls, value: str) -> str:
        return value.lower()

    @field_validator("full_name", "city")
    @classmethod
    def clean_text(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2 or any(ord(char) < 32 for char in value):
            raise ValueError("Enter at least two visible characters")
        return value


class SessionInfo(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    role: Literal["founder", "mentor", "supplier"]
    full_name: str
    language: Literal["mr", "hi", "en"]
    expires_at: datetime
    mode: Literal["live"] = "live"


class FounderInfo(BaseModel):
    founder_id: UUID
    profile_revision: int
    confirmed_fields: dict[str, str | int | bool]
    mode: Literal["live"] = "live"


class ConfirmFields(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_revision: int = Field(ge=0)
    fields: dict[str, str | int | bool]


class ExtractText(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=4000)
    profile_revision: int = Field(ge=0)
    synthetic_acknowledged: bool = False
    language: Literal["mr", "hi", "en"] = "mr"


class Extraction(BaseModel):
    mode: Literal["live", "fixture"]
    proposed_patch: dict[str, str | int]
    response_text: str
    questions: list[str] = []
    fallback_reason: str | None = None


class Transcription(BaseModel):
    transcript: str
    language: Literal["mr", "hi", "en"]
    needs_review: Literal[True] = True
    mode: Literal["live", "fixture"]
    fallback_reason: str | None = None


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


class BusinessScenario(BaseModel):
    model_config = ConfigDict(extra="forbid")
    profile_revision: int = Field(ge=0)
    scenario: dict[str, StrictInt]


class BusinessResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    profile_revision: int = Field(ge=0)
    intent: Literal["business_analysis"]
    scenario: dict[str, StrictInt]


class TaskUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["pending", "completed"]


class PilotInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    profile_revision: int = Field(ge=0)
    qty: StrictInt
    price_paise: StrictInt
    advance_percent: StrictInt
    unit_variable_cost_paise: StrictInt
    upfront_expenses_paise: StrictInt
    allocated_savings_paise: StrictInt


class SchemeQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")
    profile_revision: int = Field(ge=0)
    loan_amount_paise: StrictInt


class DocumentConfirm(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fields: dict[str, str | int]


class IntroRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    recipient_id: UUID
    purpose: Literal["packaging_quote", "supply_inquiry", "mentor_guidance"]
    consent_to_share_contact_on_accept: Literal[True]
    message: str | None = Field(default=None, max_length=300)


class IntroDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    decision: Literal["ACCEPTED", "DECLINED"]
    consent_to_exchange_contact: bool = False


class NetworkOptIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    opted_in: bool


Industry = Literal['food', 'packaging', 'clothing', 'farm', 'beauty', 'services', 'retail',
                   'craft', 'logistics', 'business']


class ListingEdit(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    display_name: str = Field(min_length=2, max_length=80)
    city: str = Field(min_length=2, max_length=80)
    trade: str = Field(min_length=2, max_length=80)
    languages: list[Literal['mr','hi','en','gu','kn']] = Field(min_length=1, max_length=5)
    specialty: dict[Literal['mr','en','hi'], str] = Field(min_length=1, max_length=3)


class MentorEdit(ListingEdit):
    role: Literal['mentor']
    industries: list[Industry] = Field(min_length=1, max_length=10)
    background: dict[Literal['mr','en','hi'], str] = Field(min_length=1, max_length=3)
    years: StrictInt = Field(ge=0, le=80)
    guidance: Literal['voice','whatsapp']
    availability: Literal['weekdays','weekends','evenings']


class SupplierEdit(ListingEdit):
    role: Literal['supplier']
    industry: Industry
    price: float = Field(strict=True, gt=0, le=10000000, allow_inf_nan=False)
    minimum: StrictInt = Field(ge=1, le=1000000)
    unit: Literal['piece','kg','litre','parcel','metre','set','session']
    delivery: Literal['delivery','pickup','both','remote']
    small_order: Literal[True, False]
