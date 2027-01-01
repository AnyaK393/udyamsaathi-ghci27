"""Local synthetic OCR and escaped PDF data. No raw image or raw OCR persistence."""
import hashlib
import io
import json
import re
import subprocess
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from email.parser import BytesParser
from email.policy import default
from html import escape
from pathlib import Path
from string import Template

from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError
from weasyprint import HTML

from .business import analyze
from .network import category_for

MAX_IMAGE_BYTES = 5_000_000
MAX_BODY_BYTES = 5_100_000
Image.MAX_IMAGE_PIXELS = 10_000_000
DEVANAGARI_DIGITS = str.maketrans('०१२३४५६७८९', '0123456789')
TYPES = {'aadhaar', 'pan', 'utility', 'quotation'}
FIELDS = {
    'aadhaar': {'masked_reference', 'name', 'date_of_birth', 'address'},
    'pan': {'masked_reference', 'name', 'date_of_birth'},
    'utility': {'masked_reference', 'coarse_location'},
    'quotation': {'masked_reference', 'supplier_name', 'amount_paise'},
}
EXPECTED_IDENTITY_FIELDS = {
    'aadhaar': ('name', 'date_of_birth', 'address', 'masked_reference'),
    'pan': ('name', 'date_of_birth', 'masked_reference'),
}

DEMO_MARKER_RE = re.compile(
    r'\b(?:DEMO|SYNTHETIC|SAMPLE|SPECIMEN|DUMMY)\b|नमुना|नमूना',
    re.I,
)
FULL_AADHAAR_RE = re.compile(r'(?<!\d)(?:\d[ -]?){12}(?!\d)')
MASKED_AADHAAR_RE = re.compile(r'(?<!\d)(?:[Xx*][ -]?){8}(\d{4})(?!\d)')
FULL_PAN_RE = re.compile(r'\b[A-Z]{5}\d{4}[A-Z]\b')
MASKED_PAN_RE = re.compile(r'\b[X*]{5}(\d{4})[X*]\b', re.I)

AADHAAR_CUE_RE = re.compile(
    r'\b(?:aadhaar|aadhar|uidai|unique\s+identification|mera\s+aadhaar)\b|आधार',
    re.I,
)
PAN_CUE_RE = re.compile(
    r'\b(?:permanent\s+account\s+number|income\s+tax|pan\s*(?:card|no|number|:))\b|आयकर|स्थायी\s+लेखा',
    re.I,
)

DATE_FULL_RE = re.compile(r'\b(\d{1,2})[./\-](\d{1,2})[./\-](\d{4})\b')
DATE_ISO_RE = re.compile(r'\b(\d{4})[./\-](\d{1,2})[./\-](\d{1,2})\b')
YEAR_OF_BIRTH_RE = re.compile(
    r'(?:year\s+of\s+birth|yob|जन्म\s*(?:वर्ष|साल))\s*[:\-]?\s*(\d{4})\b',
    re.I,
)
DOB_LABEL_RE = re.compile(
    r'(?:d\.?\s*o\.?\s*b\.?|date\s+of\s+birth|birth\s+date|जन्म\s*(?:तारीख|तिथि|दिनांक))\s*[:\-]?\s*(.*)',
    re.I,
)
NAME_LABEL_RE = re.compile(
    r'^[^\w\u0900-\u097F]*(?:full\s+)?(?:name|नाव|नाम)\s*[:\-]\s*(.*)$',
    re.I,
)
FATHER_LABEL_RE = re.compile(
    r'(?:father|mother|husband|wife|s/o|d/o|w/o|c/o|पित्या|पिता|पति|पालक|पुत्र|पुत्री)',
    re.I,
)
ADDRESS_LABEL_RE = re.compile(
    r'^[^\w\u0900-\u097F]*(?:address|addr|पत्ता|पता)\s*[:\-]?\s*(.*)$',
    re.I,
)
BOILERPLATE_RE = re.compile(
    r'(?:government|govt|india|unique|identification|authority|income\s+tax|department|'
    r'permanent|account|number|aadhaar|aadhar|uidai|demo|synthetic|sample|specimen|dummy|'
    r'not\s+valid|fictional|male|female|transgender|signature|help@|www\.|http|'
    r'भारत\s*सरकार|आयकर|आधार|नमुना|नमूना|पुरुष|महिला|स्त्री|हस्ताक्षर|जन्म|पत्ता|पता)',
    re.I,
)
ADDRESS_STOP_RE = re.compile(
    r'(?:^\s*(?:vid|aadhaar|aadhar|pan|dob|date\s+of\s+birth|signature|demo|synthetic|sample|specimen|dummy)\b|'
    r'^\s*(?:[Xx*][ -]?){8}\d{4}\s*$|^\s*(?:\d[ -]?){12}\s*$)',
    re.I,
)


class DocumentScanError(HTTPException):
    """Structured HTTPException for OCR/upload failures without leaking image content."""

    def __init__(self, status_code: int, code: str, message: str, *, retryable: bool = False):
        super().__init__(status_code=status_code, detail=message)
        self.code = code
        self.message = message
        self.retryable = retryable


def checklist_for(fields):
    category = category_for(fields.get('business_type') or fields.get('product'))
    rows = [
        {'title': 'Udyam registration', 'why': 'Check whether voluntary MSME registration applies.', 'url': 'https://udyamregistration.gov.in/'},
        {'title': 'Bank documents', 'why': 'Confirm the bank\'s current business and identity requirements.', 'url': 'https://www.rbi.org.in/'},
    ]
    if category == 'food':
        rows.append({'title': 'FSSAI food registration', 'why': 'Check the applicable food business registration category.', 'url': 'https://foscos.fssai.gov.in/'})
    return rows


def parse_upload(body, content_type):
    if not content_type.lower().startswith('multipart/form-data;'):
        raise DocumentScanError(422, 'INVALID_UPLOAD', 'Upload must be multipart form data.')
    msg = BytesParser(policy=default).parsebytes(
        ('Content-Type: ' + content_type + '\r\nMIME-Version: 1.0\r\n\r\n').encode() + body
    )
    parts = {p.get_param('name', header='content-disposition'): p for p in msg.iter_parts()}
    if not {'image', 'document_type', 'demo_acknowledged'} <= parts.keys():
        raise DocumentScanError(422, 'INVALID_UPLOAD', 'Image, document type, and sample acknowledgement are required.')
    kind = parts['document_type'].get_content()
    ack = parts['demo_acknowledged'].get_content()
    if not isinstance(kind, str) or not isinstance(ack, str):
        raise DocumentScanError(422, 'INVALID_UPLOAD', 'Invalid document type or acknowledgement.')
    kind = kind.strip()
    ack = ack.strip()
    image = parts['image'].get_payload(decode=True)
    mime = parts['image'].get_content_type().lower()
    if kind not in TYPES or ack != 'true' or not image or len(image) > MAX_IMAGE_BYTES or mime not in {'image/jpeg', 'image/png'}:
        raise DocumentScanError(422, 'INVALID_UPLOAD', 'Use a valid JPEG or PNG demo sample under 5 MB.')
    return image, kind


def _prepare_ocr_png(image: bytes) -> bytes:
    """Normalize orientation and contrast purely in memory; returns PNG bytes for Tesseract."""
    with Image.open(io.BytesIO(image)) as source:
        if source.format not in {'JPEG', 'PNG'}:
            raise DocumentScanError(422, 'INVALID_UPLOAD', 'Only JPEG and PNG images are supported.')
        if source.width * source.height > 10_000_000:
            raise DocumentScanError(413, 'UPLOAD_TOO_LARGE', 'Image resolution exceeds the demo limit.')
        prepared = ImageOps.exif_transpose(source)
        gray = ImageOps.grayscale(prepared)
        enhanced = ImageOps.autocontrast(gray, cutoff=1)
        output = io.BytesIO()
        enhanced.save(output, format='PNG')
        return output.getvalue()


def _run_tesseract(png_bytes: bytes, psm: str | None = None) -> str:
    cmd = ['tesseract', 'stdin', 'stdout', '-l', 'eng+mar+hin']
    if psm:
        cmd.extend(['--psm', psm])
    result = subprocess.run(cmd, input=png_bytes, capture_output=True, timeout=15, check=True)
    return result.stdout.decode('utf-8', errors='replace')[:12_000]


def _normalize_date(text: str) -> str | None:
    match = DATE_FULL_RE.search(text)
    if match:
        day, month, year = int(match.group(1)), int(match.group(2)), int(match.group(3))
        if _valid_date(day, month, year):
            return f'{day:02d}/{month:02d}/{year:04d}'
    iso = DATE_ISO_RE.search(text)
    if iso:
        year, month, day = int(iso.group(1)), int(iso.group(2)), int(iso.group(3))
        if _valid_date(day, month, year):
            return f'{day:02d}/{month:02d}/{year:04d}'
    return None


def _valid_date(day: int, month: int, year: int) -> bool:
    if not (1900 <= year <= 2100):
        return False
    try:
        datetime(year, month, day)
        return True
    except ValueError:
        return False


def _scrub_identifiers(text: str) -> str:
    cleaned = FULL_AADHAAR_RE.sub('', text)
    cleaned = MASKED_AADHAAR_RE.sub('', cleaned)
    cleaned = FULL_PAN_RE.sub('', cleaned)
    cleaned = MASKED_PAN_RE.sub('', cleaned)
    cleaned = re.sub(r'\d{10,}', '', cleaned)
    cleaned = re.sub(r'\S+@\S+', '', cleaned)
    cleaned = re.sub(r'\s+', ' ', cleaned).strip(' ,;:-|')
    return cleaned


def _clean_name_candidate(raw: str) -> str | None:
    candidate = re.sub(r'[^\w\s.\'\u0900-\u097F-]', ' ', raw)
    candidate = re.sub(r'\s+', ' ', candidate).strip(' .-:')
    if not candidate or len(candidate) < 2 or len(candidate) > 100:
        return None
    if any(ch.isdigit() for ch in candidate) or '@' in candidate:
        return None
    if BOILERPLATE_RE.search(candidate) or FATHER_LABEL_RE.search(candidate):
        return None
    alpha_count = sum(ch.isalpha() or ('\u0900' <= ch <= '\u097F') for ch in candidate)
    if alpha_count < 2:
        return None
    return candidate


def _extract_name(lines: list[str]) -> str | None:
    for idx, line in enumerate(lines):
        if FATHER_LABEL_RE.search(line):
            continue
        match = NAME_LABEL_RE.match(line)
        if match:
            after = match.group(1).strip()
            cleaned = _clean_name_candidate(after)
            if cleaned:
                return cleaned
            if not after and idx + 1 < len(lines):
                next_cleaned = _clean_name_candidate(lines[idx + 1])
                if next_cleaned:
                    return next_cleaned
    # Fallback: line immediately preceding a DOB line if it cleanly looks like a person's name.
    for idx, line in enumerate(lines):
        if idx > 0 and (DOB_LABEL_RE.search(line) or YEAR_OF_BIRTH_RE.search(line)):
            prev = lines[idx - 1]
            if not FATHER_LABEL_RE.search(prev):
                cleaned = _clean_name_candidate(prev)
                if cleaned:
                    return cleaned
    return None


def _extract_dob(normalized_lines: list[str]) -> str | None:
    for idx, line in enumerate(normalized_lines):
        match = DOB_LABEL_RE.search(line)
        if match:
            date = _normalize_date(match.group(1))
            if date:
                return date
            if idx + 1 < len(normalized_lines):
                next_date = _normalize_date(normalized_lines[idx + 1])
                if next_date:
                    return next_date
        yob = YEAR_OF_BIRTH_RE.search(line)
        if yob:
            year = int(yob.group(1))
            if 1900 <= year <= 2100:
                return str(year)
    for line in normalized_lines:
        date = _normalize_date(line)
        if date:
            return date
    return None


def _extract_address(normalized_lines: list[str]) -> str | None:
    for idx, line in enumerate(normalized_lines):
        match = ADDRESS_LABEL_RE.match(line)
        if not match:
            continue
        parts = []
        first = _scrub_identifiers(match.group(1))
        if first and not BOILERPLATE_RE.fullmatch(first):
            parts.append(first)
        for follow in normalized_lines[idx + 1: idx + 5]:
            if not follow.strip() or ADDRESS_STOP_RE.search(follow):
                break
            cleaned = _scrub_identifiers(follow)
            if not cleaned:
                break
            if re.search(r'\b(?:male|female|transgender|पुरुष|महिला|स्त्री)\b', cleaned, re.I):
                break
            parts.append(cleaned)
            if re.search(r'\b\d{6}\b', cleaned):
                break
        address = ', '.join(part.strip(' ,;') for part in parts if part.strip(' ,;'))
        address = re.sub(r',\s*,+', ', ', address).strip(' ,;')
        if len(address) >= 4:
            return address[:250]
    return None


def _check_document_type(raw: str, normalized: str, kind: str) -> None:
    if kind not in {'aadhaar', 'pan'}:
        return
    has_aadhaar_cue = bool(AADHAAR_CUE_RE.search(normalized))
    has_pan_cue = bool(PAN_CUE_RE.search(normalized))
    has_aadhaar_num = bool(FULL_AADHAAR_RE.search(normalized) or MASKED_AADHAAR_RE.search(normalized))
    has_pan_num = bool(FULL_PAN_RE.search(raw) or MASKED_PAN_RE.search(raw))
    if kind == 'aadhaar' and (has_pan_cue or has_pan_num) and not (has_aadhaar_cue or has_aadhaar_num):
        raise DocumentScanError(
            422,
            'WRONG_DOCUMENT_TYPE',
            'Selected Aadhaar, but the image appears to be a PAN sample.',
        )
    if kind == 'pan' and (has_aadhaar_cue or has_aadhaar_num) and not (has_pan_cue or has_pan_num):
        raise DocumentScanError(
            422,
            'WRONG_DOCUMENT_TYPE',
            'Selected PAN, but the image appears to be an Aadhaar sample.',
        )


def _extract_fields(raw: str, normalized: str, kind: str) -> dict:
    fields: dict = {}
    lines = [line.strip() for line in raw.splitlines() if line.strip()]
    normalized_lines = [line.strip() for line in normalized.splitlines() if line.strip()]

    if kind == 'aadhaar':
        match = re.search(r'(?<!\d)(?:(?:\d[ -]?){8}|(?:[Xx*][ -]?){8})(\d{4})(?!\d)', normalized)
        if match:
            fields['masked_reference'] = 'XXXX XXXX ' + match.group(1)
        name = _extract_name(lines)
        if name:
            fields['name'] = name
        dob = _extract_dob(normalized_lines)
        if dob:
            fields['date_of_birth'] = dob
        address = _extract_address(normalized_lines)
        if address:
            fields['address'] = address
    elif kind == 'pan':
        match = FULL_PAN_RE.search(raw) or MASKED_PAN_RE.search(raw)
        if match:
            digits = match.group(0)[5:9] if FULL_PAN_RE.fullmatch(match.group(0)) else match.group(1)
            fields['masked_reference'] = 'XXXXX' + digits + 'X'
        name = _extract_name(lines)
        if name:
            fields['name'] = name
        dob = _extract_dob(normalized_lines)
        if dob:
            fields['date_of_birth'] = dob
    elif kind == 'utility':
        fields['masked_reference'] = 'UTILITY DEMO'
    else:
        fields['masked_reference'] = 'QUOTE DEMO'
        match = re.search(r'(?:₹|Rs\.?\s*)(\d[\d,]*(?:\.\d{1,2})?)', normalized, re.I)
        if match:
            try:
                amount = int((Decimal(match.group(1).replace(',', '')) * 100).to_integral_exact())
                if 0 <= amount <= 10_000_000_000:
                    fields['amount_paise'] = amount
            except (InvalidOperation, ValueError):
                pass
    return fields


def scan_image(image, kind):
    png_bytes = b''
    raw = ''
    try:
        png_bytes = _prepare_ocr_png(image)
        raw = _run_tesseract(png_bytes)
        if len(re.sub(r'\s+', '', raw)) < 12:
            alt = _run_tesseract(png_bytes, psm='6')
            if len(re.sub(r'\s+', '', alt)) > len(re.sub(r'\s+', '', raw)):
                raw = alt
    except DocumentScanError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError):
        raise DocumentScanError(422, 'UNREADABLE_IMAGE', 'Could not read image. Retake a clear photo.', retryable=True)
    except subprocess.TimeoutExpired:
        raise DocumentScanError(503, 'OCR_TIMEOUT', 'OCR timed out. Retry with a clearer cropped image.', retryable=True)
    except (FileNotFoundError, subprocess.SubprocessError):
        raise DocumentScanError(503, 'OCR_UNAVAILABLE', 'OCR service is unavailable.', retryable=True)
    finally:
        png_bytes = b''

    readable_chars = sum(ch.isalnum() or ('\u0900' <= ch <= '\u097F') for ch in raw)
    if readable_chars < 6:
        raise DocumentScanError(
            422,
            'UNREADABLE_IMAGE',
            'Image is blurry or unreadable. Retake with good lighting.',
            retryable=True,
        )
    if not DEMO_MARKER_RE.search(raw):
        raise DocumentScanError(
            422,
            'UNMARKED_SAMPLE',
            'Use a fictional image clearly marked DEMO, SAMPLE, SYNTHETIC, or SPECIMEN.',
        )
    normalized = raw.translate(DEVANAGARI_DIGITS)
    _check_document_type(raw, normalized, kind)
    fields = _extract_fields(raw, normalized, kind)
    expected = EXPECTED_IDENTITY_FIELDS.get(kind, ())
    missing = [key for key in expected if key not in fields]
    warnings = []
    if kind in EXPECTED_IDENTITY_FIELDS and not fields:
        warnings.append('NO_FIELDS_EXTRACTED')
    elif missing:
        warnings.append('PARTIAL_EXTRACTION')
    return {
        'document_type': kind,
        'confirmation_state': 'proposed',
        'proposed_fields': fields,
        'masked_reference': fields.get('masked_reference'),
        'missing_fields': missing,
        'warnings': warnings,
        'needs_review': True,
        'mode': 'live',
    }


def approved_fields(kind, fields):
    if not fields or set(fields) - FIELDS[kind]:
        raise DocumentScanError(422, 'INVALID_INPUT', 'Check the reviewed document fields.')
    if kind in {'aadhaar', 'pan'} and 'masked_reference' not in fields:
        raise DocumentScanError(422, 'INVALID_INPUT', 'Enter the last 4 digits to save a masked reference.')
    checked = {}
    for name, value in fields.items():
        if name == 'amount_paise':
            if type(value) is not int or not 0 <= value <= 10_000_000_000:
                raise DocumentScanError(422, 'INVALID_INPUT', 'Invalid quotation amount.')
            checked[name] = value
        elif not isinstance(value, str):
            raise DocumentScanError(422, 'INVALID_INPUT', 'Reviewed field must be text.')
        else:
            trimmed = value.strip()
            if not trimmed or any(ord(ch) < 32 for ch in trimmed):
                raise DocumentScanError(422, 'INVALID_INPUT', 'Check the reviewed field values.')
            if '@' in trimmed:
                raise DocumentScanError(422, 'INVALID_INPUT', 'Do not enter email addresses.')
            if name == 'masked_reference':
                pattern = {
                    'aadhaar': r'XXXX XXXX \d{4}',
                    'pan': r'XXXXX\d{4}X',
                    'utility': r'UTILITY DEMO',
                    'quotation': r'QUOTE DEMO',
                }[kind]
                if not re.fullmatch(pattern, trimmed):
                    raise DocumentScanError(422, 'INVALID_INPUT', 'Reference must stay masked.')
                checked[name] = trimmed
            elif FULL_PAN_RE.search(trimmed) or FULL_AADHAAR_RE.search(trimmed) or re.search(r'\d{10,}', trimmed):
                raise DocumentScanError(422, 'INVALID_INPUT', 'Do not enter full ID numbers or phone numbers.')
            elif name == 'date_of_birth':
                normalized = _normalize_date(trimmed)
                if normalized and re.fullmatch(r'\d{1,2}[./\-]\d{1,2}[./\-]\d{4}|\d{4}[./\-]\d{1,2}[./\-]\d{1,2}', trimmed):
                    checked[name] = normalized
                elif re.fullmatch(r'\d{4}', trimmed) and 1900 <= int(trimmed) <= 2100:
                    checked[name] = trimmed
                else:
                    raise DocumentScanError(422, 'INVALID_INPUT', 'Use DD/MM/YYYY or YYYY for date of birth.')
            elif name == 'address':
                if len(trimmed) > 250:
                    raise DocumentScanError(422, 'INVALID_INPUT', 'Address is too long.')
                checked[name] = trimmed
            else:
                if len(trimmed) > 100 or any(ch.isdigit() for ch in trimmed):
                    raise DocumentScanError(422, 'INVALID_INPUT', 'Names cannot contain digits or exceed 100 characters.')
                checked[name] = trimmed
    return checked


def signature(profile, scans):
    payload = {'revision': profile.revision,
               'documents': [(s.id, s.status, s.confirmed_fields) for s in sorted(scans, key=lambda item: item.id)]}
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def render_pdf(profile, scans):
    fields = profile.confirmed_fields or {}
    name = escape(str(fields.get('product') or fields.get('business_type') or 'अपूर्ण व्यवसाय माहिती'))
    price = fields.get('price_paise')
    price_text = f'₹{Decimal(price) / 100:.2f}' if type(price) is int else 'अजून पुष्टी नाही'
    finance = analyze(fields, {}, profile.revision)
    contribution = finance['unit_contribution_paise']
    finance_text = 'गणनेसाठी पुष्टी केलेली किंमत आणि खर्च आवश्यक आहेत.'
    if contribution is not None:
        finance_text = f'प्रति पाकीट योगदान: ₹{Decimal(contribution) / 100:.2f}.'
        if finance['monthly_contribution_paise'] is not None:
            finance_text += f' मासिक अंदाज: ₹{Decimal(finance["monthly_contribution_paise"]) / 100:.2f}.'
        if finance['break_even_units'] is not None:
            finance_text += f' ब्रेक-इव्हन: {finance["break_even_units"]} पाकिटे.'
        elif contribution <= 0:
            finance_text += ' या किंमतीत ब्रेक-इव्हन नाही.'
        else:
            finance_text += ' ब्रेक-इव्हनसाठी मासिक स्थिर खर्च पुष्टी आवश्यक आहे.'
    rows = ''
    for scan in scans:
        if scan.status != 'confirmed':
            continue
        approved = scan.confirmed_fields or {}
        detail = escape(str(approved.get('masked_reference', 'pending')))
        if scan.document_type == 'quotation' and type(approved.get('amount_paise')) is int:
            detail += f' · ₹{Decimal(approved["amount_paise"]) / 100:.2f}'
        rows += f'<li>{escape(scan.document_type)}: {detail}</li>'
    pending = sum(s.status != 'confirmed' for s in scans)
    created_date = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    data = dict(business_name=name, price_text=price_text, finance_text=escape(finance_text),
                document_rows=rows, pending_count=str(pending), profile_revision=str(profile.revision),
                created_date=created_date,
                checklist_rows=''.join(f'<tr><th>{escape(item["title"])}</th><td>{escape(item["why"])}<br>{escape(item["url"])}</td></tr>' for item in checklist_for(fields)))
    template_path = Path(__file__).resolve().parents[1] / 'templates' / 'readiness_pack.html'
    if template_path.exists():
        html = Template(template_path.read_text()).substitute(data)
    else:
        html = f'''<!doctype html><html lang="mr"><meta charset="utf-8"><style>body{{font-family:sans-serif;margin:42px;color:#183b32}}h1{{color:#17664c}}li{{margin:12px 0}}small{{color:#555}}</style><h1>उद्यमसाथी · Founder Readiness Pack</h1><strong>AI-assisted draft — for review; not an official certificate</strong><h2>व्यवसाय</h2><p>{name}</p><p>पुष्टी केलेली विक्री किंमत: {price_text}</p><p>विक्री, मागणी आणि खर्च हे अंदाज आहेत; प्रत्यक्ष पडताळणी आवश्यक आहे.</p><h2>व्यवसायाचा अंदाज</h2><p>{escape(finance_text)}</p><h2>गुंतवणूक आणि निधी</h2><p>उपकरणे, कार्यभांडवल आणि कर्ज गरज अजून पुष्टी करायची आहे. कर्ज मंजुरीची हमी नाही.</p><h2>कागदपत्रे</h2><ul>{rows}</ul><p>पुष्टी बाकी: {pending}</p><h2>नोंदणी तपासणी</h2><ul><li>Udyam: अधिकृत पोर्टलवर विनामूल्य स्वघोषणा; या अ‍ॅपमधून कागदपत्रे पाठवली जात नाहीत. https://udyamregistration.gov.in/</li><li>Food business: लागू FSSAI प्रकार व अटी तपासा. https://foscos.fssai.gov.in/</li><li>Bank: ओळख व व्यवसाय कागदपत्रे बँकेच्या अटींनुसार तपासा.</li></ul><h2>पुढील पावले</h2><ol><li>नमुना तुकडी करून प्रत्यक्ष खर्च तपासा.</li><li>पॅकिंगचे दोन दर मिळवा.</li><li>पाच संभाव्य ग्राहकांकडून किंमत तपासा.</li></ol><small>G6 · G8 · G9 · Profile revision {profile.revision} · {created_date} UTC</small></html>'''
    def blocked_fetch(_url):
        raise ValueError('External fetch disabled')
    return HTML(string=html, url_fetcher=blocked_fetch).write_pdf()
