"""Private founder answers stay outside the conversational AI field list."""
import json
import time
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import select, update

from .capital_fit import Assessment, Fit
from .conversation import GEMINI_URL
from .db import FounderMemoryField, FounderProfile
from .voice import key

PREFIX = 'capital:'
PRIVATE = {'adult', 'no_govt_family', 'family_slot', 'credit_history_ok', 'community_confirmed',
           'tarun_repaid'}
QUESTIONS = {
    'PMMY': {'tarun_repaid'},
    'PM_SVANIDHI': {'street_vendor', 'vendor_proof'},
    'WEAVER_MUDRA': {'handloom_weaver'},
    'PM_VISHWAKARMA': {'adult', 'traditional_artisan', 'self_employed', 'no_govt_family',
                       'family_slot', 'credit_history_ok'},
    'MH_LIDCOM': {'community_confirmed'},
}


class Selection(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    scheme_id: str
    expected_revision: int = Field(ge=0)

    def fit(self, assessment: Assessment):
        if self.expected_revision != assessment.profile_revision:
            raise HTTPException(409)
        for match in assessment.matches:
            if match.scheme_id == self.scheme_id:
                return match
        raise HTTPException(404)


class Answer(Selection):
    rule: str
    answer: bool | None
    confirmed: Literal[True]
    consent: bool = False

    @field_validator('confirmed', mode='before')
    @classmethod
    def explicit_confirmation(cls, value):
        if value is not True:
            raise ValueError('Explicit confirmation required')
        return value


class Explain(Selection):
    language: Literal['mr', 'hi', 'en']


class Explanation(BaseModel):
    text: str
    provider: Literal['local', 'gemini']


def answers(db, founder):
    rows = db.scalars(select(FounderMemoryField).where(
        FounderMemoryField.founder_id == founder, FounderMemoryField.status == 'confirmed',
        FounderMemoryField.field_key.startswith(PREFIX)))
    return {r.field_key[len(PREFIX):]: r.value_json for r in rows if type(r.value_json) is bool}


def save_answer(db, founder, request: Answer, assessment: Assessment):
    fit = request.fit(assessment)
    rule = request.rule
    if rule not in QUESTIONS.get(fit.scheme_id, set()) or not any(c.rule == rule for c in fit.checks):
        raise HTTPException(422)
    if request.answer is not None and rule in PRIVATE and not request.consent:
        raise HTTPException(422)
    revision = request.expected_revision + 1
    result = db.execute(update(FounderProfile).where(
        FounderProfile.founder_id == founder, FounderProfile.revision == request.expected_revision
    ).values(revision=revision))
    if result.rowcount != 1:
        raise HTTPException(409)
    field = PREFIX + rule
    if request.answer is None:
        row = db.get(FounderMemoryField, (founder, field))
        if row:
            db.delete(row)
    else:
        db.merge(FounderMemoryField(founder_id=founder, field_key=field, status='confirmed',
                 value_json=request.answer, provenance='founder_consent' if rule in PRIVATE else 'founder',
                 updated_at=int(time.time())))
    db.commit()
    return revision


# Gemini may assemble these statements, never supply unverified prose or amounts.
LABELS = {
    'activity': ('business sector', 'व्यवसायाचे क्षेत्र', 'व्यवसाय का क्षेत्र'),
    'mudra_limit': ('funding gap within a MUDRA band', 'मुद्रा मर्यादेतील तूट', 'मुद्रा सीमा में पूँजी की कमी'),
    'new_unit': ('new business only', 'फक्त नवीन उद्योग', 'केवल नया उद्यम'),
    'project_cost': ('sector and project cost limit', 'क्षेत्र व प्रकल्प खर्च मर्यादा', 'क्षेत्र और परियोजना लागत सीमा'),
    'maharashtra': ('business in Maharashtra', 'महाराष्ट्रातील व्यवसाय', 'महाराष्ट्र में व्यवसाय'),
    'tarun_repaid': ('repayment of a previous Tarun loan', 'पूर्वीच्या तरुण कर्जाची परतफेड', 'पिछले तरुण ऋण की चुकौती'),
    'street_vendor': ('street vending', 'फेरीवाला व्यवसाय', 'पथ विक्रेता'),
    'vendor_proof': ('vending certificate or recommendation letter', 'विक्री प्रमाणपत्र किंवा शिफारस पत्र', 'विक्रय प्रमाणपत्र या सिफारिश पत्र'),
    'handloom_weaver': ('handloom weaving', 'हातमाग विणकाम', 'हथकरघा बुनाई'),
    'adult': ('minimum age requirement', 'किमान वय', 'न्यूनतम आयु'),
    'traditional_artisan': ('recognised traditional trade', 'मान्य पारंपरिक व्यवसाय', 'मान्य पारंपरिक व्यवसाय'),
    'self_employed': ('self-employment in the unorganised sector', 'असंघटित क्षेत्रात स्वयंरोजगार', 'असंगठित क्षेत्र में स्वरोज़गार'),
    'no_govt_family': ('government employment restriction', 'सरकारी नोकरीवरील अट', 'सरकारी नौकरी की शर्त'),
    'family_slot': ('one beneficiary per family', 'कुटुंबातून एकच लाभार्थी', 'परिवार में एक लाभार्थी'),
    'credit_history_ok': ('prior loan conditions', 'आधीच्या कर्जाच्या अटी', 'पिछले ऋण की शर्तें'),
    'community_confirmed': ('community requirement', 'समुदायाची अट', 'समुदाय की शर्त'),
    'review': ('current official terms', 'सध्याच्या अधिकृत अटी', 'वर्तमान आधिकारिक शर्तें'),
}


def explain(fit: Fit, language: str) -> Explanation:
    i = ('en', 'mr', 'hi').index(language)
    lead = {
        'potential': ('The checks suggest a possible match.', 'प्राथमिक तपासणीनुसार योजना लागू होऊ शकते.', 'शुरुआती जाँच में योजना उपयुक्त लगती है।'),
        'needs_info': ('Some details still need checking.', 'आणखी माहिती तपासावी लागेल.', 'कुछ जानकारी जाँचना बाकी है।'),
        'not_matched': ('This route does not fit your current answers.', 'सध्याच्या उत्तरांनुसार हा पर्याय जुळत नाही.', 'आपके जवाबों से यह विकल्प मेल नहीं खाता।'),
    }[fit.status][i]
    end = ('Only the provider can confirm eligibility.', 'अंतिम पात्रता संबंधित संस्था ठरवेल.', 'अंतिम पात्रता संबंधित संस्था तय करेगी।')[i]
    clauses = []
    for outcome, prefix in [('fail', ('Not met', 'अट पूर्ण नाही', 'शर्त पूरी नहीं')),
                            ('unknown', ('Check', 'तपासा', 'जाँचें')), ('pass', ('Fits', 'जुळते', 'मेल खाता है'))]:
        labels = [LABELS[c.rule][i] for c in fit.checks if c.result == outcome]
        if labels:
            clauses.append(prefix[i] + ' — ' + ', '.join(labels) + ('.' if i == 0 else '।'))
    local = Explanation(text=' '.join([lead, *clauses, end]), provider='local')
    if any(c.rule in PRIVATE for c in fit.checks):
        return local
    api_key = key('GEMINI_API_KEY')
    if not api_key:
        return local
    try:
        prompt = ('Compose a short spoken explanation in ' + language +
                  ' using only these verified sentences verbatim. Include the conclusion and most important '
                  'reason. Prioritize failures, then missing information. Return a JSON array of sentences. ' +
                  json.dumps([lead, *clauses], ensure_ascii=False))
        response = httpx.post(GEMINI_URL, headers={'x-goog-api-key': api_key}, timeout=5,
            json={'contents': [{'parts': [{'text': prompt}]}], 'generationConfig': {
                'responseMimeType': 'application/json', 'temperature': 0,
                'responseSchema': {'type': 'ARRAY', 'items': {'type': 'STRING', 'enum': [lead, *clauses]}}}})
        if response.status_code != 200:
            return local
        parts = json.loads(response.json()['candidates'][0]['content']['parts'][0]['text'])
        if (isinstance(parts, list) and lead in parts and clauses[0] in parts
                and all(p in [lead, *clauses] for p in parts) and len(set(parts)) == len(parts)):
            return Explanation(text=' '.join([*parts, end]), provider='gemini')
    except (httpx.HTTPError, ValueError, TypeError, IndexError, KeyError):
        pass
    return local
