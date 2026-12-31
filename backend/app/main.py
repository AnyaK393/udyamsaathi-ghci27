import secrets
import time
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select, update, delete, inspect, text, or_
from sqlalchemy.exc import SQLAlchemyError, IntegrityError
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

from .db import (
    ConversationTurn,
    DocumentPack,
    DocumentScan,
    FounderMemoryField,
    FounderProfile,
    FounderRoadmap,
    FounderTask,
    Introduction,
    LoginSession,
    NetworkProfile,
    Notification,
    User,
    database,
    demo_path,
)
from .schemas import (
    ApiError,
    AssessmentRequest,
    AssessmentResponse,
    ConfirmFields,
    ConversationMemoryResponse,
    ConversationStateResponse,
    ConversationTurnRequest,
    ConversationTurnResponse,
    ErrorDetail,
    Extraction,
    ExtractText,
    FounderInfo,
    Health,
    Login,
    Signup,
    SessionInfo,
    SpeechRequest,
    Transcription,
    BusinessScenario,
    BusinessResponse,
    TaskUpdate,
    PilotInput,
    RoadmapActionUpdate,
    RoadmapRequest,
    RoadmapResponse,
    SchemeQuery,
    DocumentConfirm,
    IntroRequest,
    IntroDecision,
    NetworkOptIn,
)
from .security import hash_password, token_hash, valid_password
from .assessment import build_assessment
from .conversation import ConversationError, converse
from .memory import apply_memory_updates, serialize_memory
from .roadmap import RoadmapError, generate_and_save_roadmap, serialize_roadmap
from .tts import TtsError, synthesize
from .voice import MAX_BODY_BYTES, SttError, extract, parse_upload, transcribe, validate_patch
from .business import analyze, explain, task_list
from .capital import pilot, schemes
from .documents import MAX_BODY_BYTES as MAX_IMAGE_BODY_BYTES, approved_fields, checklist_for, parse_upload as parse_image_upload, render_pdf, scan_image, signature
from .network import CONSENT_VERSION, allowed_match, relevant_match, handoff_url, phone_for, public_intro, visible_profile

bearer = HTTPBearer(auto_error=False)
ERRORS = {
    401: ("UNAUTHENTICATED", "Sign in with valid demo credentials."),
    403: ("FORBIDDEN", "This account cannot perform that action."),
    404: ("NOT_FOUND", "Resource unavailable."),
    405: ("METHOD_NOT_ALLOWED", "Method unavailable."),
    409: ("STALE_REVISION", "Profile changed. Reload and retry."),
    413: ("UPLOAD_TOO_LARGE", "Upload exceeds the demo limit."),
    429: ("RATE_LIMITED", "Too many introduction requests."),
    422: ("INVALID_INPUT", "Check the request fields."),
    503: ("NOT_READY", "Demo backend is not ready."),
}


def error_response(status, code=None, message=None, *, retryable=None):
    default_code, default_message = ERRORS.get(status, ("REQUEST_FAILED", "The request could not be completed."))
    code, message = code or default_code, message or default_message
    body = ApiError(error=ErrorDetail(code=code, message=message, retryable=status == 503 if retryable is None else retryable),
                    request_id=uuid4())
    headers = {"WWW-Authenticate": "Bearer"} if status == 401 else {}
    return JSONResponse(body.model_dump(mode="json"), status_code=status, headers=headers)


def create_app(engine):
    app = FastAPI(title="UdyamSaathi demo API", version="0.5.0")
    with engine.begin() as connection:
        if "founder_profiles" in inspect(connection).get_table_names() and "confirmed_fields" not in {c["name"] for c in inspect(connection).get_columns("founder_profiles")}:
            connection.execute(text("ALTER TABLE founder_profiles ADD COLUMN confirmed_fields JSON NOT NULL DEFAULT '{}'"))

    FounderTask.__table__.create(engine, checkfirst=True)
    DocumentScan.__table__.create(engine, checkfirst=True)
    DocumentPack.__table__.create(engine, checkfirst=True)
    NetworkProfile.__table__.create(engine, checkfirst=True)
    Introduction.__table__.create(engine, checkfirst=True)
    Notification.__table__.create(engine, checkfirst=True)
    ConversationTurn.__table__.create(engine, checkfirst=True)
    FounderMemoryField.__table__.create(engine, checkfirst=True)
    FounderRoadmap.__table__.create(engine, checkfirst=True)

    def db_session():
        with Session(engine) as session:
            yield session

    def current_session(credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
                        db: Session = Depends(db_session)):
        if credentials:
            login = db.get(LoginSession, token_hash(credentials.credentials))
            if login and login.expires_at > time.time():
                return login
        raise HTTPException(401)

    def issue_session(user: User, db: Session):
        token = secrets.token_urlsafe(32)
        expiry = int(time.time()) + 3600
        db.add(LoginSession(token_hash=token_hash(token), user_id=user.id, expires_at=expiry))
        profile = db.get(NetworkProfile, user.id)
        db.commit()
        return SessionInfo(access_token=token, role=user.role, full_name=profile.display_name if profile else user.username,
                           language=profile.language if profile else 'mr',
                           expires_at=datetime.fromtimestamp(expiry, timezone.utc))

    @app.exception_handler(StarletteHTTPException)
    async def http_error(_request: Request, exc):
        return error_response(exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, _exc):
        return error_response(422)

    @app.exception_handler(SQLAlchemyError)
    async def unavailable(_request: Request, _exc):
        return error_response(503)

    @app.exception_handler(Exception)
    async def unexpected_error(_request: Request, _exc):
        return error_response(500)

    @app.get("/health", response_model=Health, responses={503: {"model": ApiError}})
    def health(db: Session = Depends(db_session)):
        founder_id = db.scalar(select(User.id).where(User.username == "sunita", User.role == "founder"))
        supplier_id = db.scalar(select(User.id).where(User.username == "supplier", User.role == "supplier"))
        if not founder_id or not supplier_id or db.get(FounderProfile, founder_id) is None:
            raise HTTPException(503)
        return Health(status="ready")

    @app.post("/api/v1/auth/login", response_model=SessionInfo,
              responses={s: {"model": ApiError} for s in (401, 422, 503)})
    def login(body: Login, db: Session = Depends(db_session)):
        user = db.scalar(select(User).where(User.username == body.username))
        if not user or not valid_password(body.password.get_secret_value(), user.password_hash):
            raise HTTPException(401)
        return issue_session(user, db)

    @app.post("/api/v1/auth/signup", response_model=SessionInfo, status_code=201,
              responses={s: {"model": ApiError} for s in (409, 422, 503)})
    def signup(body: Signup, db: Session = Depends(db_session)):
        if db.scalar(select(User.id).where(User.username == body.username)):
            return error_response(409, "USERNAME_TAKEN", "Choose another username.")
        user = User(username=body.username, password_hash=hash_password(body.password.get_secret_value()), role=body.role)
        try:
            db.add(user)
            db.flush()
            db.add(NetworkProfile(user_id=user.id, display_name=body.full_name, role=body.role,
                                  trade='', city=body.city, pin='', language=body.language,
                                  tag='User', opted_in=False, blocked=False))
            if body.role == 'founder':
                db.add(FounderProfile(founder_id=user.id, revision=0, confirmed_fields={}))
            db.flush()
            return issue_session(user, db)
        except IntegrityError:
            db.rollback()
            return error_response(409, "USERNAME_TAKEN", "Choose another username.")

    @app.delete("/api/v1/auth/session", status_code=204, responses={401: {"model": ApiError}})
    def logout(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        db.delete(login)
        db.commit()
        return Response(status_code=204)

    @app.get("/api/v1/founder", response_model=FounderInfo,
             responses={s: {"model": ApiError} for s in (401, 403, 503)})
    def founder(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        return FounderInfo(founder_id=profile.founder_id, profile_revision=profile.revision,
                          confirmed_fields=profile.confirmed_fields or {})

    @app.post("/api/v1/founder/confirm", response_model=FounderInfo,
              responses={s: {"model": ApiError} for s in (401, 403, 409, 422, 503)})
    def confirm(body: ConfirmFields, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        fields = validate_patch(body.fields)
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        if profile.revision != body.expected_revision:
            raise HTTPException(409)
        current = dict(profile.confirmed_fields or {})
        changed = any(current.get(name) != value for name, value in fields.items())
        current.update(fields)
        founder_id = login.user_id
        next_revision = body.expected_revision + 1
        result = db.execute(update(FounderProfile).where(FounderProfile.founder_id == founder_id, FounderProfile.revision == body.expected_revision).values(revision=next_revision, confirmed_fields=current))
        if result.rowcount != 1:
            db.rollback()
            raise HTTPException(409)
        if changed:
            db.execute(delete(FounderTask).where(FounderTask.founder_id == founder_id))
        db.commit()
        return FounderInfo(founder_id=founder_id, profile_revision=next_revision, confirmed_fields=current)

    @app.post("/api/v1/conversation/extract", response_model=Extraction,
              responses={s: {"model": ApiError} for s in (401, 403, 409, 422, 503)})
    def conversation_extract(body: ExtractText, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        if profile.revision != body.profile_revision:
            raise HTTPException(409)
        return extract(body.text, body.synthetic_acknowledged, body.language)

    @app.get("/api/v1/conversation", response_model=ConversationStateResponse,
             responses={s: {"model": ApiError} for s in (401, 403, 503)})
    def conversation_state(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        network = db.get(NetworkProfile, login.user_id)
        rows = db.scalars(
            select(ConversationTurn)
            .where(ConversationTurn.founder_id == login.user_id)
            .order_by(ConversationTurn.seq.asc())
        ).all()
        memory = serialize_memory(db, login.user_id, network)
        return {
            "mode": "live",
            "messages": [
                {
                    "id": row.id,
                    "role": row.role,
                    "content": row.content,
                    "language": row.language,
                    "created_at": row.created_at,
                }
                for row in rows
            ],
            "memory": memory,
            "profile_revision": memory["profile_revision"],
        }

    @app.get("/api/v1/conversation/memory", response_model=ConversationMemoryResponse,
             responses={s: {"model": ApiError} for s in (401, 403, 503)})
    def conversation_memory(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        network = db.get(NetworkProfile, login.user_id)
        return {"mode": "live", "memory": serialize_memory(db, login.user_id, network)}

    @app.post("/api/v1/conversation/turn", response_model=ConversationTurnResponse,
              responses={s: {"model": ApiError} for s in (401, 403, 422, 429, 502, 503)})
    def conversation_turn(body: ConversationTurnRequest, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        network = db.get(NetworkProfile, login.user_id)
        user = db.get(User, login.user_id)
        founder_name = network.display_name if network and network.display_name else (user.username if user else "Founder")
        city = network.city if network and network.city else ""

        stored_rows = db.scalars(
            select(ConversationTurn)
            .where(ConversationTurn.founder_id == login.user_id)
            .order_by(ConversationTurn.seq.asc())
        ).all()
        prior_history = (
            [{"role": row.role, "content": row.content} for row in stored_rows[-20:]]
            if stored_rows
            else [turn.model_dump() for turn in body.history]
        )
        memory_before = serialize_memory(db, login.user_id, network)
        try:
            result = converse(
                message=body.message,
                history=prior_history,
                language=body.language,
                founder_name=founder_name,
                city=city,
                known_fields=memory_before["confirmed_fields"],
                proposed_fields=memory_before["proposed_fields"],
            )
        except ConversationError as exc:
            return error_response(exc.status_code, exc.code, exc.message, retryable=exc.retryable)

        now = int(time.time())
        next_seq = (stored_rows[-1].seq + 1) if stored_rows else 1
        db.add(
            ConversationTurn(
                founder_id=login.user_id,
                seq=next_seq,
                role="user",
                content=body.message.strip(),
                language=body.language,
                created_at=now,
            )
        )
        db.add(
            ConversationTurn(
                founder_id=login.user_id,
                seq=next_seq + 1,
                role="assistant",
                content=result["reply"],
                language=body.language,
                created_at=now,
            )
        )
        changed, _ = apply_memory_updates(
            db,
            login.user_id,
            result.get("extracted_updates", {}),
            result.get("confirmed_updates", {}),
        )
        db.commit()
        memory_after = serialize_memory(db, login.user_id, network)
        recalculated = (
            build_assessment(db, login.user_id, body.language, include_ai_explanation=False)
            if changed
            else None
        )
        return {
            "mode": "live",
            "reply": result["reply"],
            "language": result["language"],
            "ready_for_summary": result["ready_for_summary"],
            "memory": memory_after,
            "profile_revision": memory_after["profile_revision"],
            "assessment": recalculated,
        }

    @app.post("/api/v1/conversation/assess", response_model=AssessmentResponse,
              responses={s: {"model": ApiError} for s in (401, 403, 422, 503)})
    def conversation_assess(body: AssessmentRequest, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        return build_assessment(db, login.user_id, body.language, include_ai_explanation=True)

    @app.get("/api/v1/conversation/roadmap", response_model=RoadmapResponse,
             responses={s: {"model": ApiError} for s in (401, 403, 503)})
    def get_roadmap(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        row = db.get(FounderRoadmap, login.user_id)
        return {"mode": "live", "roadmap": serialize_roadmap(row, profile.revision)}

    @app.post("/api/v1/conversation/roadmap", response_model=RoadmapResponse,
              responses={s: {"model": ApiError} for s in (401, 403, 422, 429, 502, 503)})
    def create_roadmap(body: RoadmapRequest, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        try:
            return {"mode": "live", "roadmap": generate_and_save_roadmap(db, login.user_id, body.language)}
        except RoadmapError as exc:
            return error_response(exc.status_code, exc.code, exc.message, retryable=exc.retryable)

    @app.patch("/api/v1/conversation/roadmap/actions/{action_id}", response_model=RoadmapResponse,
               responses={s: {"model": ApiError} for s in (401, 403, 404, 422, 503)})
    def update_roadmap_action(action_id: str, body: RoadmapActionUpdate, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        row = db.get(FounderRoadmap, login.user_id)
        if row is None:
            raise HTTPException(404)
        actions = list(row.actions_json or [])
        updated = False
        new_actions = []
        for item in actions:
            if item.get("id") == action_id:
                new_actions.append({**item, "status": body.status})
                updated = True
            else:
                new_actions.append(item)
        if not updated:
            raise HTTPException(404)
        row.actions_json = new_actions
        row.updated_at = int(time.time())
        db.commit()
        db.refresh(row)
        return {"mode": "live", "roadmap": serialize_roadmap(row, profile.revision)}

    @app.post("/api/v1/voice/transcribe", response_model=Transcription,
              responses={s: {"model": ApiError} for s in (401, 403, 413, 422, 429, 502, 503)})
    async def voice_transcribe(request: Request, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        if db.get(FounderProfile, login.user_id) is None:
            raise HTTPException(403)
        length = request.headers.get("content-length", "0")
        if not length.isdecimal():
            raise HTTPException(422)
        if int(length) > MAX_BODY_BYTES:
            raise HTTPException(413)
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > MAX_BODY_BYTES:
                raise HTTPException(413)
        try:
            return transcribe(*parse_upload(body, request.headers.get("content-type", "")))
        except SttError as exc:
            return error_response(exc.status_code, exc.code, exc.message, retryable=exc.retryable)

    @app.post("/api/v1/voice/speak",
              responses={200: {"content": {"audio/mpeg": {}}}, **{s: {"model": ApiError} for s in (401, 403, 422, 429, 502, 503)}})
    def voice_speak(body: SpeechRequest, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        if db.get(FounderProfile, login.user_id) is None:
            raise HTTPException(403)
        try:
            audio = synthesize(body.text, body.language, body.pace)
        except TtsError as exc:
            return error_response(exc.status_code, exc.code, exc.message, retryable=exc.retryable)
        return Response(
            audio,
            media_type="audio/mpeg",
            headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
        )

    @app.post("/api/v1/business/analyze")
    def business_analyze(body: BusinessScenario, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        if profile.revision != body.profile_revision:
            raise HTTPException(409)
        return analyze(profile.confirmed_fields or {}, body.scenario, profile.revision)

    @app.post("/api/v1/conversation/respond")
    def conversation_respond(body: BusinessResponse, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        if profile.revision != body.profile_revision:
            raise HTTPException(409)
        return {"mode": "live", "text": explain(analyze(profile.confirmed_fields or {}, body.scenario, profile.revision))}

    @app.get("/api/v1/tasks")
    def tasks(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        statuses = {t.task_id: t.status for t in db.scalars(select(FounderTask).where(FounderTask.founder_id == login.user_id))}
        return {"mode": "live", "tasks": task_list(profile.confirmed_fields or {}, statuses)}

    @app.patch("/api/v1/tasks/{task_id}")
    def update_task(task_id: str, body: TaskUpdate, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        if task_id not in {task["id"] for task in task_list(profile.confirmed_fields or {}, {})}:
            raise HTTPException(404)
        task = db.get(FounderTask, (login.user_id, task_id))
        if task is None:
            task = FounderTask(founder_id=login.user_id, task_id=task_id)
            db.add(task)
        task.status = body.status
        db.commit()
        return {"mode": "live", "id": task_id, "status": task.status}

    @app.post("/api/v1/business/pilot")
    def business_pilot(body: PilotInput, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        if profile.revision != body.profile_revision:
            raise HTTPException(409)
        confirmed_savings = (profile.confirmed_fields or {}).get("available_capital_paise")
        if confirmed_savings is not None and body.allocated_savings_paise > confirmed_savings:
            raise HTTPException(422)
        return pilot(body.model_dump(exclude={"profile_revision"}))

    @app.post("/api/v1/schemes/match")
    def match_schemes(body: SchemeQuery, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        if profile.revision != body.profile_revision:
            raise HTTPException(409)
        return schemes(body.loan_amount_paise)

    @app.post("/api/v1/documents/scan")
    async def document_scan(request: Request, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        if db.get(FounderProfile, login.user_id) is None:
            raise HTTPException(403)
        length = request.headers.get("content-length", "0")
        if not length.isdecimal():
            raise HTTPException(422)
        if int(length) > MAX_IMAGE_BODY_BYTES:
            raise HTTPException(413)
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > MAX_IMAGE_BODY_BYTES:
                raise HTTPException(413)
        image, kind = parse_image_upload(body, request.headers.get("content-type", ""))
        proposal = scan_image(image, kind)
        scan = DocumentScan(founder_id=login.user_id, document_type=kind,
                            proposed_fields=proposal['proposed_fields'], confirmed_fields={})
        db.add(scan)
        db.commit()
        return {"scan_id": scan.id, **proposal}

    @app.get("/api/v1/documents")
    def documents(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        if db.get(FounderProfile, login.user_id) is None:
            raise HTTPException(403)
        rows = db.scalars(select(DocumentScan).where(DocumentScan.founder_id == login.user_id)).all()
        return {"mode": "live", "documents": [{"scan_id": row.id, "document_type": row.document_type,
                "confirmation_state": row.status, "masked_reference": (row.confirmed_fields if row.status == 'confirmed' else row.proposed_fields).get('masked_reference'),
                "fields": row.confirmed_fields if row.status == 'confirmed' else row.proposed_fields} for row in rows]}

    @app.get("/api/v1/documents/checklist")
    def document_checklist(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        return {"mode": "live", "items": checklist_for(profile.confirmed_fields or {})}

    @app.post("/api/v1/documents/{scan_id}/confirm")
    def confirm_document(scan_id: str, body: DocumentConfirm, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        scan = db.get(DocumentScan, scan_id)
        if scan is None or scan.founder_id != login.user_id:
            raise HTTPException(404)
        if scan.status != 'proposed':
            raise HTTPException(409)
        scan.confirmed_fields = approved_fields(scan.document_type, body.fields)
        scan.status = 'confirmed'
        db.commit()
        return {"mode": "live", "scan_id": scan.id, "confirmation_state": scan.status,
                "masked_reference": scan.confirmed_fields.get('masked_reference'), "fields": scan.confirmed_fields}

    @app.delete("/api/v1/documents/{scan_id}", status_code=204)
    def delete_document(scan_id: str, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        scan = db.get(DocumentScan, scan_id)
        if scan is None or scan.founder_id != login.user_id:
            raise HTTPException(404)
        db.delete(scan)
        db.commit()
        return Response(status_code=204)

    @app.post("/api/v1/documents/packs")
    def create_pack(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(FounderProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        scans = db.scalars(select(DocumentScan).where(DocumentScan.founder_id == login.user_id)).all()
        pack = DocumentPack(founder_id=login.user_id, profile_revision=profile.revision,
                            document_signature=signature(profile, scans))
        db.add(pack)
        db.commit()
        return {"mode": "live", "pack_id": pack.id, "profile_revision": profile.revision,
                "download_path": f"/api/v1/documents/packs/{pack.id}/download"}

    @app.get("/api/v1/documents/packs/{pack_id}/download")
    def download_pack(pack_id: str, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        pack = db.get(DocumentPack, pack_id)
        if pack is None or pack.founder_id != login.user_id:
            raise HTTPException(404)
        profile = db.get(FounderProfile, login.user_id)
        scans = db.scalars(select(DocumentScan).where(DocumentScan.founder_id == login.user_id)).all()
        if profile.revision != pack.profile_revision or signature(profile, scans) != pack.document_signature:
            raise HTTPException(409)
        return Response(render_pdf(profile, scans), media_type='application/pdf',
                        headers={'Content-Disposition': 'attachment; filename="founder-readiness-pack.pdf"',
                                 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'})

    def active_intro(db, intro_id, user_id):
        intro = db.get(Introduction, intro_id)
        if intro is None or user_id not in (intro.sender_id, intro.recipient_id):
            raise HTTPException(404)
        if intro.status == 'PENDING' and intro.expires_at <= int(time.time()):
            intro.status = 'EXPIRED'
            intro.updated_at = int(time.time())
            db.commit()
        return intro

    def may_handoff(db, intro):
        if intro.status != 'ACCEPTED' or not intro.recipient_consent_at:
            return False
        sender = db.get(NetworkProfile, intro.sender_id)
        recipient = db.get(NetworkProfile, intro.recipient_id)
        return bool(sender and recipient and sender.opted_in and recipient.opted_in
                    and not sender.blocked and not recipient.blocked
                    and phone_for(db.get(User, intro.sender_id)) and phone_for(db.get(User, intro.recipient_id)))

    @app.get("/api/v1/network/profiles")
    def network_profiles(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        founder = db.get(NetworkProfile, login.user_id)
        if founder is None or founder.role != 'founder':
            raise HTTPException(403)
        profile = db.get(FounderProfile, login.user_id)
        facts = (profile.confirmed_fields or {}) if profile else {}
        idea = facts.get('business_type') or facts.get('product')
        rows = db.scalars(select(NetworkProfile)).all()
        return {"mode": "live", "profiles": [{**visible_profile(row), "match_reason": "Relevant expertise" if row.role == 'mentor' else "Relevant product in your city"} for row in rows if relevant_match(founder, row, idea)]}

    @app.get("/api/v1/network/me")
    def my_network_profile(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(NetworkProfile, login.user_id)
        if profile is None:
            raise HTTPException(404)
        return {"mode": "live", **visible_profile(profile), "opted_in": profile.opted_in}

    @app.patch("/api/v1/network/me")
    def network_opt_in(body: NetworkOptIn, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        profile = db.get(NetworkProfile, login.user_id)
        if profile is None:
            raise HTTPException(403)
        profile.opted_in = body.opted_in
        if not body.opted_in:
            now = int(time.time())
            active = db.scalars(select(Introduction).where(
                or_(Introduction.sender_id == login.user_id, Introduction.recipient_id == login.user_id),
                Introduction.status.in_(('PENDING', 'ACCEPTED')))).all()
            for intro in active:
                intro.status = ('REVOKED' if intro.status == 'ACCEPTED' else
                                'CANCELLED' if login.user_id == intro.sender_id else 'DECLINED')
                intro.updated_at = now
                other = intro.recipient_id if login.user_id == intro.sender_id else intro.sender_id
                db.add(Notification(user_id=other, intro_id=intro.id, event=intro.status, created_at=now))
        db.commit()
        return {"mode": "live", "opted_in": profile.opted_in}

    @app.post("/api/v1/network/requests")
    def request_intro(body: IntroRequest, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        sender = db.get(NetworkProfile, login.user_id)
        target_id = str(body.recipient_id)
        target = db.get(NetworkProfile, target_id)
        profile = db.get(FounderProfile, login.user_id) if sender and sender.role == 'founder' else None
        facts = (profile.confirmed_fields or {}) if profile else {}
        idea = facts.get('business_type') or facts.get('product')
        if sender is None or sender.role != 'founder' or not sender.opted_in or not target or not relevant_match(sender, target, idea):
            raise HTTPException(403)
        existing = db.scalar(select(Introduction).where(Introduction.sender_id == login.user_id,
                            Introduction.recipient_id == target_id, Introduction.status == 'PENDING'))
        if existing:
            existing = active_intro(db, existing.id, login.user_id)
            if existing.status == 'PENDING':
                return {"mode": "live", **public_intro(existing)}
        accepted = db.scalar(select(Introduction).where(Introduction.sender_id == login.user_id,
                             Introduction.recipient_id == target_id, Introduction.status == 'ACCEPTED'))
        if accepted:
            return {"mode": "live", **public_intro(accepted, may_handoff(db, accepted))}
        now = int(time.time())
        recent = db.scalars(select(Introduction).where(Introduction.sender_id == login.user_id,
                            Introduction.sender_consent_at > now - 86400)).all()
        if len(recent) >= 5:
            raise HTTPException(429)
        intro = Introduction(sender_id=login.user_id, recipient_id=target_id, purpose=body.purpose, consent_version=CONSENT_VERSION,
                             status='PENDING', sender_consent_at=now, recipient_consent_at=None,
                             updated_at=now, expires_at=now + 72 * 3600)
        try:
            db.add(intro)
            db.flush()
            db.add(Notification(user_id=target_id, intro_id=intro.id, event='NEW_REQUEST', created_at=now))
            db.commit()
        except IntegrityError:
            db.rollback()
            raise HTTPException(409)
        return {"mode": "live", **public_intro(intro)}

    @app.get("/api/v1/network/requests")
    def list_intros(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        rows = db.scalars(select(Introduction).where(or_(Introduction.sender_id == login.user_id,
                           Introduction.recipient_id == login.user_id))).all()
        return {"mode": "live", "requests": [{**public_intro(active_intro(db, row.id, login.user_id), may_handoff(db, row)),
                "other_profile": visible_profile(db.get(NetworkProfile, row.recipient_id if login.user_id == row.sender_id else row.sender_id))}
                for row in rows]}

    @app.get("/api/v1/notifications")
    def notifications(login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        rows = db.scalars(select(Notification).where(Notification.user_id == login.user_id)).all()
        return {"mode": "live", "notifications": [{"id": n.id, "intro_id": n.intro_id,
                "event": n.event, "created_at": n.created_at} for n in rows]}

    @app.post("/api/v1/network/requests/{intro_id}/decision")
    def decide_intro(intro_id: str, body: IntroDecision, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        intro = active_intro(db, intro_id, login.user_id)
        if login.user_id != intro.recipient_id:
            raise HTTPException(403)
        if body.decision == 'ACCEPTED' and not body.consent_to_exchange_contact:
            raise HTTPException(422)
        if body.decision == 'ACCEPTED':
            sender = db.get(NetworkProfile, intro.sender_id)
            recipient = db.get(NetworkProfile, intro.recipient_id)
            if not sender or not recipient or not sender.opted_in or not recipient.opted_in or sender.blocked or recipient.blocked:
                raise HTTPException(409)
        if intro.status == body.decision:
            return {"mode": "live", **public_intro(intro, may_handoff(db, intro))}
        if intro.status != 'PENDING':
            raise HTTPException(409)
        now = int(time.time())
        result = db.execute(update(Introduction).where(Introduction.id == intro.id, Introduction.status == 'PENDING')
                            .values(status=body.decision, recipient_consent_at=now if body.decision == 'ACCEPTED' else None, updated_at=now))
        if result.rowcount != 1:
            db.rollback()
            raise HTTPException(409)
        db.add(Notification(user_id=intro.sender_id, intro_id=intro.id, event=body.decision, created_at=now))
        db.commit()
        db.refresh(intro)
        return {"mode": "live", **public_intro(intro, may_handoff(db, intro))}

    @app.post("/api/v1/network/requests/{intro_id}/withdraw")
    def withdraw_intro(intro_id: str, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        intro = active_intro(db, intro_id, login.user_id)
        if intro.status in ('CANCELLED', 'REVOKED'):
            return {"mode": "live", **public_intro(intro)}
        if intro.status == 'PENDING' and login.user_id != intro.sender_id:
            raise HTTPException(403)
        desired = 'CANCELLED' if intro.status == 'PENDING' else 'REVOKED'
        if intro.status not in ('PENDING', 'ACCEPTED'):
            raise HTTPException(409)
        now = int(time.time())
        result = db.execute(update(Introduction).where(Introduction.id == intro.id, Introduction.status == intro.status)
                            .values(status=desired, updated_at=now))
        if result.rowcount != 1:
            db.rollback()
            raise HTTPException(409)
        other = intro.recipient_id if login.user_id == intro.sender_id else intro.sender_id
        db.add(Notification(user_id=other, intro_id=intro.id, event=desired, created_at=now))
        db.commit()
        db.refresh(intro)
        return {"mode": "live", **public_intro(intro)}

    @app.get("/api/v1/network/requests/{intro_id}/whatsapp")
    def whatsapp_handoff(intro_id: str, login: LoginSession = Depends(current_session), db: Session = Depends(db_session)):
        intro = active_intro(db, intro_id, login.user_id)
        if not may_handoff(db, intro):
            raise HTTPException(403)
        other = intro.recipient_id if login.user_id == intro.sender_id else intro.sender_id
        return {"mode": "live", "intro_id": intro.id, "url": handoff_url(db.get(User, other)),
                "already_disclosed_warning": "Contact shared outside the app cannot be recalled."}

    return app


app = create_app(database(demo_path()))
