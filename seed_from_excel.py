import json
import os
import re
import datetime
import hashlib
import secrets
import openpyxl

EXCEL_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data.xlsx")
DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data")
UPLOADS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads")
STORE_PATH = os.path.join(DATA_DIR, "store.json")


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1)
    return f"scrypt${salt}${dk.hex()}"


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def infer_award_dept(category: str) -> str:
    c = category.strip()
    if "Far Western" in c:
        return "Far Western Region"
    if "Central Region" in c:
        return "Central Region"
    if "P2 Region 1" in c:
        return "Province 2 — Region 1"
    if "P2 Region 2" in c:
        return "Province 2 — Region 2"
    if "Eastern Region" in c:
        return "Eastern Region"
    if "Access Network" in c:
        return "Technical Operation (ANO Inside Valley)"
    if "Corporate Network" in c:
        return "Technical Operation (CNO)"
    if "Retail Business" in c:
        return "Retail Business Department"
    if "Customer Experience" in c:
        return "Customer Experience Department"
    if "Engineering" in c:
        return "Engineering Department"
    if "Enterprise Business" in c:
        return "Enterprise Business Department"
    if "Finance" in c:
        return "Finance & Procurement Department"
    if "Human Resources" in c:
        return "Human Resources Department"
    if "Partner" in c:
        return "Strategic Partners"
    if "Branch" in c:
        return "Branch Network"
    if "Year" in c:
        return "Company-Wide Excellence"
    if "Silver Jubilee" in c:
        return "25+ Years Excellence"
    return "Subisu Limited"


def build_store() -> dict:
    wb = openpyxl.load_workbook(EXCEL_PATH, data_only=True)

    # 1. Itinerary
    ws_it = wb["Iternity"]
    itinerary = []
    for row in ws_it.iter_rows(min_row=2, values_only=True):
        sn = row[0]
        if sn is None or not isinstance(sn, (int, float)):
            continue
        status_raw = str(row[6] or "Not Started").strip()
        status = "upcoming"
        if status_raw.lower() in ("completed", "done"):
            status = "done"
        elif status_raw.lower() in ("in progress", "live"):
            status = "live"
        itinerary.append({
            "id": f"it-{int(sn):02d}",
            "sn": int(sn),
            "time": str(row[1] or "").strip(),
            "duration": int(row[2]) if isinstance(row[2], (int, float)) else 0,
            "title": str(row[3] or "").strip(),
            "team": str(row[4] or "").strip(),
            "presenter": str(row[5] or "").strip(),
            "status": status,
            "active": True
        })

    # 2. Service Award Groups
    ws_sg = wb["Service Award Groups"]
    service_groups = []
    for row in ws_sg.iter_rows(min_row=2, values_only=True):
        milestone = str(row[0] or "").strip()
        if not milestone or milestone.upper() == "TOTAL":
            continue
        years_match = re.search(r"(\d+)", milestone)
        years = int(years_match.group(1)) if years_match else 0
        start_val = row[4].strftime("%H:%M") if isinstance(row[4], datetime.time) else str(row[4] or "")
        end_val = row[5].strftime("%H:%M") if isinstance(row[5], datetime.time) else str(row[5] or "")
        service_groups.append({
            "id": f"sg-{years}",
            "years": years,
            "label": milestone,
            "group": str(row[1] or "Full group").strip(),
            "count": int(row[2]) if isinstance(row[2], (int, float)) else 0,
            "awardItem": str(row[3] or "").strip(),
            "start": start_val,
            "end": end_val,
            "duration": int(row[6]) if isinstance(row[6], (int, float)) else 0,
            "presenter": str(row[7] or "").strip(),
            "team": str(row[8] or "").strip(),
            "remarks": str(row[9] or "").strip(),
            "active": True
        })

    # 3. Service Award Handover (71 employees)
    ws_sa = wb["service award handover"]
    service_awardees = []
    for idx, row in enumerate(ws_sa.iter_rows(min_row=2, values_only=True), start=1):
        years = row[0]
        emp_name = row[3]
        if years is None or not emp_name:
            continue
        anniv_date = ""
        if isinstance(row[1], (datetime.datetime, datetime.date)):
            anniv_date = row[1].strftime("%Y-%m-%d")
        elif row[1]:
            anniv_date = str(row[1])
        emp_code = str(row[2] or "").strip()
        service_awardees.append({
            "id": f"sa-{emp_code or idx}",
            "years": int(years),
            "anniversaryDate": anniv_date,
            "empCode": emp_code,
            "name": str(emp_name).strip(),
            "department": str(row[4] or "").strip(),
            "handoverBy": str(row[5] or "").strip(),
            "photoUrl": "",
            "quote": "",
            "frameStyle": "silver-jubilee" if int(years) >= 25 else "royal-blue",
            "active": True
        })

    # 4. Award Categories (17 categories, total NPR 340,000)
    ws_ac = wb["Award Category"]
    award_categories = []
    cat_index = 1
    # Map presenter and schedule slot from itinerary items 18..34
    it_map = {it["title"].replace("Award Ceremony: ", "").strip().lower(): it for it in itinerary if it["sn"] >= 18 and it["sn"] <= 34}
    for row in ws_ac.iter_rows(min_row=3, values_only=True):
        cat_name = row[1]
        amount = row[2]
        if not cat_name or not isinstance(amount, (int, float)):
            continue
        cat_str = str(cat_name).strip()
        if "total" in cat_str.lower():
            continue
        matched_it = it_map.get(cat_str.lower())
        tier = "grand" if amount >= 50000 else ("premier" if amount >= 20000 else "excellence")
        award_categories.append({
            "id": f"aw-{cat_index:02d}",
            "order": cat_index,
            "name": cat_str,
            "department": infer_award_dept(cat_str),
            "amount": int(amount),
            "currency": "NPR",
            "tier": tier,
            "presenter": matched_it["presenter"] if matched_it else "Management Team",
            "scheduleTime": matched_it["time"] if matched_it else "",
            "description": (
                "Highest honor celebrating extraordinary leadership, impact, and values across Subisu."
                if tier == "grand"
                else (
                    "Recognizing outstanding partnership and branch performance in 2026."
                    if tier == "premier"
                    else "Celebrating exceptional dedication, ownership, and service excellence in 2026."
                )
            ),
            "frameStyle": "trophy-gold" if tier == "grand" else ("silver-jubilee" if tier == "premier" else "royal-blue"),
            "active": True,
            "nomineesPublished": False,
            "winnerPublished": False,
            "nominees": [],
            "winner": None
        })
        cat_index += 1

    # 5. Executive Messages (seeded with real leaders from data.xlsx)
    executives = [
        {
            "id": "exec-president",
            "name": "Sudhir Parajuli",
            "role": "President",
            "department": "Board of Directors",
            "photoUrl": "",
            "videoUrl": "",
            "videoActive": True,
            "tagline": "26 Years of Connecting Nepal, Together.",
            "shortQuote": "Every fiber laid and every customer served over these 26 years carries the dedication of our 2,100-strong Subisu family.",
            "fullMessage": (
                "Dear Subisu Family,\n\n"
                "Warmest congratulations on completing 26 remarkable years of Subisu Limited! From our earliest days of building Nepal's digital backbone "
                "to becoming a trusted household and enterprise connectivity partner across the nation, this milestone belongs to every single member of our team—"
                "both those celebrating together in person and the 2,000 colleagues joining us virtually from every corner of the country.\n\n"
                "Our journey has always been about resilience, innovation, and putting people first. As we honor our 71 long-service awardees and recognize "
                "our top performers of 2026, let us carry forward the same unity and passion into our next quarter-century.\n\n"
                "Thank you for your unwavering trust and commitment."
            ),
            "order": 1,
            "accent": "gold",
            "active": True
        },
        {
            "id": "exec-ceo",
            "name": "Binaya Mohan Saud",
            "role": "Chief Executive Officer",
            "department": "Executive Leadership",
            "photoUrl": "",
            "videoUrl": "",
            "videoActive": True,
            "tagline": "Excellence, Integrity, and Relentless Innovation.",
            "shortQuote": "Today we celebrate not just a date on the calendar, but the spirit of 26 years of bold engineering and heartfelt customer care.",
            "fullMessage": (
                "Dear Colleagues and Valued Partners,\n\n"
                "Happy 26th Anniversary! Reaching 26 years in a fast-evolving technology landscape is proof of what disciplined teamwork and shared purpose can achieve.\n\n"
                "Whether you work in field operations, customer experience, engineering, retail, enterprise, finance, HR, or our regional branches—your daily effort "
                "keeps homes connected, businesses thriving, and communities moving forward.\n\n"
                "This year's celebration brings together 100 invited representatives on site and our entire 2,000+ virtual audience online so that no one misses a moment "
                "of pride. Congratulations to all nominees, award winners, and our Silver Jubilee honorees!"
            ),
            "order": 2,
            "accent": "blue",
            "active": True
        },
        {
            "id": "exec-coo",
            "name": "Anil Kumar Bohara",
            "role": "A.CEO / Chief Operating Officer",
            "department": "Operations & Strategy",
            "photoUrl": "",
            "videoUrl": "",
            "videoActive": True,
            "tagline": "One Team. One Network. One Vision.",
            "shortQuote": "Our strength lies in our synergy across regions, departments, and partners who deliver excellence every single day.",
            "fullMessage": (
                "Dear Subisu Team,\n\n"
                "It is my privilege to welcome you all to the Subisu 26th Anniversary Celebration! Over the past year, our teams have shown remarkable agility, "
                "solving complex operational challenges and elevating our service standards nationwide.\n\n"
                "To our 71 colleagues celebrating 10, 15, 20, and 25 years with Subisu—your loyalty is the cornerstone of our culture. And to every nominee and winner "
                "of the Best Employee, Best Branch, and Best Partner Awards 2026: you set the benchmark for us all.\n\n"
                "Let us enjoy today's celebration, cheer loudly for one another, and step boldly into an even brighter Year 27!"
            ),
            "order": 3,
            "accent": "cyan",
            "active": True
        },
        {
            "id": "exec-leadership",
            "name": "Subash Adhikari",
            "role": "Executive Leadership",
            "department": "Management Committee",
            "photoUrl": "",
            "videoUrl": "",
            "videoActive": True,
            "tagline": "Proud of Our Regions. Inspired by Our People.",
            "shortQuote": "From Far Western to Eastern Region, our people are the heartbeat behind every milestone we celebrate today.",
            "fullMessage": (
                "Dear Friends across Subisu,\n\n"
                "Celebrating 26 years fills us all with immense pride and gratitude. Across every province, branch, and technical hub, our teams continue to go "
                "above and beyond—even in the most demanding weather and terrain.\n\n"
                "We also hold in our hearts those affected by the Bhotekoshi floods and stand together as a responsible Subisu community.\n\n"
                "Congratulations to every honoree today. May our bond grow stronger and our impact deeper with every passing year!"
            ),
            "order": 4,
            "accent": "navy",
            "active": True
        }
    ]

    # 6. Default Wishes (subtle seed so Wishes Wall looks warm; admin can hide/delete anytime)
    wishes = [
        {
            "id": "wish-01",
            "name": "Subisu HR & ATF Team",
            "department": "Organizing Committee",
            "message": "Welcome to all 2,000+ colleagues joining online and our 100 invited guests at the venue! Drop your wishes and cheer for our awardees below!",
            "createdAt": "2026-12-22T08:30:00+05:45",
            "active": True
        }
    ]

    default_admin_pass = os.environ.get("SUBISU_ADMIN_PASSWORD", "Subisu@26")

    return {
        "meta": {
            "appName": "Subisu 26th Anniversary Celebration",
            "organization": "Subisu Limited",
            "tagline": "26 Years of Connecting Nepal — One Family, Live Together",
            "eventDate": "2026-12-22T09:00:00+05:45",
            "eventDisplayDate": "December 22, 2026 • 8:30 AM – 2:00 PM NPT",
            "venueName": "Subisu Anniversary Grand Hall, Kathmandu",
            "inPersonCapacity": 100,
            "virtualAudienceTarget": 2000,
            "dressCode": "Formal / Subisu Blue & Gold Touch",
            "registrationTime": "8:30 AM – 9:00 AM NPT",
            "vipNote": "Seating & printed passes are reserved exclusively for the Top 100 Invited Guests. All 2,000+ Subisu employees are warmly invited to join the HD live broadcast and interactive awards reveal right here—no login required!",
            "tickerText": "Welcome to Subisu 26th Anniversary Celebration! 71 Service Awardees. 17 Award Categories.",
            "eventStatus": "upcoming",  # upcoming | live | intermission | tribute | ended
            "tributeBanner": {
                "title": "Moment of Silence",
                "message": "We pause together in solemn remembrance and solidarity for the victims of the Bhotekoshi floods.",
                "active": False
            },
            "updatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat()
        },
        "sections": {
            "ticker": {"label": "Top Announcement Ticker", "active": True},
            "tribute": {"label": "Moment of Silence / Tribute Banner", "active": False},
            "hero": {"label": "Hero Banner", "active": True},
            "countdown": {"label": "Live Countdown Timer", "active": True},
            "liveFeed": {"label": "Live Feed Video Broadcast", "active": True},
            "reactions": {"label": "Live Audience Reactions Bar", "active": True},
            "executives": {"label": "CEO & Executive Messages", "active": True},
            "awards": {"label": "Award Categories, Nominees & Winners", "active": True},
            "nominees": {"label": "Nominees Showcase (inside Awards)", "active": True},
            "winners": {"label": "Winners Framed Showcase (inside Awards)", "active": True},
            "serviceAwards": {"label": "Long Service Awardees (71 Employees)", "active": True},
            "itinerary": {"label": "On Stage & Up Next (Live Schedule)", "active": True},
            "wishes": {"label": "Employee Wishes Wall", "active": True},
            "feedback": {"label": "Virtual Participant Feedback Form", "active": True}
        },
        "liveStream": {
            "active": True,
            "isLive": True,
            "streamTitle": "Subisu 26th Anniversary — Main Stage Live Feed",
            "streamSubtitle": "HD broadcast directly from the Anniversary Hall for all virtual members",
            "sourceType": "youtube",  # youtube | vimeo | facebook | mp4 | iframe | standby
            "url": "",
            "backupUrl": "",
            "posterText": "Live Broadcast Standby — Program begins at 9:00 AM NPT",
            "currentViewerBoost": 0,
            "showViewerCount": True
        },
        "stageSpotlight": {
            "active": False,
            "type": "idle",  # idle | winner | nominee | service | executive | message
            "title": "Subisu 26th Anniversary",
            "subtitle": "Celebrating 26 Years of Connecting Nepal",
            "targetId": None,
            "frameStyle": "royal-blue",
            "showConfetti": False,
            "updatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat()
        },
        "reactions": {
            "clap": 124,
            "heart": 98,
            "trophy": 76,
            "sparkle": 64,
            "party": 52
        },
        "executives": executives,
        "awardCategories": award_categories,
        "serviceGroups": service_groups,
        "serviceAwardees": service_awardees,
        "itinerary": itinerary,
        "wishes": wishes,
        "feedback": [],
        "admin": {
            "username": "admin",
            "passwordHash": hash_password(default_admin_pass),
            "sessions": {}
        }
    }


def main():
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(UPLOADS_DIR, exist_ok=True)
    store = build_store()
    with open(STORE_PATH, "w", encoding="utf-8") as f:
        json.dump(store, f, indent=2, ensure_ascii=False)
    print(
        f"Seeded {STORE_PATH}: "
        f"{len(store['itinerary'])} itinerary items, "
        f"{len(store['serviceGroups'])} service groups, "
        f"{len(store['serviceAwardees'])} service awardees, "
        f"{len(store['awardCategories'])} award categories, "
        f"{len(store['executives'])} executive cards."
    )


if __name__ == "__main__":
    main()
