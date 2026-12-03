import logging
import smtplib
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import ACCESS_COOKIE_NAME, CSRF_COOKIE_NAME, get_current_user
from app.api.serializers import serialize_user
from app.core.config import get_settings
from app.core.security import (
    create_access_token,
    generate_csrf_token,
    generate_reset_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.database.session import get_db
from app.models.user import PasswordResetToken, User
from app.schemas.auth import (
    AuthResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserResponse,
)
from app.services.demo_seed import seed_demo_workspace

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _set_csrf_cookie(response: Response, csrf_token: str) -> None:
    settings = get_settings()
    max_age = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=csrf_token,
        httponly=False,
        secure=settings.effective_cookie_secure,
        samesite=settings.effective_cookie_samesite,
        max_age=max_age,
        path="/",
    )
    response.headers["X-CSRF-Token"] = csrf_token


def _set_auth_cookies(response: Response, access_token: str, csrf_token: str) -> None:
    settings = get_settings()
    max_age = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite=settings.effective_cookie_samesite,
        max_age=max_age,
        path="/",
    )
    _set_csrf_cookie(response, csrf_token)


def _issue_auth_response(response: Response, user: User) -> AuthResponse:
    access_token = create_access_token(subject=str(user.id))
    csrf_token = generate_csrf_token()
    _set_auth_cookies(response, access_token, csrf_token)
    return AuthResponse(
        user=serialize_user(user),
        access_token=access_token,
        csrf_token=csrf_token,
    )


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        name=payload.name.strip(),
        email=email,
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    if payload.seed_demo:
        seed_demo_workspace(db, user)

    return _issue_auth_response(response, user)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated.",
        )
    return _issue_auth_response(response, user)


@router.post("/demo-login", response_model=AuthResponse)
def demo_login(response: Response, db: Session = Depends(get_db)):
    """Sign into the pre-configured demonstration workspace account."""
    demo_email = "demo@triage-ci.dev"
    user = db.query(User).filter(User.email == demo_email).first()
    if not user:
        user = User(
            name="Triage Demo Engineer",
            email=demo_email,
            hashed_password=hash_password("TriageDemo2026!"),
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    seed_demo_workspace(db, user)
    return _issue_auth_response(response, user)


@router.get("/csrf")
def get_csrf_token(request: Request, response: Response):
    """Issue or return the active CSRF token for cross-origin SPA clients."""
    csrf_token = request.cookies.get(CSRF_COOKIE_NAME)
    if not csrf_token:
        csrf_token = generate_csrf_token()
        _set_csrf_cookie(response, csrf_token)
    else:
        response.headers["X-CSRF-Token"] = csrf_token
    return {"csrf_token": csrf_token}


@router.post("/logout")
def logout(response: Response):
    settings = get_settings()
    response.delete_cookie(
        ACCESS_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=settings.effective_cookie_secure,
        samesite=settings.effective_cookie_samesite,
    )
    response.delete_cookie(
        CSRF_COOKIE_NAME,
        path="/",
        httponly=False,
        secure=settings.effective_cookie_secure,
        samesite=settings.effective_cookie_samesite,
    )
    return {"message": "Logged out successfully."}


@router.get("/me", response_model=UserResponse)
def get_me(
    request: Request,
    response: Response,
    current_user: User = Depends(get_current_user),
):
    if ACCESS_COOKIE_NAME in request.cookies:
        csrf_token = request.cookies.get(CSRF_COOKIE_NAME)
        if not csrf_token:
            csrf_token = generate_csrf_token()
            _set_csrf_cookie(response, csrf_token)
        else:
            response.headers["X-CSRF-Token"] = csrf_token
    return serialize_user(current_user)


@router.patch("/profile", response_model=UserResponse)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.name is not None:
        current_user.name = payload.name.strip()
    if payload.preferred_theme is not None:
        current_user.preferred_theme = payload.preferred_theme
    if payload.flaky_min_runs is not None:
        current_user.flaky_min_runs = payload.flaky_min_runs
    db.commit()
    db.refresh(current_user)
    return serialize_user(current_user)


@router.post("/change-password")
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    current_user.hashed_password = hash_password(payload.new_password)
    db.commit()
    return {"message": "Password updated successfully."}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    settings = get_settings()
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()

    # Always return generic message to avoid user enumeration
    generic_msg = "If an account exists for that email, password reset instructions have been generated."
    if not user:
        return {"message": generic_msg, "email_configured": bool(settings.SMTP_HOST)}

    raw_token = generate_reset_token()
    reset_entry = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_token(raw_token),
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
        used=False,
    )
    db.add(reset_entry)
    db.commit()

    reset_url = f"{settings.FRONTEND_URL}/reset-password?token={raw_token}"
    if settings.SMTP_HOST:
        try:
            msg = EmailMessage()
            msg["Subject"] = "Triage Password Reset"
            msg["From"] = settings.SMTP_FROM_EMAIL
            msg["To"] = user.email
            msg.set_content(f"Reset your Triage password using this link (valid 30 min): {reset_url}")
            with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as server:
                server.starttls()
                if settings.SMTP_USER and settings.SMTP_PASSWORD:
                    server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
                server.send_message(msg)
        except Exception as exc:
            logger.warning("Failed to send password reset email: %s", exc)
        return {"message": generic_msg, "email_configured": True}

    # In development without SMTP configured, return reset token for local testing
    if settings.DEBUG and not settings.is_production:
        return {
            "message": generic_msg,
            "email_configured": False,
            "dev_reset_token": raw_token,
        }
    return {"message": generic_msg, "email_configured": False}


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    token_hash = hash_token(payload.token)
    entry = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash, PasswordResetToken.used.is_(False))
        .first()
    )
    if not entry:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token.")

    expires_at = entry.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Reset token has expired.")

    user = db.query(User).filter(User.id == entry.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    user.hashed_password = hash_password(payload.new_password)
    entry.used = True
    db.commit()
    return {"message": "Password reset successfully. You can now log in."}
