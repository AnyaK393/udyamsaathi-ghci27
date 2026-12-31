"""Local synthetic OCR and escaped PDF data. No scan or raw OCR persistence."""
import hashlib
import io
import json
import re
import subprocess
from datetime import datetime, timezone
from email.parser import BytesParser
from email.policy import default
from html import escape
from string import Template
from pathlib import Path
from decimal import Decimal, InvalidOperation

from .business import analyze
from .network import category_for

from fastapi import HTTPException
from PIL import Image, UnidentifiedImageError
from weasyprint import HTML

MAX_IMAGE_BYTES = 5_000_000
MAX_BODY_BYTES = 5_100_000
Image.MAX_IMAGE_PIXELS = 10_000_000
DEVANAGARI_DIGITS = str.maketrans('०१२३४५६७८९', '0123456789')
TYPES = {'aadhaar', 'pan', 'utility', 'quotation'}
FIELDS = {'aadhaar': {'masked_reference'}, 'pan': {'masked_reference'},
          'utility': {'masked_reference', 'coarse_location'},
          'quotation': {'masked_reference', 'supplier_name', 'amount_paise'}}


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
        raise HTTPException(422)
    msg = BytesParser(policy=default).parsebytes(('Content-Type: ' + content_type + '\r\nMIME-Version: 1.0\r\n\r\n').encode() + body)
    parts = {p.get_param('name', header='content-disposition'): p for p in msg.iter_parts()}
    if not {'image', 'document_type', 'demo_acknowledged'} <= parts.keys():
        raise HTTPException(422)
    kind = parts['document_type'].get_content()
    ack = parts['demo_acknowledged'].get_content()
    if not isinstance(kind, str) or not isinstance(ack, str):
        raise HTTPException(422)
    kind = kind.strip()
    ack = ack.strip()
    image = parts['image'].get_payload(decode=True)
    mime = parts['image'].get_content_type().lower()
    if kind not in TYPES or ack != 'true' or not image or len(image) > MAX_IMAGE_BYTES or mime not in {'image/jpeg', 'image/png'}:
        raise HTTPException(422)
    return image, kind


def scan_image(image, kind):
    try:
        with Image.open(io.BytesIO(image)) as source:
            if source.format not in {'JPEG', 'PNG'}:
                raise HTTPException(422)
            if source.width * source.height > 10_000_000:
                raise HTTPException(413)
            output = io.BytesIO()
            source.convert('RGB').save(output, format='PNG')
        result = subprocess.run(['tesseract', 'stdin', 'stdout', '-l', 'eng+mar+hin'], input=output.getvalue(),
                                capture_output=True, timeout=12, check=True)
        raw = result.stdout.decode('utf-8', errors='replace')[:12_000]
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError, subprocess.SubprocessError):
        raise HTTPException(422)
    if not re.search(r'\b(?:DEMO|SYNTHETIC|SAMPLE)\b|नमुना', raw, re.I):
        raise HTTPException(422)
    normalized = raw.translate(DEVANAGARI_DIGITS)
    fields = {}
    if kind == 'aadhaar':
        match = re.search(r'(?<!\d)(?:(?:\d[ -]?){8}|(?:[Xx*][ -]?){8})(\d{4})(?!\d)', normalized)
        if match:
            fields['masked_reference'] = 'XXXX XXXX ' + match.group(1)
    elif kind == 'pan':
        match = re.search(r'\b[A-Z]{5}(\d{4})[A-Z]\b', raw)
        if match:
            fields['masked_reference'] = 'XXXXX' + match.group(1) + 'X'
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
    return {'document_type': kind, 'confirmation_state': 'proposed', 'proposed_fields': fields,
            'masked_reference': fields.get('masked_reference'), 'needs_review': True, 'mode': 'live'}


def approved_fields(kind, fields):
    if not fields or set(fields) - FIELDS[kind]:
        raise HTTPException(422)
    checked = {}
    for name, value in fields.items():
        if name == 'amount_paise':
            if type(value) is not int or not 0 <= value <= 10_000_000_000:
                raise HTTPException(422)
        elif not isinstance(value, str) or not value.strip() or len(value) > 100 or re.search(r'\d{10,}|@', value):
            raise HTTPException(422)
        elif name != 'masked_reference' and any(ch.isdigit() for ch in value):
            raise HTTPException(422)
        elif name == 'masked_reference' and not re.fullmatch({'aadhaar': r'XXXX XXXX \d{4}', 'pan': r'XXXXX\d{4}X', 'utility': r'UTILITY DEMO', 'quotation': r'QUOTE DEMO'}[kind], value):
            raise HTTPException(422)
        checked[name] = value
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
