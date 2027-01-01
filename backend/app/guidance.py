"""Registration & banking guidance workflows grounded in verified official sources.

Checked date: 2027-01-01.
- Udyam: https://udyamregistration.gov.in/
- Maharashtra Shop Act: https://aaplesarkar.mahaonline.gov.in/
- Current Account (RBI KYC Master Direction): https://www.rbi.org.in/

Privacy: Never exposes full identity numbers and never includes identity numbers in speech text.
Reference sheets are clearly marked unofficial preparation aids (not certificates or filings).
"""
import time
from datetime import datetime, timezone
from html import escape
from pathlib import Path
from string import Template
from typing import Literal

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session
from weasyprint import HTML

from .db import BusinessReport, DocumentScan, FounderProfile, GuidanceProgress, NetworkProfile
from .memory import serialize_memory

CHECKED_ON = "2027-01-01"
GUIDE_IDS = ("udyam", "shop_act", "current_account")
GuideId = Literal["udyam", "shop_act", "current_account"]


class ProgressUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    completed_steps: list[str]


def _loc(en: str, hi: str, mr: str) -> dict[str, str]:
    return {"en": en, "hi": hi, "mr": mr}


GUIDES = {
    "udyam": {
        "id": "udyam",
        "title": _loc("Udyam Registration", "उद्यम पंजीकरण", "उद्यम नोंदणी"),
        "source_url": "https://udyamregistration.gov.in/",
        "source_label": _loc(
            "Open official Udyam portal",
            "आधिकारिक उद्यम पोर्टल खोलें",
            "अधिकृत उद्यम पोर्टल उघडा",
        ),
        "checked_on": CHECKED_ON,
        "summary": _loc(
            "Free, paperless Government of India MSME registration based on self-declaration. It issues a permanent Udyam Registration Number (URN) and e-certificate often used when approaching banks or schemes.",
            "स्व-घोषणा पर आधारित भारत सरकार का निःशुल्क और पेपरलेस MSME पंजीकरण। इससे स्थायी उद्यम पंजीकरण संख्या (URN) और ई-प्रमाणपत्र मिलता है जो बैंक और योजनाओं में उपयोगी होता है।",
            "स्वघोषणेवर आधारित भारत सरकारची विनामूल्य व कागदविरहित MSME नोंदणी. यातून कायमस्वरूपी उद्यम नोंदणी क्रमांक (URN) व ई-प्रमाणपत्र मिळते, जे बँक व योजनांसाठी उपयोगी पडते.",
        ),
        "fee_note": _loc(
            "Official registration on udyamregistration.gov.in is 100% free (₹0). Avoid lookalike websites that charge fees.",
            "udyamregistration.gov.in पर आधिकारिक पंजीकरण पूरी तरह निःशुल्क (₹0) है। शुल्क लेने वाली नकली वेबसाइटों से बचें।",
            "udyamregistration.gov.in वर अधिकृत नोंदणी पूर्णपणे विनामूल्य (₹0) आहे. शुल्क मागणाऱ्या बनावट वेबसाइट्सपासून सावध राहा.",
        ),
        "requirements": [
            _loc(
                "Aadhaar number of the proprietor (or authorized signatory) linked to an active mobile number for OTP.",
                "मालक (या अधिकृत हस्ताक्षरकर्ता) का आधार नंबर, जो OTP के लिए सक्रिय मोबाइल नंबर से जुड़ा हो।",
                "मालकाचा (किंवा अधिकृत स्वाक्षरीकर्त्याचा) आधार क्रमांक, जो OTP साठी सुरू मोबाइल क्रमांकाशी जोडलेला असेल.",
            ),
            _loc(
                "PAN card (personal PAN for a proprietorship; entity PAN for firms/companies).",
                "पैन कार्ड (प्रोप्राइटरशिप के लिए व्यक्तिगत पैन; फर्म/कंपनी के लिए संस्था का पैन)।",
                "पॅन कार्ड (एकल व्यवसायासाठी वैयक्तिक पॅन; फर्म/कंपनीसाठी संस्थेचा पॅन).",
            ),
            _loc(
                "GSTIN, only if GST registration is legally required for your business.",
                "GSTIN, केवल तभी जब आपके व्यवसाय के लिए GST पंजीकरण कानूनी रूप से अनिवार्य हो।",
                "GSTIN, फक्त तुमच्या व्यवसायासाठी GST नोंदणी कायद्याने आवश्यक असल्यास.",
            ),
            _loc(
                "Basic business details: enterprise name, address, bank account and IFSC, employee count, NIC activity code, and investment/turnover self-declaration.",
                "मूल व्यावसायिक विवरण: उद्यम का नाम, पता, बैंक खाता और IFSC, कर्मचारियों की संख्या, NIC गतिविधि कोड, और निवेश/टर्नओवर की स्व-घोषणा।",
                "मूळ व्यवसाय माहिती: उद्योगाचे नाव, पत्ता, बँक खाते व IFSC, कामगार संख्या, NIC व्यवसाय कोड आणि गुंतवणूक/उलाढाल स्वघोषणा.",
            ),
        ],
        "steps": [
            {
                "id": "u1",
                "text": _loc(
                    "Open only the official portal udyamregistration.gov.in and confirm registration is free.",
                    "केवल आधिकारिक पोर्टल udyamregistration.gov.in खोलें और सुनिश्चित करें कि पंजीकरण निःशुल्क है।",
                    "फक्त अधिकृत पोर्टल udyamregistration.gov.in उघडा आणि नोंदणी विनामूल्य असल्याची खात्री करा.",
                ),
            },
            {
                "id": "u2",
                "text": _loc(
                    "Choose New Registration for first-time MSME applicants.",
                    "पहली बार आवेदन करने वालों के लिए न्यू रजिस्ट्रेशन (New Registration) चुनें।",
                    "पहिल्यांदा अर्ज करणाऱ्यांसाठी न्यू रजिस्ट्रेशन (New Registration) निवडा.",
                ),
            },
            {
                "id": "u3",
                "text": _loc(
                    "Enter the Aadhaar number and name exactly as printed on Aadhaar, then verify using the OTP sent to your linked mobile.",
                    "आधार नंबर और नाम बिल्कुल आधार कार्ड के अनुसार भरें, फिर लिंक्ड मोबाइल पर आए OTP से सत्यापित करें।",
                    "आधार क्रमांक व नाव अगदी आधार कार्डाप्रमाणे भरा आणि जोडलेल्या मोबाइलवर आलेल्या OTP ने पडताळणी करा.",
                ),
            },
            {
                "id": "u4",
                "text": _loc(
                    "Select your organization type and enter your PAN for automatic verification.",
                    "संगठन का प्रकार चुनें और स्वचालित सत्यापन के लिए अपना पैन दर्ज करें।",
                    "संस्थेचा प्रकार निवडा आणि स्वयंचलित पडताळणीसाठी तुमचा पॅन क्रमांक भरा.",
                ),
            },
            {
                "id": "u5",
                "text": _loc(
                    "Fill in enterprise address, bank account with IFSC, employment count, NIC activity code, and investment/turnover details.",
                    "उद्यम का पता, बैंक खाता व IFSC, कर्मचारी संख्या, NIC गतिविधि कोड और निवेश/टर्नओवर विवरण भरें।",
                    "उद्योगाचा पत्ता, बँक खाते व IFSC, कामगार संख्या, NIC कोड आणि गुंतवणूक/उलाढाल माहिती भरा.",
                ),
            },
            {
                "id": "u6",
                "text": _loc(
                    "Review your entries, submit with the final OTP on the official portal, and download your e-certificate (URN).",
                    "विवरण जाँचें, आधिकारिक पोर्टल पर अंतिम OTP से सबमिट करें, और अपना ई-प्रमाणपत्र (URN) डाउनलोड करें।",
                    "सर्व माहिती तपासा, अधिकृत पोर्टलवर अंतिम OTP ने सबमिट करा आणि तुमचे ई-प्रमाणपत्र (URN) डाउनलोड करा.",
                ),
            },
        ],
    },
    "shop_act": {
        "id": "shop_act",
        "title": _loc(
            "Maharashtra Shop Act (Registration / Intimation)",
            "महाराष्ट्र शॉप एक्ट (पंजीकरण / सूचना)",
            "महाराष्ट्र शॉप अ‍ॅक्ट (नोंदणी / सूचना)",
        ),
        "source_url": "https://aaplesarkar.mahaonline.gov.in/",
        "source_label": _loc(
            "Open Aaple Sarkar portal",
            "आपले सरकार पोर्टल खोलें",
            "आपले सरकार पोर्टल उघडा",
        ),
        "checked_on": CHECKED_ON,
        "summary": _loc(
            "Under the Maharashtra Shops and Establishments (Regulation of Employment and Conditions of Service) Act, 2017, commercial establishments submit online Intimation (Form F → Form G receipt) when below the applicable worker threshold, or apply for Registration when meeting or exceeding it.",
            "महाराष्ट्र दुकान और स्थापना अधिनियम, 2017 के तहत, निर्धारित कर्मचारी सीमा से कम कर्मचारियों वाले प्रतिष्ठान ऑनलाइन सूचना (फ़ॉर्म F → फ़ॉर्म G रसीद) जमा करते हैं, और सीमा पर या उससे अधिक होने पर पंजीकरण के लिए आवेदन करते हैं।",
            "महाराष्ट्र दुकाने व आस्थापना अधिनियम, 2017 अंतर्गत, लागू कामगार मर्यादेपेक्षा कमी कामगार असल्यास ऑनलाइन सूचना (फॉर्म F → फॉर्म G पावती) दिली जाते, आणि मर्यादा किंवा त्यापेक्षा जास्त कामगार असल्यास नोंदणी अर्ज केला जातो.",
        ),
        "fee_note": _loc(
            "Confirm current worker thresholds, local municipal jurisdiction rules, and any applicable portal fees directly on Aaple Sarkar. UdyamSaathi does not invent fee amounts.",
            "वर्तमान कर्मचारी सीमा, स्थानीय नगर निकाय नियम और लागू पोर्टल शुल्क की पुष्टि सीधे आपले सरकार पर करें। उद्यमसाथी कोई शुल्क राशि नहीं गढ़ता।",
            "सध्याची कामगार मर्यादा, स्थानिक पालिका नियम व कोणतेही लागू पोर्टल शुल्क थेट आपले सरकारवर तपासा. उद्यमसाथी कोणतेही शुल्क स्वतः ठरवत नाही.",
        ),
        "requirements": [
            _loc(
                "Employer / responsible person Aadhaar details.",
                "नियोक्ता / ज़िम्मेदार व्यक्ति का आधार विवरण।",
                "मालक / जबाबदार व्यक्तीची आधार माहिती.",
            ),
            _loc(
                "Photograph of the establishment showing a clearly visible name board in Marathi (Devanagari script).",
                "प्रतिष्ठान की फ़ोटो जिसमें मराठी (देवनागरी लिपि) में स्पष्ट नामपट्टी दिखाई दे।",
                "व्यवसायाच्या जागेचा फोटो ज्यात मराठी (देवनागरी लिपीत) स्पष्ट नामफलक दिसेल.",
            ),
            _loc(
                "Establishment name, postal address, commencement date, business category, and worker counts.",
                "प्रतिष्ठान का नाम, पूरा पता, शुरू होने की तारीख, व्यवसाय श्रेणी और कर्मचारियों की संख्या।",
                "आस्थापनेचे नाव, पूर्ण पत्ता, सुरू केल्याची तारीख, व्यवसाय प्रकार आणि कामगार संख्या.",
            ),
            _loc(
                "Correct local governing body / municipal jurisdiction.",
                "सही स्थानीय निकाय / नगर पालिका क्षेत्राधिकार।",
                "योग्य स्थानिक स्वराज्य संस्था / पालिका कार्यक्षेत्र.",
            ),
        ],
        "steps": [
            {
                "id": "s1",
                "text": _loc(
                    "Register or log in on the official Aaple Sarkar portal (aaplesarkar.mahaonline.gov.in).",
                    "आधिकारिक आपले सरकार पोर्टल (aaplesarkar.mahaonline.gov.in) पर पंजीकरण या लॉग इन करें।",
                    "अधिकृत आपले सरकार पोर्टल (aaplesarkar.mahaonline.gov.in) वर नोंदणी किंवा लॉग इन करा.",
                ),
            },
            {
                "id": "s2",
                "text": _loc(
                    "Open Industries, Energy and Labour Department and select Shop and Establishment Registration / Intimation.",
                    "उद्योग, ऊर्जा और श्रम विभाग खोलें और शॉप एंड एस्टैब्लिशमेंट पंजीकरण / सूचना चुनें।",
                    "उद्योग, ऊर्जा व कामगार विभाग उघडून शॉप अँड एस्टॅब्लिशमेंट नोंदणी / सूचना निवडा.",
                ),
            },
            {
                "id": "s3",
                "text": _loc(
                    "Select your exact local governing body (Municipal Corporation, Council, or local authority) to avoid rejection.",
                    "अस्वीकृति से बचने के लिए अपना सही स्थानीय निकाय (नगर निगम, परिषद या स्थानीय प्राधिकरण) चुनें।",
                    "अर्ज नाकारला जाऊ नये म्हणून तुमचे योग्य स्थानिक कार्यक्षेत्र (महापालिका/नगरपालिका) निवडा.",
                ),
            },
            {
                "id": "s4",
                "text": _loc(
                    "Choose Form F Intimation (below the worker threshold) or Registration (at/above threshold), and enter business and worker details.",
                    "कर्मचारी सीमा से कम होने पर फ़ॉर्म F सूचना चुनें, अन्यथा पंजीकरण चुनें, और व्यवसाय व कर्मचारी विवरण भरें।",
                    "कामगार मर्यादेपेक्षा कमी असल्यास फॉर्म F सूचना निवडा, नाहीतर नोंदणी निवडा व व्यवसाय आणि कामगार माहिती भरा.",
                ),
            },
            {
                "id": "s5",
                "text": _loc(
                    "Upload employer Aadhaar and establishment photo with the Marathi signboard, review any applicable portal fee, and submit.",
                    "नियोक्ता का आधार और मराठी नामपट्टी वाली प्रतिष्ठान फ़ोटो अपलोड करें, लागू शुल्क जाँचें और सबमिट करें।",
                    "मालकाचे आधार व मराठी नामफलक असलेला जागेचा फोटो अपलोड करा, लागू पोर्टल शुल्क तपासून सबमिट करा.",
                ),
            },
            {
                "id": "s6",
                "text": _loc(
                    "Track your application on Aaple Sarkar and download the Form G receipt (for intimation) or Registration certificate.",
                    "आपले सरकार पर आवेदन ट्रैक करें और फ़ॉर्म G रसीद (सूचना के लिए) या पंजीकरण प्रमाणपत्र डाउनलोड करें।",
                    "आपले सरकारवर अर्ज तपासा आणि फॉर्म G पावती (सूचनेसाठी) किंवा नोंदणी प्रमाणपत्र डाउनलोड करा.",
                ),
            },
        ],
    },
    "current_account": {
        "id": "current_account",
        "title": _loc(
            "Business Current Account Opening",
            "बिज़नेस करंट अकाउंट खोलना",
            "व्यवसाय चालू खाते (करंट अकाउंट)",
        ),
        "source_url": "https://www.rbi.org.in/",
        "source_label": _loc(
            "Open RBI KYC guidance portal",
            "RBI KYC मार्गदर्शन पोर्टल खोलें",
            "RBI KYC मार्गदर्शन पोर्टल उघडा",
        ),
        "checked_on": CHECKED_ON,
        "summary": _loc(
            "A business current account separates business money from personal spending and creates clear records for loans and schemes. Requirements follow RBI KYC norms plus your chosen bank's own rules.",
            "बिज़नेस करंट अकाउंट व्यवसाय के पैसों को व्यक्तिगत खर्च से अलग रखता है और ऋण व योजनाओं के लिए स्पष्ट रिकॉर्ड बनाता है। आवश्यकताएँ RBI KYC नियमों और आपके चुने हुए बैंक की शर्तों पर निर्भर करती हैं।",
            "व्यवसाय चालू खाते व्यवसायाचे पैसे वैयक्तिक खर्चापासून वेगळे ठेवते आणि कर्ज व योजनांसाठी स्पष्ट नोंद ठेवते. अटी RBI KYC नियम व तुम्ही निवडलेल्या बँकेच्या धोरणावर अवलंबून असतात.",
        ),
        "fee_note": _loc(
            "There is no single universal bank checklist. Minimum balance, charges, and accepted proofs vary by bank — confirm directly on your chosen bank's official website or branch.",
            "सभी बैंकों की एक जैसी सूची नहीं होती। न्यूनतम बैलेंस, शुल्क और मान्य दस्तावेज़ बैंक के अनुसार बदलते हैं — चुने हुए बैंक की आधिकारिक वेबसाइट या शाखा से पुष्टि करें।",
            "सर्व बँकांची एकच यादी नसते. किमान शिल्लक, शुल्क आणि मान्य कागदपत्रे बँकेनुसार बदलतात — निवडलेल्या बँकेच्या अधिकृत वेबसाइट किंवा शाखेत खात्री करा.",
        ),
        "requirements": [
            _loc(
                "Proprietor PAN card (or Form 60 if permitted under Income Tax rules).",
                "मालक का पैन कार्ड (या आयकर नियमों के अनुसार अनुमत होने पर फ़ॉर्म 60)।",
                "मालकाचे पॅन कार्ड (किंवा आयकर नियमांनुसार परवानगी असल्यास फॉर्म 60).",
            ),
            _loc(
                "One Officially Valid Document (OVD) for proprietor KYC: Aadhaar, Passport, Driving Licence, Voter ID, NREGA job card, or NPR letter, plus passport-size photos.",
                "मालक KYC के लिए एक आधिकारिक रूप से मान्य दस्तावेज़ (OVD): आधार, पासपोर्ट, ड्राइविंग लाइसेंस, वोटर आईडी, NREGA जॉब कार्ड या NPR पत्र, और पासपोर्ट फ़ोटो।",
                "मालकाच्या KYC साठी एक अधिकृत वैध कागदपत्र (OVD): आधार, पासपोर्ट, ड्रायव्हिंग लायसन्स, मतदार ओळखपत्र, NREGA जॉब कार्ड किंवा NPR पत्र, तसेच पासपोर्ट फोटो.",
            ),
            _loc(
                "Generally two proofs of business activity in the firm's name (such as Udyam certificate, GSTIN, Shop Act registration/intimation, IEC, business ITR, or firm utility bill).",
                "सामान्यतः फ़र्म के नाम पर व्यावसायिक गतिविधि के दो प्रमाण (जैसे उद्यम प्रमाणपत्र, GSTIN, शॉप एक्ट पंजीकरण/सूचना, IEC, बिज़नेस ITR या फ़र्म का बिजली/पानी बिल)।",
                "सामान्यतः व्यवसायाच्या नावावरील दोन व्यवसाय पुरावे (उदा. उद्यम प्रमाणपत्र, GSTIN, शॉप अ‍ॅक्ट नोंदणी/सूचना, IEC, व्यवसाय ITR किंवा व्यवसायाचे वीज/पाणी बिल).",
            ),
            _loc(
                "Relaxation note: Under RBI KYC guidelines, if two proofs are not feasible for a micro-enterprise, a bank may accept one proof after Contact Point Verification (CPV) at its discretion.",
                "छूट नोट: RBI KYC दिशानिर्देशों के तहत, यदि दो प्रमाण संभव न हों तो बैंक अपने विवेक से भौतिक सत्यापन (CPV) के बाद एक प्रमाण स्वीकार कर सकता है।",
                "सवलत टीप: RBI KYC मार्गदर्शक तत्त्वांनुसार, दोन पुरावे शक्य नसल्यास बँक स्वतःच्या निर्णयानुसार प्रत्यक्ष पडताळणी (CPV) करून एक पुरावा स्वीकारू शकते.",
            ),
        ],
        "steps": [
            {
                "id": "c1",
                "text": _loc(
                    "Compare two or three banks' official websites or nearby branches for current account minimum balance, digital payments, and charges.",
                    "न्यूनतम बैलेंस, डिजिटल भुगतान और शुल्क के लिए दो-तीन बैंकों की आधिकारिक वेबसाइट या पास की शाखाओं की तुलना करें।",
                    "किमान शिल्लक, डिजिटल पेमेंट व शुल्कासाठी दोन-तीन बँकांच्या अधिकृत वेबसाइट किंवा जवळच्या शाखांची तुलना करा.",
                ),
            },
            {
                "id": "c2",
                "text": _loc(
                    "Ask your chosen bank for its exact proprietorship current account checklist before visiting.",
                    "शाखा जाने से पहले चुने हुए बैंक से प्रोप्राइटरशिप करंट अकाउंट की सटीक दस्तावेज़ सूची पूछें।",
                    "शाखेत जाण्यापूर्वी निवडलेल्या बँकेकडून एकल व्यवसाय चालू खात्याची नेमकी कागदपत्र यादी विचारा.",
                ),
            },
            {
                "id": "c3",
                "text": _loc(
                    "Keep ready your proprietor PAN, one OVD (such as Aadhaar/Voter ID/Passport), passport-size photos, and your business address details.",
                    "मालक का पैन, एक OVD (जैसे आधार/वोटर आईडी/पासपोर्ट), पासपोर्ट फ़ोटो और व्यवसाय के पते का विवरण तैयार रखें।",
                    "मालकाचे पॅन, एक OVD (उदा. आधार/मतदार ओळखपत्र/पासपोर्ट), पासपोर्ट फोटो व व्यवसायाच्या पत्त्याची माहिती तयार ठेवा.",
                ),
            },
            {
                "id": "c4",
                "text": _loc(
                    "Bring two business activity proofs if you have them (for example Udyam certificate, Shop Act receipt, or GST). Ask whether one proof with physical verification is accepted if you only have one.",
                    "यदि उपलब्ध हों तो दो व्यवसाय प्रमाण साथ रखें (जैसे उद्यम प्रमाणपत्र, शॉप एक्ट रसीद या GST)। यदि केवल एक हो तो पूछें कि क्या भौतिक सत्यापन के साथ एक प्रमाण स्वीकार्य है।",
                    "उपलब्ध असल्यास दोन व्यवसाय पुरावे सोबत ठेवा (उदा. उद्यम प्रमाणपत्र, शॉप अ‍ॅक्ट पावती किंवा GST). फक्त एक असल्यास प्रत्यक्ष पडताळणीसह एक पुरावा चालेल का ते विचारा.",
                ),
            },
            {
                "id": "c5",
                "text": _loc(
                    "Submit the bank's application form directly at the branch or via the bank's official app/site, and keep the acknowledgement.",
                    "बैंक का आवेदन फ़ॉर्म सीधे शाखा में या बैंक के आधिकारिक ऐप/साइट से जमा करें और पावती सुरक्षित रखें।",
                    "बँकेचा अर्ज थेट शाखेत किंवा बँकेच्या अधिकृत अ‍ॅप/साइटवर जमा करा आणि पोचपावती जपून ठेवा.",
                ),
            },
            {
                "id": "c6",
                "text": _loc(
                    "Complete any bank Contact Point Verification (CPV) at your business location and activate SMS/UPI alerts once opened.",
                    "यदि बैंक कहे तो व्यवसाय स्थान पर भौतिक सत्यापन (CPV) पूरा करें और खाता खुलने पर SMS/UPI अलर्ट चालू करें।",
                    "बँकेने सांगितल्यास व्यवसायाच्या जागेवर प्रत्यक्ष पडताळणी (CPV) पूर्ण करा आणि खाते सुरू झाल्यावर SMS/UPI अलर्ट चालू करा.",
                ),
            },
        ],
    },
}


def _build_spoken_text(guide: dict, lang: str) -> str:
    """Complete instruction script for Sarvam TTS — zero identity numbers."""
    lines = [
        guide["title"][lang],
        guide["summary"][lang],
        guide["fee_note"][lang],
    ]
    req_heading = {
        "en": "Required information and documents:",
        "hi": "आवश्यक जानकारी और दस्तावेज़:",
        "mr": "आवश्यक माहिती आणि कागदपत्रे:",
    }[lang]
    lines.append(req_heading)
    for item in guide["requirements"]:
        lines.append(item[lang])
    step_heading = {
        "en": "Step by step instructions:",
        "hi": "चरण-दर-चरण निर्देश:",
        "mr": "टप्प्याटप्प्याने सूचना:",
    }[lang]
    lines.append(step_heading)
    for idx, step in enumerate(guide["steps"], 1):
        lines.append(f"{idx}. {step['text'][lang]}")
    return " ".join(lines)


def _gather_founder_facts(db: Session, founder_id: str) -> dict:
    network = db.get(NetworkProfile, founder_id)
    profile = db.get(FounderProfile, founder_id)
    memory = serialize_memory(db, founder_id, network)
    confirmed = memory["confirmed_fields"]
    scans = list(db.scalars(select(DocumentScan).where(DocumentScan.founder_id == founder_id)))
    report = db.get(BusinessReport, founder_id)

    def latest_confirmed(doc_type: str) -> DocumentScan | None:
        for scan in scans:
            if scan.document_type == doc_type and scan.status == "confirmed" and scan.confirmed_fields:
                return scan
        return None

    aadhaar = latest_confirmed("aadhaar")
    pan = latest_confirmed("pan")

    team_size = confirmed.get("team_size")
    state = confirmed.get("business_state")
    city = memory["signup"]["city"].strip() or None
    is_mh = state == "MH" or (
        state is None and city is not None and any(
            k in city.casefold()
            for k in ("pune", "mumbai", "nagpur", "nashik", "thane", "aurangabad", "kolhapur", "solapur", "satara", "sangli", "पुणे", "मुंबई", "नागपूर", "नाशिक")
        )
    )

    return {
        "founder_name": memory["signup"]["display_name"].strip() or None,
        "city": city,
        "business_state": state,
        "is_maharashtra": is_mh if (state is not None or city is not None) else None,
        "business_type": confirmed.get("business_type"),
        "product": confirmed.get("product"),
        "business_stage": confirmed.get("business_stage"),
        "team_size": team_size if type(team_size) is int else None,
        "capital_sector": confirmed.get("capital_sector"),
        "aadhaar_confirmed": aadhaar is not None,
        "aadhaar_masked": (aadhaar.confirmed_fields or {}).get("masked_reference") if aadhaar else None,
        "aadhaar_address": (aadhaar.confirmed_fields or {}).get("address") if aadhaar else None,
        "pan_confirmed": pan is not None,
        "pan_masked": (pan.confirmed_fields or {}).get("masked_reference") if pan else None,
        "report_ready": report is not None and profile is not None and report.profile_revision == profile.revision,
    }


def _applicability(guide_id: str, facts: dict) -> dict[str, str]:
    if guide_id == "udyam":
        biz = facts["business_type"] or facts["product"]
        if biz:
            return _loc(
                f"Relevant if your {biz} qualifies as a micro, small, or medium enterprise. Confirm classification on the official portal.",
                f"यदि आपका {biz} सूक्ष्म, लघु या मध्यम उद्यम की श्रेणी में आता है तो यह उपयोगी है। आधिकारिक पोर्टल पर वर्गीकरण की पुष्टि करें।",
                f"तुमचा {biz} सूक्ष्म, लघु किंवा मध्यम उद्योग गटात येत असल्यास ही नोंदणी उपयुक्त आहे. अधिकृत पोर्टलवर खात्री करा.",
            )
        return _loc(
            "Relevant for eligible micro, small, or medium enterprises. Add your business details in Co-Founder to personalize this note.",
            "योग्य सूक्ष्म, लघु या मध्यम उद्यमों के लिए उपयोगी। इस नोट को व्यक्तिगत बनाने के लिए सह-संस्थापक में व्यवसाय विवरण जोड़ें।",
            "पात्र सूक्ष्म, लघु किंवा मध्यम उद्योगांसाठी उपयुक्त. अधिक नेमक्या माहितीसाठी सहसंस्थापकमध्ये व्यवसाय तपशील भरा.",
        )

    if guide_id == "shop_act":
        if facts["is_maharashtra"] is False:
            return _loc(
                "Your profile indicates a business outside Maharashtra. Maharashtra Shop Act applies only within Maharashtra — check your state's labour portal.",
                "आपकी प्रोफ़ाइल महाराष्ट्र से बाहर का व्यवसाय दिखाती है। महाराष्ट्र शॉप एक्ट केवल महाराष्ट्र में लागू है — अपने राज्य का श्रम पोर्टल देखें।",
                "तुमच्या माहितीनुसार व्यवसाय महाराष्ट्राबाहेर आहे. महाराष्ट्र शॉप अ‍ॅक्ट फक्त महाराष्ट्रात लागू आहे — तुमच्या राज्याचे कामगार पोर्टल तपासा.",
            )
        team = facts["team_size"]
        if facts["is_maharashtra"] is True and type(team) is int:
            if team < 10:
                return _loc(
                    f"Based on {team} worker(s) in Maharashtra, the online Intimation route (Form F → Form G) may apply. Confirm the current statutory threshold on Aaple Sarkar.",
                    f"महाराष्ट्र में {team} कर्मचारी के आधार पर ऑनलाइन सूचना (फ़ॉर्म F → फ़ॉर्म G) लागू हो सकती है। आपले सरकार पर वर्तमान सीमा की पुष्टि करें।",
                    f"महाराष्ट्रात {team} कामगार संख्येवरून ऑनलाइन सूचना (फॉर्म F → फॉर्म G) लागू होऊ शकते. आपले सरकारवर सध्याची मर्यादा तपासा.",
                )
            return _loc(
                f"Based on {team} workers in Maharashtra, formal Registration may apply rather than Intimation. Confirm current rules on Aaple Sarkar.",
                f"महाराष्ट्र में {team} कर्मचारियों के आधार पर सूचना के बजाय औपचारिक पंजीकरण लागू हो सकता है। आपले सरकार पर वर्तमान नियम जाँचें।",
                f"महाराष्ट्रात {team} कामगारांमुळे सूचनेऐवजी औपचारिक नोंदणी लागू होऊ शकते. आपले सरकारवर सध्याचे नियम तपासा.",
            )
        if facts["is_maharashtra"] is True:
            return _loc(
                "Applies to commercial establishments in Maharashtra. Team size is not confirmed yet — confirm whether Intimation (Form F) or Registration applies on Aaple Sarkar.",
                "महाराष्ट्र के व्यावसायिक प्रतिष्ठानों पर लागू। कर्मचारियों की संख्या अभी पुष्ट नहीं है — आपले सरकार पर सूचना (फ़ॉर्म F) या पंजीकरण जाँचें।",
                "महाराष्ट्रातील व्यावसायिक आस्थापनांना लागू. कामगार संख्या अजून निश्चित नाही — आपले सरकारवर सूचना (फॉर्म F) की नोंदणी लागू आहे ते तपासा.",
            )
        return _loc(
            "Applies only if your business operates in Maharashtra. Confirm your state and worker count before filing.",
            "केवल तभी लागू जब आपका व्यवसाय महाराष्ट्र में हो। आवेदन से पहले अपना राज्य और कर्मचारी संख्या स्पष्ट करें।",
            "तुमचा व्यवसाय महाराष्ट्रात असल्यास लागू. अर्जापूर्वी राज्य आणि कामगार संख्या निश्चित करा.",
        )

    # current_account
    return _loc(
        "Recommended for separating business and personal money, especially before applying for bank loans or subsidies. Exact rules depend on your chosen bank.",
        "व्यवसाय और व्यक्तिगत पैसों को अलग रखने के लिए उपयोगी, विशेषकर ऋण या सब्सिडी आवेदन से पहले। सटीक नियम चुने हुए बैंक पर निर्भर करते हैं।",
        "व्यवसायाचे व वैयक्तिक पैसे वेगळे ठेवण्यासाठी उपयुक्त, विशेषतः कर्ज किंवा अनुदान अर्जापूर्वी. नेमक्या अटी निवडलेल्या बँकेवर अवलंबून असतात.",
    )


def _available_and_missing(guide_id: str, facts: dict) -> tuple[list[dict], list[dict]]:
    available: list[dict] = []
    missing: list[dict] = []

    def add_avail(en: str, hi: str, mr: str):
        available.append(_loc(en, hi, mr))

    def add_miss(en: str, hi: str, mr: str):
        missing.append(_loc(en, hi, mr))

    if facts["founder_name"]:
        add_avail(f"Founder name: {facts['founder_name']}", f"संस्थापक नाम: {facts['founder_name']}", f"संस्थापक नाव: {facts['founder_name']}")
    else:
        add_miss("Founder full name", "संस्थापक का पूरा नाम", "संस्थापकाचे पूर्ण नाव")

    biz = facts["business_type"] or facts["product"]
    if biz:
        add_avail(f"Business activity: {biz}", f"व्यवसाय गतिविधि: {biz}", f"व्यवसाय प्रकार: {biz}")
    else:
        add_miss("Business type / activity", "व्यवसाय का प्रकार / गतिविधि", "व्यवसायाचा प्रकार")

    if facts["city"]:
        add_avail(f"City: {facts['city']}", f"शहर: {facts['city']}", f"शहर: {facts['city']}")
    else:
        add_miss("Business city / district", "व्यवसाय का शहर / ज़िला", "व्यवसायाचे शहर / जिल्हा")

    if facts["aadhaar_confirmed"]:
        add_avail(
            f"Aadhaar record confirmed ({facts['aadhaar_masked']}; full number not stored)",
            f"आधार रिकॉर्ड पुष्ट ({facts['aadhaar_masked']}; पूरा नंबर संग्रहित नहीं)",
            f"आधार नोंद पुष्ट ({facts['aadhaar_masked']}; पूर्ण क्रमांक जतन नाही)",
        )
    else:
        add_miss(
            "Aadhaar (enter full number only on official portal / at bank)",
            "आधार (पूरा नंबर केवल आधिकारिक पोर्टल / बैंक में दर्ज करें)",
            "आधार (पूर्ण क्रमांक फक्त अधिकृत पोर्टल / बँकेत भरा)",
        )

    if facts["pan_confirmed"]:
        add_avail(
            f"PAN record confirmed ({facts['pan_masked']}; full number not stored)",
            f"पैन रिकॉर्ड पुष्ट ({facts['pan_masked']}; पूरा नंबर संग्रहित नहीं)",
            f"पॅन नोंद पुष्ट ({facts['pan_masked']}; पूर्ण क्रमांक जतन नाही)",
        )
    else:
        add_miss(
            "PAN card (enter full number only on official portal / at bank)",
            "पैन कार्ड (पूरा नंबर केवल आधिकारिक पोर्टल / बैंक में दर्ज करें)",
            "पॅन कार्ड (पूर्ण क्रमांक फक्त अधिकृत पोर्टल / बँकेत भरा)",
        )

    if guide_id == "udyam":
        add_miss("Active Aadhaar-linked mobile number (for OTP)", "सक्रिय आधार-लिंक्ड मोबाइल नंबर (OTP के लिए)", "आधारशी जोडलेला सुरू मोबाइल क्रमांक (OTP साठी)")
        add_miss("Enterprise bank account number and IFSC", "उद्यम का बैंक खाता नंबर और IFSC", "उद्योगाचा बँक खाते क्रमांक व IFSC")
        add_miss("NIC activity code and investment/turnover self-declaration", "NIC गतिविधि कोड और निवेश/टर्नओवर स्व-घोषणा", "NIC कोड आणि गुंतवणूक/उलाढाल स्वघोषणा")
        add_miss("GSTIN (only if legally required)", "GSTIN (केवल कानूनी रूप से आवश्यक हो तो)", "GSTIN (फक्त कायद्याने आवश्यक असल्यास)")
        if facts["team_size"] is not None:
            add_avail(f"Team size: {facts['team_size']}", f"टीम आकार: {facts['team_size']}", f"कामगार संख्या: {facts['team_size']}")
        else:
            add_miss("Employee / worker count", "कर्मचारी / कामगार संख्या", "कामगार संख्या")
    elif guide_id == "shop_act":
        if facts["aadhaar_address"]:
            add_avail(
                f"Address from confirmed Aadhaar record: {facts['aadhaar_address']}",
                f"पुष्ट आधार रिकॉर्ड से पता: {facts['aadhaar_address']}",
                f"पुष्ट आधार नोंदीवरील पत्ता: {facts['aadhaar_address']}",
            )
        else:
            add_miss("Full establishment postal address", "प्रतिष्ठान का पूरा डाक पता", "आस्थापनेचा पूर्ण पत्ता")
        if facts["team_size"] is not None:
            add_avail(f"Worker count: {facts['team_size']}", f"कर्मचारी संख्या: {facts['team_size']}", f"कामगार संख्या: {facts['team_size']}")
        else:
            add_miss("Worker count (to confirm Intimation vs Registration)", "कर्मचारी संख्या (सूचना बनाम पंजीकरण के लिए)", "कामगार संख्या (सूचना की नोंदणी हे ठरवण्यासाठी)")
        add_miss("Establishment photo with Marathi (Devanagari) signboard", "मराठी (देवनागरी) नामपट्टी के साथ प्रतिष्ठान की फ़ोटो", "मराठी (देवनागरी) नामफलकासह व्यवसायाचा फोटो")
        add_miss("Correct municipal corporation / local jurisdiction", "सही नगर निगम / स्थानीय क्षेत्राधिकार", "योग्य महापालिका / स्थानिक कार्यक्षेत्र")
        add_miss("Business commencement date", "व्यवसाय शुरू होने की तारीख", "व्यवसाय सुरू केल्याची तारीख")
    else:
        if facts["report_ready"]:
            add_avail("Business Project Report draft ready in My Docs", "मेरे दस्तावेज़ में बिज़नेस प्रोजेक्ट रिपोर्ट ड्राफ़्ट तैयार", "माझी कागदपत्रे मध्ये व्यवसाय प्रकल्प अहवाल मसुदा तयार")
        if facts["aadhaar_address"]:
            add_avail(
                f"Address from confirmed Aadhaar record: {facts['aadhaar_address']}",
                f"पुष्ट आधार रिकॉर्ड से पता: {facts['aadhaar_address']}",
                f"पुष्ट आधार नोंदीवरील पत्ता: {facts['aadhaar_address']}",
            )
        else:
            add_miss("Current business address proof", "व्यवसाय के वर्तमान पते का प्रमाण", "व्यवसायाच्या सध्याच्या पत्त्याचा पुरावा")
        add_miss("Passport-size photographs of proprietor", "मालक के पासपोर्ट आकार के फ़ोटो", "मालकाचे पासपोर्ट फोटो")
        add_miss("Two business activity proofs (e.g., Udyam, Shop Act, GST, or firm utility bill) — or check single-proof option with bank", "व्यवसाय गतिविधि के दो प्रमाण (जैसे उद्यम, शॉप एक्ट, GST या बिल) — या बैंक से एक प्रमाण विकल्प पूछें", "व्यवसायाचे दोन पुरावे (उदा. उद्यम, शॉप अ‍ॅक्ट, GST किंवा बिल) — किंवा बँकेत एक पुरावा पर्याय तपासा")
        add_miss("Chosen bank's official proprietorship current account checklist", "चुने हुए बैंक की आधिकारिक करंट अकाउंट सूची", "निवडलेल्या बँकेची अधिकृत चालू खाते यादी")

    return available, missing


def list_guidance(db: Session, founder_id: str) -> list[dict]:
    facts = _gather_founder_facts(db, founder_id)
    saved = {
        row.guide_id: row
        for row in db.scalars(select(GuidanceProgress).where(GuidanceProgress.founder_id == founder_id))
    }
    output = []
    for guide_id in GUIDE_IDS:
        guide = GUIDES[guide_id]
        row = saved.get(guide_id)
        valid_ids = {s["id"] for s in guide["steps"]}
        completed = [sid for sid in (row.completed_steps if row else []) if sid in valid_ids]
        status = (
            "ready" if len(completed) == len(guide["steps"])
            else ("in_progress" if completed else "not_started")
        )
        available, missing = _available_and_missing(guide_id, facts)
        output.append({
            "id": guide_id,
            "title": guide["title"],
            "summary": guide["summary"],
            "applicability": _applicability(guide_id, facts),
            "fee_note": guide["fee_note"],
            "source_url": guide["source_url"],
            "source_label": guide["source_label"],
            "checked_on": guide["checked_on"],
            "requirements": guide["requirements"],
            "available_info": available,
            "missing_info": missing,
            "steps": guide["steps"],
            "spoken_text": {lang: _build_spoken_text(guide, lang) for lang in ("en", "hi", "mr")},
            "progress": {
                "completed_steps": completed,
                "completed_count": len(completed),
                "total_steps": len(guide["steps"]),
                "status": status,
                "updated_at": row.updated_at if row else None,
            },
            "sheet_download_path": f"/api/v1/documents/guidance/{guide_id}/sheet",
        })
    return output


def update_progress(db: Session, founder_id: str, guide_id: str, body: ProgressUpdate) -> dict:
    if guide_id not in GUIDES:
        raise HTTPException(404)
    valid_ids = {s["id"] for s in GUIDES[guide_id]["steps"]}
    # Preserve order while deduplicating and rejecting unknown step IDs.
    deduped = []
    for sid in body.completed_steps:
        if sid not in valid_ids:
            raise HTTPException(422)
        if sid not in deduped:
            deduped.append(sid)
    status = (
        "ready" if len(deduped) == len(valid_ids)
        else ("in_progress" if deduped else "not_started")
    )
    now = int(time.time())
    db.execute(
        insert(GuidanceProgress)
        .values(
            founder_id=founder_id,
            guide_id=guide_id,
            completed_steps=deduped,
            status=status,
            updated_at=now,
        )
        .on_conflict_do_update(
            index_elements=["founder_id", "guide_id"],
            set_={"completed_steps": deduped, "status": status, "updated_at": now},
        )
    )
    db.commit()
    return next(item for item in list_guidance(db, founder_id) if item["id"] == guide_id)


def render_reference_sheet_pdf(db: Session, founder_id: str, guide_id: str) -> bytes:
    if guide_id not in GUIDES:
        raise HTTPException(404)
    guide = GUIDES[guide_id]
    facts = _gather_founder_facts(db, founder_id)
    blank = '<span class="blank">____________________________ (fill on official portal / at bank)</span>'

    def row(label: str, value: str | int | None) -> str:
        val_html = escape(str(value)) if value is not None and str(value).strip() else blank
        return f"<tr><th>{escape(label)}</th><td>{val_html}</td></tr>"

    rows = [
        row("Founder / Proprietor name", facts["founder_name"]),
        row("Business type / activity", facts["business_type"] or facts["product"]),
        row("City / district", facts["city"]),
        row("Aadhaar record status (masked only)", f"Confirmed ({facts['aadhaar_masked']}) — enter full number only on official portal" if facts["aadhaar_confirmed"] else None),
        row("PAN record status (masked only)", f"Confirmed ({facts['pan_masked']}) — enter full number only on official portal" if facts["pan_confirmed"] else None),
    ]
    if guide_id == "udyam":
        rows.extend([
            row("Aadhaar-linked mobile number (for OTP)", None),
            row("Enterprise bank account & IFSC", None),
            row("NIC activity code", None),
            row("GSTIN (if legally required)", None),
            row("Employee / worker count", facts["team_size"]),
        ])
    elif guide_id == "shop_act":
        rows.extend([
            row("Establishment postal address", facts["aadhaar_address"]),
            row("Worker count", facts["team_size"]),
            row("Municipal corporation / local jurisdiction", None),
            row("Date of commencement", None),
            row("Photo with Marathi signboard ready?", None),
        ])
    else:
        rows.extend([
            row("Current business address", facts["aadhaar_address"]),
            row("Chosen bank & branch", None),
            row("Business activity proof 1 (e.g., Udyam / Shop Act)", None),
            row("Business activity proof 2 (if required by bank)", None),
            row("Business Project Report ready?", "Yes — draft generated in My Docs" if facts["report_ready"] else None),
        ])

    template_path = Path(__file__).resolve().parents[1] / "templates" / "guidance_sheet.html"
    html = Template(template_path.read_text(encoding="utf-8")).substitute(
        title=escape(guide["title"]["en"]),
        founder_name=escape(facts["founder_name"] or "Founder"),
        generated_date=datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M"),
        checked_on=escape(guide["checked_on"]),
        purpose=escape(guide["summary"]["en"]),
        applicability=escape(_applicability(guide_id, facts)["en"]),
        prefilled_rows="".join(rows),
        requirements_items="".join(f"<li>{escape(r['en'])}</li>" for r in guide["requirements"]),
        step_items="".join(f"<li>{escape(s['text']['en'])}</li>" for s in guide["steps"]),
        source_url=escape(guide["source_url"]),
        fee_note=escape(guide["fee_note"]["en"]),
    )

    def blocked_fetch(_url):
        raise ValueError("External fetch disabled")

    return HTML(string=html, url_fetcher=blocked_fetch).write_pdf()
