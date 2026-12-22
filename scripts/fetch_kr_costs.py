"""Write South Korea's living costs (not rent) into public/data/kr.json.

Run after fetch_kr.py, which rewrites the regions. Nothing is downloaded: the
Korean statistics office's open data needs a Korean phone number, so these
figures are typed here with their source, and checked by hand once a year.
Last checked December 2026.

Usage: python3 scripts/fetch_kr_costs.py
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "kr.json"

CAPITAL = ("seoul", "incheon", "gyeonggi")


def cost(value: int, kind: str, en: str, nl: str) -> dict:
    return {"value": value, "type": kind, "note": {"en": en, "nl": nl}}


COSTS = {
    "util": cost(70000, "estimate",
                 "Building maintenance fee (gwanribi), often with water. No published average outside Seoul: this is our estimate, a little below Seoul's",
                 "Onderhoudskosten van het gebouw (gwanribi), vaak met water. Buiten Seoel bestaat geen gepubliceerd gemiddelde: dit is onze schatting, iets onder die van Seoel"),
    # 170 to 200 kWh is 27,000 to 31,000 won; gas from 10,000 won in summer to
    # 33,000 to 45,000 won in winter averages about 25,000 won.
    "energy": cost(55000, "estimate",
                   "Yearly average for one person in a small home: about ₩30,000 of electricity (170 to 200 kWh) and ₩25,000 of city gas. Winter months cost more",
                   "Jaargemiddelde voor één persoon in een kleine woning: ongeveer ₩30.000 elektriciteit (170 tot 200 kWh) en ₩25.000 stadsgas. In de winter ligt dat hoger"),
    "internet": cost(30000, "estimate",
                     "KT, SK and LG U+ all ask ₩22,000 for 100 Mbps and ₩33,000 for 500 Mbps on a three-year contract",
                     "KT, SK en LG U+ vragen alle drie ₩22.000 voor 100 Mbps en ₩33.000 voor 500 Mbps met een contract van drie jaar"),
    "mobile": cost(40000, "estimate",
                   "Customers of SK, KT and LG U+ bring in ₩29,000 to ₩36,000 a month on average (third quarter of 2026); we add a margin for tax. Budget carriers cost less",
                   "Klanten van SK, KT en LG U+ brengen gemiddeld ₩29.000 tot ₩36.000 per maand op (derde kwartaal van 2026); wij rekenen een marge voor btw. Budgetaanbieders zijn goedkoper"),
    # 238,000 won of groceries and 313,000 won of restaurants (a little of it lodging).
    "food": cost(550000, "yearly",
                 "What people living alone in Korea spend on groceries (about ₩240,000) and on eating out (about ₩310,000, a little lodging included) a month (Statistics Korea, 2025 figures)",
                 "Wat alleenwonenden in Korea per maand uitgeven aan boodschappen (ongeveer ₩240.000) en uit eten (ongeveer ₩310.000, met een klein deel overnachtingen) (Statistics Korea, cijfers 2025)"),
    "transport": cost(55000, "estimate",
                      "With the K-Pass card, public transport above ₩55,000 a month is paid back outside the capital region (2026, adults)",
                      "Met de K-Pass-kaart krijg je buiten de hoofdstedelijke regio openbaar vervoer boven ₩55.000 per maand terugbetaald (2026, volwassenen)"),
}
CAPITAL_TRANSPORT = cost(62000, "estimate",
                         "Seoul's Climate Card, or the K-Pass card's monthly limit in the capital region (2026, adults)",
                         "De Climate Card van Seoel, of de maandgrens van de K-Pass-kaart in de hoofdstedelijke regio (2026, volwassenen)")
SEOUL_UTIL = cost(84000, "estimate",
                  "Average maintenance fee (gwanribi) of one-room homes near Seoul's universities (Dabang, July 2026), often with water",
                  "Gemiddelde onderhoudskosten (gwanribi) van eenkamerwoningen bij de universiteiten van Seoel (Dabang, juli 2026), vaak met water")

SOURCES = [
    {"name": "Statistics Korea, 2026 One-person households in statistics (2026 통계로 보는 1인가구)",
     "url": "http://www.dailypop.kr/news/articleView.html?idxno=105930",
     "covers": "Food and eating out for people living alone (2025 figures; updated by hand once a year)"},
    {"name": "Dabang: rents and maintenance fees near Seoul universities (July 2026)",
     "url": "https://www.ajunews.com/view/20260811083341487",
     "covers": "Maintenance fee in Seoul"},
    {"name": "Household electricity and gas bills by use (2026 rates)",
     "url": "https://www.homehappyhelper.com/2026/09/oneroom-october-utility-bill.html",
     "covers": "Starting point for our energy estimate (not official)"},
    {"name": "Internet prices of KT, SK Broadband and LG U+",
     "url": "https://kkulbot.kr/internet",
     "covers": "Home internet"},
    {"name": "Average revenue per mobile customer, third quarter of 2026",
     "url": "https://www.thebigdata.co.kr/view.php?ud=202612150005399799d0a8833aad_23",
     "covers": "Starting point for our phone estimate"},
    {"name": "K-Pass monthly limits by region (2026)",
     "url": "https://uknowlaw.com/k-pass-modui-card/",
     "covers": "Public transport"},
]


def main() -> None:
    data = json.loads(OUT.read_text(encoding="utf-8"))
    data["costs"] = COSTS
    for region in data["regions"]:
        costs = {}
        if region["id"] in CAPITAL:
            costs["transport"] = CAPITAL_TRANSPORT
        if region["id"] == "seoul":
            costs["util"] = SEOUL_UTIL
        if costs:
            region["costs"] = costs
    data["sources"] = SOURCES + [s for s in data["sources"] if s["name"].startswith("MOLIT")]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("Wrote South Korea's living costs: " + ", ".join(f"{k} {c['value']}" for k, c in COSTS.items()))


if __name__ == "__main__":
    main()
