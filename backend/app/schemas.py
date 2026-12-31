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


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ConversationTurnRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatMessage] = Field(default_factory=list, max_length=24)
    language: Literal["mr", "hi", "en"] = "mr"
    synthetic_acknowledged: Literal[True]


class MemoryFieldState(BaseModel):
    value: str | int | list[str] | None = None
    status: Literal["unknown", "proposed", "confirmed"]
    provenance: Literal["founder", "ai_extracted", "signup"] | None = None
    updated_at: int | None = None


class MemorySignup(BaseModel):
    display_name: str
    city: str
    language: Literal["mr", "hi", "en"]


class FounderMemorySnapshot(BaseModel):
    signup: MemorySignup
    fields: dict[str, MemoryFieldState]
    proposed_fields: dict[str, str | int]
    confirmed_fields: dict[str, str | int]
    unknown_fields: list[str]
    profile_revision: int


class StoredMessage(BaseModel):
    id: str
    role: Literal["user", "assistant"]
    content: str
    language: Literal["mr", "hi", "en"]
    created_at: int


class ConversationStateResponse(BaseModel):
    mode: Literal["live"] = "live"
    messages: list[StoredMessage]
    memory: FounderMemorySnapshot
    profile_revision: int


class ConversationMemoryResponse(BaseModel):
    mode: Literal["live"] = "live"
    memory: FounderMemorySnapshot


class ConversationTurnResponse(BaseModel):
    mode: Literal["live"] = "live"
    reply: str
    language: Literal["mr", "hi", "en"]
    ready_for_summary: bool = False
    memory: FounderMemorySnapshot
    profile_revision: int
    assessment: dict | None = None


class AssessmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    language: Literal["mr", "hi", "en"] = "mr"


class AssessmentResponse(BaseModel):
    mode: Literal["live"] = "live"
    profile_revision: int
    status: Literal["incomplete", "loss_making", "break_even", "profitable"]
    business_type: str | None = None
    business_stage: str | None = None
    unit_economics: dict
    capital: dict
    demand: dict
    capacity: dict
    support_matches: list[dict]
    illustrative_data_notice: str
    missing_fields: list[str]
    pending_confirmation: dict[str, int] = Field(default_factory=dict)
    missing_questions: list[str]
    explanation: str
    explanation_mode: Literal["live", "deterministic"]
    seasonal_opportunities: str | None = None


class RoadmapMilestone(BaseModel):
    phase: str
    title: str
    goal: str


class RoadmapAction(BaseModel):
    id: str
    title: str
    why: str
    timeframe: str
    route: Literal["/network", "/capital", "/documents"] | None = None
    status: Literal["pending", "completed"]


class RoadmapData(BaseModel):
    profile_revision: int
    stale: bool
    language: Literal["mr", "hi", "en"]
    summary: str
    roadmap: list[RoadmapMilestone]
    actions: list[RoadmapAction]
    spoken_summary: str
    updated_at: int


class RoadmapResponse(BaseModel):
    mode: Literal["live"] = "live"
    roadmap: RoadmapData | None = None


class RoadmapRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    language: Literal["mr", "hi", "en"] = "mr"


class RoadmapActionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["pending", "completed"]


class SpeechRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=8000)
    language: Literal["mr", "hi", "en"] = "mr"
    pace: float = Field(default=1.0, ge=0.5, le=2.0)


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
