import secrets
import time
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.exceptions import HTTPException as StarletteHTTPException

from .db import FounderProfile, LoginSession, User, database, demo_path
from .schemas import ApiError, ErrorDetail, FounderInfo, Health, Login, SessionInfo
from .security import token_hash, valid_password

bearer = HTTPBearer(auto_error=False)
ERRORS = {
    401: ("UNAUTHENTICATED", "Sign in with valid demo credentials."),
    403: ("FORBIDDEN", "This account cannot perform that action."),
    404: ("NOT_FOUND", "Resource unavailable."),
    405: ("METHOD_NOT_ALLOWED", "Method unavailable."),
    422: ("INVALID_INPUT", "Check the request fields."),
    503: ("NOT_READY", "Demo backend is not ready."),
}


def error_response(status):
    code, message = ERRORS.get(status, ("REQUEST_FAILED", "The request could not be completed."))
    body = ApiError(error=ErrorDetail(code=code, message=message, retryable=status == 503),
                    request_id=uuid4())
    headers = {"WWW-Authenticate": "Bearer"} if status == 401 else {}
    return JSONResponse(body.model_dump(mode="json"), status_code=status, headers=headers)


def create_app(engine):
    app = FastAPI(title="UdyamSaathi demo API", version="0.1.0")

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
        token = secrets.token_urlsafe(32)
        expiry = int(time.time()) + 3600
        db.add(LoginSession(token_hash=token_hash(token), user_id=user.id, expires_at=expiry))
        role = user.role
        db.commit()
        return SessionInfo(access_token=token, role=role,
                           expires_at=datetime.fromtimestamp(expiry, timezone.utc))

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
                          confirmed_fields={})

    return app


app = create_app(database(demo_path()))
