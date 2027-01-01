"""End-to-end HTTPS smoke test for a deployed Ankur backend (Railway or container).

Usage:
  python scripts/verify_deployment.py https://your-app.up.railway.app
  python scripts/verify_deployment.py https://your-app.up.railway.app --check-persistence
  python scripts/verify_deployment.py https://your-app.up.railway.app --test-ai
"""
import argparse
import io
import sys

import httpx
from PIL import Image, ImageDraw, ImageFont

PERSIST_USER = "dep02_verify_user"
PERSIST_PASS = "VerifyPass123!"


def make_fixture_png() -> bytes:
    img = Image.new("RGB", (960, 320), "white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default(size=26)
    lines = [
        "DEMO AADHAAR FIXTURE",
        "Name: Asha Verify",
        "DOB: 12/05/1990",
        "1234 5678 9012",
    ]
    for i, line in enumerate(lines):
        draw.text((24, 24 + i * 48), line, fill="black", font=font)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("base_url", help="Public HTTPS origin (no trailing slash)")
    parser.add_argument("--check-persistence", action="store_true",
                        help="Verify user & data created by a prior run survived a restart")
    parser.add_argument("--test-ai", action="store_true",
                        help="Exercise live Gemini conversation and Sarvam TTS (consumes quota)")
    args = parser.parse_args()

    base = args.base_url.rstrip("/")
    if not base.startswith("https://") and not base.startswith("http://127.0.0.1"):
        raise SystemExit("ERROR: Use https:// for hosted verification.")

    with httpx.Client(base_url=base, timeout=45.0) as c:
        health = c.get("/health")
        assert health.status_code == 200 and health.json() == {"status": "ready", "synthetic_only": True}, health.text
        print("PASS /health:", health.json())

        if args.check_persistence:
            login = c.post("/api/v1/auth/login", json={"username": PERSIST_USER, "password": PERSIST_PASS})
            assert login.status_code == 200, f"Login failed after restart: {login.status_code}"
            h = {"Authorization": "Bearer " + login.json()["access_token"]}
            prof = c.get("/api/v1/founder", headers=h).json()
            assert prof["confirmed_fields"].get("funding_need_paise") == 15000000, prof
            rep = c.get("/api/v1/documents/report", headers=h).json()["report"]
            assert rep is not None, "Report missing after restart"
            print("PASS persistence verified across restart!")
            return

        # Seeded Sunita login
        s_login = c.post("/api/v1/auth/login", json={"username": "sunita", "password": "demo123"})
        assert s_login.status_code == 200, f"Sunita login failed: {s_login.status_code}"
        sh = {"Authorization": "Bearer " + s_login.json()["access_token"]}
        print("PASS auth (sunita)")

        # Isolated verification founder (signup or login if already present)
        up = c.post("/api/v1/auth/signup", json={
            "full_name": "Verify Founder",
            "username": PERSIST_USER,
            "password": PERSIST_PASS,
            "city": "Pune",
            "role": "founder",
            "language": "mr",
        })
        if up.status_code == 409:
            up = c.post("/api/v1/auth/login", json={"username": PERSIST_USER, "password": PERSIST_PASS})
        assert up.status_code in (200, 201), up.text
        nh = {"Authorization": "Bearer " + up.json()["access_token"]}
        print("PASS auth (verification founder)")

        # Schemes, Network, Co-Founder
        schemes = c.get("/api/v1/schemes", headers=sh)
        assert schemes.status_code == 200 and len(schemes.json()["schemes"]) >= 1
        print("PASS schemes:", len(schemes.json()["schemes"]))

        net = c.get("/api/v1/network/profiles", headers=sh)
        assert net.status_code == 200 and len(net.json()["directory"]) > 0
        print("PASS network:", len(net.json()["directory"]), "directory entries")

        rev = c.get("/api/v1/founder", headers=nh).json()["profile_revision"]
        plan = c.post("/api/v1/capital/plan", headers=nh, json={
            "funding_need_paise": 15000000,
            "own_contribution_paise": 2000000,
            "business_stage": "new",
            "expected_revision": rev,
        })
        assert plan.status_code == 200, plan.text
        print("PASS capital plan")

        # OCR
        scan = c.post(
            "/api/v1/documents/scan",
            headers=nh,
            files={"image": ("demo.png", make_fixture_png(), "image/png")},
            data={"document_type": "aadhaar", "demo_acknowledged": "true"},
        )
        assert scan.status_code == 200, scan.text
        assert scan.json().get("masked_reference") == "XXXX XXXX 9012"
        assert "1234 5678 9012" not in scan.text
        print("PASS OCR:", scan.json().get("proposed_fields"))

        # Business Report PDF
        rep = c.post("/api/v1/documents/report", headers=nh)
        assert rep.status_code == 200, rep.text
        pdf = c.get(rep.json()["report"]["download_path"], headers=nh)
        assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF-")
        print("PASS Business Report PDF:", len(pdf.content), "bytes")

        # Guidance Sheet PDF
        sheet = c.get("/api/v1/documents/guidance/udyam/sheet", headers=nh)
        assert sheet.status_code == 200 and sheet.content.startswith(b"%PDF-")
        print("PASS Guidance Sheet PDF:", len(sheet.content), "bytes")

        if args.test_ai:
            turn = c.post("/api/v1/conversation/turn", headers=nh, json={
                "message": "मला पापड विकायचे आहेत.",
                "history": [],
                "language": "mr",
                "synthetic_acknowledged": True,
            })
            assert turn.status_code == 200, turn.text
            print("PASS Gemini conversation turn")

            tts = c.post("/api/v1/voice/speak", headers=nh, json={
                "text": "नमस्कार! अंकुरमध्ये आपले स्वागत आहे.",
                "language": "mr",
                "pace": 1.0,
            })
            assert tts.status_code == 200 and tts.headers.get("content-type", "").startswith("audio/mpeg"), tts.text
            print("PASS Sarvam TTS:", len(tts.content), "bytes")

        print("ALL CHECKS PASSED")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"FAILED: {exc}", file=sys.stderr)
        raise SystemExit(1)
