"""Consent checks and public directory presentation."""
import re
from urllib.parse import quote

from fastapi import HTTPException

from .voice import key

CONSENT_VERSION = 'demo-v1'

_EMAIL_RE = re.compile(r'\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b', re.I)
_URL_RE = re.compile(r'(?:https?://\S+|\bwww\.\S+|\bwa\.me(?:/\S*)?|\bt\.me/\S+)', re.I)
_DOMAIN_RE = re.compile(
    r'(?<![\w@])(?:[a-z0-9-]+\.)+(?:[cC][oO][mM]|[nN][eE][tT]|[oO][rR][gG]|co\.in|in|io|me|info|biz|app|dev|shop|store|online|site|link|xyz|ly)(?:/\S*)?\b'
)
_ID_RE = re.compile(
    r'\b[A-Z]{5}\d{4}[A-Z]\b'
    r'|\b[\d०-९]{4}[\s-][\d०-९]{4}[\s-][\d०-९]{4}\b'
    r'|\b[\d०-९]{12}\b'
    r'|\b(?:aadhaar|aadhar|pan\s+number|phone\s+number|contact\s+number|mobile\s+number)\b'
    r'|आधार\s*(?:नंबर|क्रमांक|कार्ड|संख्या|number|card)|फोन नंबर|मोबाईल नंबर',
    re.I,
)
_PHONE_CANDIDATE_RE = re.compile(r'(?:\+[\s-]*)?[\d०-९](?:[\d०-९().]|-(?!\s)|\s+(?!-))*[\d०-९]')
_DATE_RE = re.compile(r'^(?:[\d०-९]{4}-[\d०-९]{2}-[\d०-९]{2}|[\d०-९]{2}-[\d०-९]{2}-[\d०-९]{4})$')
_DIGIT_RE = re.compile(r'[\d०-९]')


def contains_private_info(value: str) -> bool:
    if _EMAIL_RE.search(value) or _URL_RE.search(value) or _DOMAIN_RE.search(value) or _ID_RE.search(value):
        return True
    for match in _PHONE_CANDIDATE_RE.finditer(value):
        candidate = match.group(0).strip()
        if _DATE_RE.match(candidate):
            continue
        if len(_DIGIT_RE.findall(candidate)) >= 7:
            return True
    return False


def public_text(value):
    if not isinstance(value, str):
        return ''
    text = value.strip()
    if not text or contains_private_info(text):
        return ''
    return text


def visible_profile(profile):
    return {'id': profile.user_id, 'display_name': public_text(profile.display_name), 'role': profile.role,
            'trade': public_text(profile.trade), 'city': public_text(profile.city), 'pin': profile.pin,
            'language': profile.language, 'tag': profile.tag, 'demo': profile.tag == 'Demo'}


def allowed_match(founder, target):
    if not target.opted_in or target.blocked or founder.user_id == target.user_id:
        return False
    if target.role == 'supplier':
        return founder.city == target.city
    return target.role == 'mentor' and ((founder.trade == target.trade and founder.city != target.city)
                                        or (founder.trade != target.trade and founder.city == target.city))


def category_for(idea):
    idea = (idea or '').lower()
    if any(word in idea for word in ('tailor', 'sewing', 'शिवण', 'सिलाई')):
        return 'tailoring'
    if any(word in idea for word in ('repair', 'mobile', 'दुरुस्त', 'मरम्मत')):
        return 'repair'
    if any(word in idea for word in ('craft', 'gift', 'हस्त', 'उपहार')):
        return 'craft'
    if any(word in idea for word in ('papad', 'पापड', 'food', 'spice', 'मसाल', 'खाद्य')):
        return 'food'
    return None


def relevant_match(founder, target, idea):
    if not target.opted_in or target.blocked or founder.user_id == target.user_id:
        return False
    category = category_for(idea)
    if not category:
        return (target.role == 'mentor' and target.trade == 'business basics') if idea else allowed_match(founder, target)
    trades = {
        'food': ('papad', 'packaging', 'ingredients', 'food', 'labels', 'equipment'),
        'tailoring': ('tailoring', 'fabric', 'sewing'),
        'repair': ('repair', 'electronic parts'),
        'craft': ('craft', 'handmade gifts', 'packaging'),
    }[category]
    return any(word in target.trade.lower() for word in trades) and (target.role == 'mentor' or founder.city == target.city)


def phone_for(user):
    name = {'sunita': 'DEMO_FOUNDER_E164', 'supplier': 'DEMO_SUPPLIER_E164',
            'mentor_demo': 'DEMO_MENTOR_E164'}.get(user.username)
    number = re.sub(r'[ ()-]', '', key(name).strip()) if name else ''
    if not re.fullmatch(r'\+[1-9][0-9]{7,14}', number):
        return None
    if number.startswith('+91') and not re.fullmatch(r'\+91[6-9][0-9]{9}', number):
        return None
    return number[1:]


def handoff_url(recipient):
    number = phone_for(recipient)
    if not number:
        raise HTTPException(409)
    return 'https://wa.me/' + number + '?text=' + quote('Hello, we connected through UdyamSaathi.', safe='')


def public_intro(intro, handoff_mode=None):
    return {'intro_id': intro.id, 'sender_id': intro.sender_id, 'recipient_id': intro.recipient_id,
            'purpose': intro.purpose, 'message': intro.message, 'status': intro.status, 'can_handoff': handoff_mode == 'live', 'handoff_mode': handoff_mode,
            'consent_version': intro.consent_version, 'created_at': intro.sender_consent_at,
            'expires_at': intro.expires_at, 'recipient_consented_at': intro.recipient_consent_at,
            'contact_disclosure_notice': ('Previously shared contact details cannot be recalled.'
                                          if intro.recipient_consent_at else None)}


def listing_details(body):
    details = body.model_dump(exclude={'role', 'display_name', 'city', 'trade'})
    for field_name, value in (('display_name', body.display_name), ('trade', body.trade), ('city', body.city)):
        if not public_text(value):
            raise ValueError(f'Remove contact details, links or ID numbers from {field_name}.')
    details['languages'] = list(dict.fromkeys(body.languages))
    if body.role == 'mentor':
        details['industries'] = list(dict.fromkeys(body.industries))
        details['industry'] = details['industries'][0]
    elif round(body.price, 2) != body.price:
        raise ValueError('Price can have at most 2 decimal places.')
    for field in ('specialty', 'background') if body.role == 'mentor' else ('specialty',):
        translations = details[field]
        for lang, value in translations.items():
            if len(value) > 180:
                raise ValueError(f'{field} ({lang}) must be 180 characters or fewer.')
            if not public_text(value):
                raise ValueError(f'Remove contact details, links or ID numbers from {field} ({lang}).')
        fallback = translations.get('en') or next(iter(translations.values()))
        details[field] = {lang: translations.get(lang, fallback) for lang in ('en', 'hi', 'mr')}
    return details
