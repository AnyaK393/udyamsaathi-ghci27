"""Fictional Network listings. Prices are illustrative rupees per named unit."""
from sqlalchemy import ForeignKey, JSON
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


class NetworkListing(Base):
    __tablename__ = 'network_listings'
    user_id: Mapped[str] = mapped_column(ForeignKey('network_profiles.user_id'), primary_key=True)
    details: Mapped[dict] = mapped_column(JSON)


# Update only the exact old labels for these seed accounts. Never replace an edited name.
LEGACY_NAMES = {
    'supplier': 'Demo Packaging Supplier',
    'mentor_demo': 'Demo Papad Mentor',
    'ingredients_demo': 'Demo Ingredients Supplier',
    'transport_demo': 'Demo Transport Supplier',
    'equipment_demo': 'Demo Equipment Supplier',
    'foodpack_demo': 'Demo Food-Pack Supplier',
    'labels_demo': 'Demo Label Supplier',
    'mentor_food_demo': 'Demo Food Mentor',
    'fabric_demo': 'Demo Fabric Supplier',
    'sewing_demo': 'Demo Sewing Equipment',
    'mentor_tailor_demo': 'Demo Tailoring Mentor',
    'parts_demo': 'Demo Repair Parts',
    'tools_demo': 'Demo Repair Tools',
    'mentor_repair_demo': 'Demo Repair Mentor',
    'craft_demo': 'Demo Craft Materials',
    'mentor_craft_demo': 'Demo Craft Mentor',
    'mentor_general_demo': 'Demo Business Mentor',
}

# Existing demo accounts retain their original trade, city and login.
# username, name, trade, city, languages, industry, specialty (en|mr|hi), years, format, availability, professional background
MENTORS = [
    ('mentor_demo', 'Meera Kadam', 'papad', 'Nashik', 'mr hi', 'food', 'Papad drying and batch costing|पापड वाळवणे व तुकडीचा खर्च|पापड़ सुखाना और बैच की लागत', 12, 'voice', 'evenings', 'Papad producer|पापड उत्पादक|पापड़ निर्माता'),
    ('mentor_food_demo', 'Vidya More', 'food advice', 'Pune', 'mr en', 'food', 'Pickles and spice packaging|लोणची व मसाला पॅकिंग|अचार और मसाला पैकिंग', 8, 'whatsapp', 'weekends', 'Food packer|खाद्यपदार्थ पॅकिंग व्यावसायिक|खाद्य पैकिंग व्यवसायी'),
    ('mentor_tailor_demo', 'Rupa Kale', 'tailoring', 'Nashik', 'mr hi', 'clothing', 'Tailoring and blouse patterns|शिवणकाम व ब्लाउजचे नमुने|सिलाई और ब्लाउज के पैटर्न', 16, 'voice', 'weekdays', 'Tailoring instructor|शिवणकाम प्रशिक्षक|सिलाई प्रशिक्षक'),
    ('mentor_repair_demo', 'Nikhil Jadhav', 'mobile repair', 'Nashik', 'hi en', 'services', 'Mobile repair estimates|मोबाइल दुरुस्तीचे अंदाजपत्रक|मोबाइल मरम्मत की लागत', 7, 'voice', 'evenings', 'Mobile technician|मोबाइल तंत्रज्ञ|मोबाइल तकनीशियन'),
    ('mentor_craft_demo', 'Swara Joshi', 'handmade gifts', 'Nashik', 'mr en', 'craft', 'Handmade gift pricing|हस्तनिर्मित भेटवस्तूंचे दर|हस्तनिर्मित उपहारों की कीमत', 9, 'whatsapp', 'weekends', 'Craft seller|हस्तकला विक्रेता|हस्तशिल्प विक्रेता'),
    ('mentor_general_demo', 'Arun Mane', 'business basics', 'Nashik', 'mr hi en', 'business', 'First orders and budgeting|पहिली ऑर्डर व अर्थसंकल्प|पहला ऑर्डर और बजट', 14, 'voice', 'weekdays', 'Small business trainer|लघुउद्योग प्रशिक्षक|लघु व्यवसाय प्रशिक्षक'),
    ('demo_beauty_coach', 'Naina Pawar', 'beauty', 'Kolhapur', 'mr hi', 'beauty', 'Salon bookings and hygiene|सलून बुकिंग व स्वच्छता|सैलून बुकिंग और स्वच्छता', 6, 'whatsapp', 'evenings', 'Salon owner|सलून संचालक|सैलून संचालक'),
    ('demo_dairy_coach', 'Sagar Bhosale', 'dairy', 'Satara', 'mr', 'farm', 'Dairy collection routes|दूध संकलन मार्ग|दूध संग्रह मार्ग', 15, 'voice', 'weekdays', 'Dairy operator|दुग्धव्यवसाय चालक|डेयरी संचालक'),
    ('demo_farm_coach', 'Ira Desai', 'agriculture', 'Belagavi', 'hi en kn', 'farm', 'Vegetable grading and sales|भाजीपाला प्रतवारी व विक्री|सब्ज़ी की छँटाई और बिक्री', 10, 'voice', 'weekends', 'Produce trader|शेतमाल व्यापारी|कृषि उपज व्यापारी'),
    ('demo_retail_coach', 'Neha Rane', 'retail', 'Mumbai', 'mr hi en', 'retail', 'Retail stock planning|किरकोळ दुकानातील साठा नियोजन|खुदरा दुकान में स्टॉक योजना', 11, 'voice', 'weekdays', 'Retail shop owner|दुकानदार|दुकानदार'),
    ('demo_shipping_coach', 'Parag Patil', 'logistics', 'Nagpur', 'mr hi', 'logistics', 'Packaging and delivery costs|पॅकिंग व वितरण खर्च|पैकिंग और डिलीवरी खर्च', 8, 'whatsapp', 'evenings', 'Dispatch coordinator|वितरण समन्वयक|वितरण समन्वयक'),
    ('demo_accounts_coach', 'Asha Jain', 'accounting', 'Pune', 'hi en', 'business', 'Accounting and registration guidance|लेखांकन व नोंदणी मार्गदर्शन|लेखा और पंजीकरण मार्गदर्शन', 13, 'voice', 'weekends', 'Bookkeeper|लेखापाल|लेखाकार'),
    ('demo_sales_coach', 'Tanvi Shah', 'marketing', 'Surat', 'hi gu en', 'retail', 'Digital marketing and WhatsApp selling|डिजिटल विपणन व WhatsApp विक्री|डिजिटल मार्केटिंग और WhatsApp बिक्री', 5, 'whatsapp', 'weekdays', 'Digital marketer|डिजिटल विपणन तज्ज्ञ|डिजिटल मार्केटिंग विशेषज्ञ'),
    ('demo_spice_coach', 'Anita Mali', 'spices', 'Solapur', 'mr hi', 'food', 'Spice grinding and sourcing|मसाला दळण व खरेदी|मसाला पिसाई और खरीद', 17, 'voice', 'evenings', 'Spice processor|मसाला उत्पादक|मसाला निर्माता'),
    ('demo_design_coach', 'Radha Sawant', 'apparel', 'Thane', 'mr en', 'clothing', 'Garment size charts|कपड्यांची मापे|कपड़ों के माप', 9, 'whatsapp', 'weekends', 'Garment designer|वस्त्र रचनाकार|परिधान डिज़ाइनर'),
]

# username, business, trade, city, languages, category, offer, price, minimum units, unit, fulfilment
SUPPLIERS = [
    ('supplier','Mogra Packs','packaging','Pune','mr hi','packaging','Food pouches|खाद्यपदार्थांच्या पिशव्या|खाद्य पाउच',3,25,'piece','both'),
    ('ingredients_demo','Kaveri Mills','ingredients','Pune','mr','food','Urad flour for papad|पापडासाठी उडीद पीठ|पापड़ के लिए उड़द आटा',125,2,'kg','pickup'),
    ('transport_demo','Disha Dispatch','transport','Pune','hi en','logistics','Local parcel delivery|स्थानिक पार्सल वितरण|स्थानीय पार्सल डिलीवरी',60,1,'parcel','delivery'),
    ('equipment_demo','Usha Kitchen Works','equipment','Pune','mr hi','food','Papad rolling boards|पापड पोळपाट|पापड़ बेलने के बोर्ड',280,1,'piece','both'),
    ('foodpack_demo','Nira Jars','packaging','Pune','mr en','packaging','Pickle jars with lids|झाकणासह लोणच्याच्या बरण्या|ढक्कन सहित अचार के जार',18,12,'piece','pickup'),
    ('labels_demo','Kiran Prints','labels','Pune','mr hi en','packaging','Product label stickers|उत्पादन लेबल स्टिकर|उत्पाद लेबल स्टिकर',2,100,'piece','delivery'),
    ('fabric_demo','Rang Cotton','fabric','Pune','hi en','clothing','Cotton tailoring fabric|शिवणकामासाठी सुती कापड|सिलाई के लिए सूती कपड़ा',95,3,'metre','both'),
    ('sewing_demo','Sakhi Sewing','sewing equipment','Pune','mr hi','clothing','Sewing needle sets|शिवण सुयांचे संच|सिलाई सुई सेट',40,2,'set','pickup'),
    ('parts_demo','Volt Spares','electronic parts','Pune','hi en','services','Mobile charging ports|मोबाइल चार्जिंग पोर्ट|मोबाइल चार्जिंग पोर्ट',55,5,'piece','delivery'),
    ('tools_demo','Tej Tools','repair tools','Pune','mr en','services','Mobile repair tool kits|मोबाइल दुरुस्ती संच|मोबाइल मरम्मत किट',490,1,'set','pickup'),
    ('craft_demo','Patra Paper','craft materials','Pune','mr hi','craft','Handmade paper sheets|हाताने बनवलेला कागद|हाथ से बना कागज़',12,10,'piece','both'),
    ('demo_masala','Sahyadri Spice','spices','Solapur','mr hi','food','Chilli powder|तिखट|मिर्च पाउडर',260,2,'kg','delivery'),
    ('demo_mango','Kokan Orchard','agriculture','Ratnagiri','mr','farm','Raw mangoes for pickles|लोणच्याच्या कैऱ्या|अचार के लिए कच्चे आम',48,20,'kg','pickup'),
    ('demo_dairy','Shivar Dairy','dairy','Satara','mr hi','farm','Milk for sweets|मिठाईसाठी दूध|मिठाई के लिए दूध',58,10,'litre','delivery'),
    ('demo_thread','Sui Threads','tailoring','Nashik','mr en','clothing','Embroidery thread packs|भरतकामाचे दोरे|कढ़ाई के धागे',65,3,'set','both'),
    ('demo_salon','Petal Supplies','beauty','Mumbai','hi en','beauty','Salon towel sets|सलून टॉवेल संच|सैलून तौलिया सेट',190,2,'set','delivery'),
    ('demo_soap','Tulsi Care','personal care','Kolhapur','mr hi','beauty','Soap moulds|साबणाचे साचे|साबुन के साँचे',110,4,'piece','pickup'),
    ('demo_baskets','Venu Craft','handicrafts','Nagpur','mr hi','craft','Bamboo gift baskets|बांबूच्या भेट टोपल्या|बाँस की उपहार टोकरियाँ',80,6,'piece','both'),
    ('demo_bags','Tara Bags','retail','Thane','mr en','retail','Reusable carry bags|पुन्हा वापरता येणाऱ्या पिशव्या|दोबारा इस्तेमाल योग्य थैले',9,50,'piece','delivery'),
    ('demo_boxes','Sangam Cartons','packaging','Nashik','mr hi','packaging','Corrugated shipping boxes|पुठ्ठ्याचे बॉक्स|गत्ते के डिब्बे',16,100,'piece','both'),
    ('demo_courier','Pul Express','logistics','Belagavi','kn hi en','logistics','Intercity courier|आंतरशहर कुरिअर|अंतरशहरी कूरियर',120,1,'parcel','pickup'),
    ('demo_books','Lekha Desk','accounting','Thane','mr hi en','business','Bookkeeping sessions|हिशेब लेखन सत्र|बहीखाता सत्र',350,1,'session','remote'),
    ('demo_catalog','Chitra Studio','marketing','Mumbai','hi en','retail','WhatsApp catalogue photos|WhatsApp सूचीसाठी छायाचित्रे|WhatsApp कैटलॉग तस्वीरें',75,5,'piece','remote'),
    ('demo_repair','Nava Service','mobile repair','Nagpur','mr hi','services','Screen fitting service|स्क्रीन बसवण्याची सेवा|स्क्रीन लगाने की सेवा',180,1,'piece','pickup'),
    ('demo_cloth','Neel Fabrics','fabric','Surat','gu hi en','clothing','Printed dress material|छापील ड्रेस कापड|छपा हुआ कपड़ा',85,30,'metre','delivery'),
]


def catalog():
    for role, rows in [('mentor', MENTORS), ('supplier', SUPPLIERS)]:
        for username, name, trade, city, languages, industry, offer, *terms in rows:
            details = dict(languages=languages.split(), industry=industry,
                           specialty=dict(zip(('en', 'mr', 'hi'), offer.split('|'), strict=True)))
            if role == 'mentor':
                years, guidance, availability, background = terms
                details["background"] = dict(zip(("en", "mr", "hi"), background.split("|"), strict=True))
                details.update(years=years, guidance=guidance, availability=availability)
            else:
                price, minimum, unit, delivery = terms
                details.update(price=price, minimum=minimum, unit=unit, delivery=delivery,
                               small_order=minimum <= 25 and price * minimum <= 1000)
            yield username, role, name, trade, city, details
