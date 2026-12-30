"""Consent checks and public directory presentation."""
import re
from urllib.parse import quote

from fastapi import HTTPException

from .voice import key

CONSENT_VERSION = 'demo-v1'


def visible_profile(profile):
    return {'id': profile.user_id, 'display_name': profile.display_name, 'role': profile.role,
            'trade': profile.trade, 'city': profile.city, 'pin': profile.pin,
            'language': profile.language, 'tag': profile.tag, 'demo': True}


def allowed_match(founder, target):
    if not target.opted_in or target.blocked or founder.user_id == target.user_id:
        return False
    if target.role == 'supplier':
        return founder.city == target.city
    return target.role == 'mentor' and ((founder.trade == target.trade and founder.city != target.city)
                                        or (founder.trade != target.trade and founder.city == target.city))


def phone_for(user):
    name = {'sunita': 'DEMO_FOUNDER_E164', 'supplier': 'DEMO_SUPPLIER_E164'}.get(user.username)
    number = key(name) if name else ''
    if not re.fullmatch(r'\+[1-9]\d{7,14}', number):
        return None
    return number[1:]


def handoff_url(recipient):
    number = phone_for(recipient)
    if not number:
        raise HTTPException(409)
    return 'https://wa.me/' + number + '?text=' + quote('Hello, we connected through UdyamSaathi.', safe='')


def public_intro(intro, can_handoff=False):
    return {'intro_id': intro.id, 'sender_id': intro.sender_id, 'recipient_id': intro.recipient_id,
            'purpose': intro.purpose, 'status': intro.status, 'can_handoff': can_handoff,
            'consent_version': intro.consent_version, 'created_at': intro.sender_consent_at,
            'expires_at': intro.expires_at, 'recipient_consented_at': intro.recipient_consent_at,
            'contact_disclosure_notice': ('Previously shared contact details cannot be recalled.'
                                          if intro.recipient_consent_at else None)}
