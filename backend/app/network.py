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
