"""Build public/data/ph.json: rent and living costs in the Philippines.

The Philippines has no official register of rents, so this file mixes
official statistics with our own estimates, and labels each line.

Official, fetched here (PSA OpenSTAT, open PX-Web API, no key needed):
  * Family Income and Expenditure Survey 2023 (FIES):
    - Table 10: average yearly spending of one-person families, per region;
    - Table 7: spending per expenditure group, per region. A region's share
      of food eaten at home and of transport, applied to what one-person
      families there spend, gives transport for one person, and how food
      spending differs between regions.
  * National accounts 2025 (typed below): what the country spends on food and
    eating out in total. The survey misses most of that, so the level of the
    food line comes from the accounts and only the regional differences from
    the survey.
  * Consumer Price Index (2018=100), per region and per item: brings the
    2023 survey figures to today's prices, and keeps our own rent and
    electricity estimates in step with prices since we set them.
  * Meralco's published residential rate (the advisory linked from
    meralco.com.ph each month), for the regions Meralco supplies.

Property sites, typed in this file:
  * BalayHub's quarterly price index: median asking rent per square metre,
    per city, free to cite with a link. We turn it into the rent of a small
    condo unit (25 m2) in the big condo markets (PER_SQM). Because the size
    is our assumption, these stay labelled "estimate".
  * LiveDavao's cost index (CC BY 4.0): median asking rents of two-bedroom
    condos and houses in Davao City, from 281 ads on Lamudi and Dot Property
    (DAVAO), labelled "property sites".
  We never read Lamudi or another property site's listings ourselves.

Estimates, typed in this file (labelled "estimate" on the site):
  * Rent in the other cities: a typical studio or one-bedroom flat in
    November 2026, from public listing reports (BalayHub, RentScout,
    RentCircle, Listd) and the size of each city.
  All of these are updated each run with PSA's rent index for the region.
  * Electricity rate outside Meralco's area, water, internet and mobile.

Usage: python3 scripts/fetch_ph.py
"""

from __future__ import annotations

import json
import re
import sys
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "ph.json"
API = "https://openstat.psa.gov.ph/PXWeb/api/v1/en/DB/"
FIES_SIZE = "1E/IE/0101E3ATIE0.px"   # Table 10: by family size
FIES_GROUP = "1E/IE/0071E3ATME0.px"  # Table 7: by expenditure group
CPI = "2M/PI/CPI/2018NEW/0012M4ACP22.px"
MERALCO = "https://www.meralco.com.ph/"
UA = {"User-Agent": "Mozilla/5.0 (livora price update; +https://github.com/thequietbyte/livora)"}

# When the rent and electricity estimates below were set: the price index
# since then moves them along.
BASE_YEAR, BASE_MONTH = "2026", "Nov"
KWH = 150  # a month's electricity for one person in a small flat with a fan and some air-con

# Food and non-alcoholic drinks (PHP 7,659,928 million) plus restaurants and
# hotels (PHP 1,843,384 million) in 2025, per person (113.9 million) a month:
# PSA OpenSTAT, annual national accounts, table 2B/NA/AN/2HFCE/0142B5BHFA1.
# This is an average over everyone. People living alone spend more than that,
# but the survey is too incomplete to say how much, so we don't add it.
NATIONAL_FOOD, NATIONAL_YEAR = 6953, "2025"
# Millions of people (2024 census, PSA; Sulu under BARMM, as in the survey), to average the regions.
PEOPLE = {"ncr": 14.0, "car": 1.8, "ilocos": 5.3, "cagayan-valley": 3.8, "central-luzon": 13.0, "calabarzon": 16.9,
          "mimaropa": 3.2, "bicol": 6.1, "western-visayas": 4.9, "negros": 4.9, "central-visayas": 6.6,
          "eastern-visayas": 4.6, "zamboanga": 3.9, "northern-mindanao": 5.2, "davao": 5.4, "soccsksargen": 4.5,
          "caraga": 2.9, "barmm": 5.7}

# Region id, name, words that find it in the FIES and CPI tables, rate per kWh
# (None: Meralco), cities: (name, typical rent).
REGIONS = [
    ("ncr", "Metro Manila (NCR)", ["NATIONAL CAPITAL REGION"], None, [
        ("Makati", 22000), ("Taguig", 24000), ("Pasig", 17000), ("Mandaluyong", 17000),
        ("San Juan", 15000), ("Quezon City", 13000), ("Manila", 12000), ("Pasay", 15000),
        ("Parañaque", 13000), ("Muntinlupa", 14000), ("Las Piñas", 9000), ("Marikina", 10000),
        ("Caloocan", 8500), ("Valenzuela", 8000), ("Malabon", 7500), ("Navotas", 7000),
        ("Pateros", 8000)]),
    ("car", "Cordillera (CAR)", ["CORDILLERA"], 12.5, [
        ("Baguio", 10000), ("La Trinidad", 8000), ("Tabuk", 5000), ("Bangued", 5000)]),
    ("ilocos", "Ilocos Region (I)", ["REGION I "], 12.0, [
        ("Dagupan", 7000), ("San Fernando, La Union", 7000), ("Laoag", 6500), ("Vigan", 6500),
        ("Urdaneta", 6000), ("Alaminos", 6000)]),
    ("cagayan-valley", "Cagayan Valley (II)", ["REGION II "], 11.5, [
        ("Tuguegarao", 6500), ("Santiago", 6000), ("Cauayan", 5500), ("Ilagan", 5500),
        ("Bayombong", 5000)]),
    ("central-luzon", "Central Luzon (III)", ["REGION III "], None, [
        ("Angeles", 11000), ("Mabalacat (Clark)", 10000), ("San Fernando, Pampanga", 9500),
        ("Olongapo", 8000), ("Malolos", 8000), ("Meycauayan", 8000), ("San Jose del Monte", 7500),
        ("Balanga", 7000), ("Cabanatuan", 6500), ("Tarlac City", 6500)]),
    ("calabarzon", "Calabarzon (IV-A)", ["CALABARZON"], None, [
        ("Santa Rosa", 11000), ("Cainta", 10000), ("Tagaytay", 10000), ("Bacoor", 9500),
        ("Calamba", 9000), ("Biñan", 9000), ("San Pedro", 9000), ("Imus", 9000), ("Antipolo", 9000),
        ("Dasmariñas", 8500), ("General Trias", 8500), ("Lipa", 8500), ("Batangas City", 8000),
        ("Los Baños", 7500), ("Lucena", 7000)]),
    ("mimaropa", "Mimaropa (IV-B)", ["MIMAROPA"], 13.0, [
        ("Puerto Princesa", 9000), ("Calapan", 6500), ("San Jose, Occidental Mindoro", 5500)]),
    ("bicol", "Bicol Region (V)", ["REGION V "], 12.5, [
        ("Legazpi", 7500), ("Naga", 7500), ("Sorsogon City", 5500), ("Iriga", 5000),
        ("Masbate City", 5000)]),
    ("western-visayas", "Western Visayas (VI)", ["REGION VI "], 13.0, [
        ("Iloilo City", 10000), ("Kalibo", 7000), ("Roxas City", 6000),
        ("San Jose de Buenavista", 5000)]),
    ("negros", "Negros Island Region (NIR)", ["NEGROS ISLAND", "Negros Occidental"], 12.5, [
        ("Bacolod", 8500), ("Dumaguete", 8500), ("Silay", 6500), ("Kabankalan", 5000)]),
    ("central-visayas", "Central Visayas (VII)", ["REGION VII "], 14.0, [
        ("Cebu City", 15000), ("Mandaue", 13000), ("Lapu-Lapu", 13000), ("Panglao", 12000),
        ("Talisay, Cebu", 9000), ("Tagbilaran", 8000)]),
    ("eastern-visayas", "Eastern Visayas (VIII)", ["REGION VIII "], 12.0, [
        ("Tacloban", 7500), ("Ormoc", 6500), ("Catbalogan", 5500), ("Calbayog", 5500),
        ("Maasin", 5000)]),
    ("zamboanga", "Zamboanga Peninsula (IX)", ["REGION IX "], 11.0, [
        ("Zamboanga City", 8000), ("Dipolog", 6000), ("Pagadian", 6000), ("Dapitan", 5000)]),
    ("northern-mindanao", "Northern Mindanao (X)", ["REGION X "], 11.5, [
        ("Cagayan de Oro", 11000), ("Iligan", 7500), ("Valencia", 6000), ("Malaybalay", 6000),
        ("Ozamiz", 5500)]),
    ("davao", "Davao Region (XI)", ["REGION XI "], 11.5, [
        ("Davao City", 12000), ("Tagum", 7500), ("Samal", 7000), ("Panabo", 6500), ("Digos", 6500),
        ("Mati", 5500)]),
    ("soccsksargen", "Soccsksargen (XII)", ["SOCCSKSARGEN"], 11.0, [
        ("General Santos", 8500), ("Koronadal", 6500), ("Kidapawan", 6000), ("Tacurong", 5500)]),
    ("caraga", "Caraga (XIII)", ["CARAGA"], 11.5, [
        ("Butuan", 7500), ("General Luna (Siargao)", 12000), ("Surigao City", 6500),
        ("Bislig", 5000), ("Bayugan", 5000)]),
    ("barmm", "Bangsamoro (BARMM)", ["BANGSAMORO", "BARMM"], 10.0, [
        ("Cotabato City", 6500), ("Marawi", 5000), ("Jolo", 5000), ("Lamitan", 4500)]),
]

# Median asking rent per square metre a month, BalayHub price index, 2026 Q3
# (https://balayhub.com/reports/price-index). Only cities where most rentals
# are condos: elsewhere the index mixes in houses measured by their lot, or
# rests on a handful of ads. Recheck when a new quarter comes out.
PER_SQM = {"Makati": 943, "Taguig": 987, "Mandaluyong": 739, "Quezon City": 684, "Pasig": 598, "Parañaque": 435,
           "Las Piñas": 396, "Cebu City": 652, "Mandaue": 417, "Lapu-Lapu": 583, "Davao City": 676}
UNIT_SQM = 25  # a studio or small one-bedroom unit

# Median asking rents in Davao City with the middle half and number of ads,
# collected 22 April 2026: https://livedavao.com/davao-cost-index/
# House: two bedrooms.
DAVAO = {"condo-2br": (28000, 24000, 40000, 53), "house": (25000, 20000, 30000, 32)}

# CPI items, found by the start of their label.
CPI_ITEMS = {
    "food": "01.1 -",
    "transport": "07 -",
    "rent": "04.1.1 -",
    "electricity": "04.5.1 -",
    "all": "0 -",
}
FIES_FOOD, FIES_TRANSPORT, FIES_TOTAL = "..Food Consumed at Home", "Transport", "Total Family Expenditure"


def http(url: str, body: dict | None = None, timeout: int = 120):
    data = json.dumps(body).encode() if body is not None else None
    headers = dict(UA, **({"Content-Type": "application/json"} if body is not None else {}))
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=timeout) as r:
        raw = r.read()
    return raw.decode("utf-8-sig", errors="replace")


def meta(table: str) -> dict:
    return json.loads(http(API + table))


def query(table: str, select: dict[str, list[str]]) -> dict[tuple, float]:
    """Return {(label of each selected variable, in table order): value}."""
    m = meta(table)
    texts = {v["code"]: dict(zip(v["values"], v["valueTexts"])) for v in m["variables"]}
    body = {"query": [{"code": c, "selection": {"filter": "item", "values": v}} for c, v in select.items()],
            "response": {"format": "json"}}
    d = json.loads(http(API + table, body))
    keys = [c["code"] for c in d["columns"] if c.get("type") not in ("c",)]
    out = {}
    for row in d["data"]:
        try:
            value = float(row["values"][0])
        except (ValueError, TypeError):
            continue  # ".." or "-": no figure
        out[tuple(texts[k][code] for k, code in zip(keys, row["key"]))] = value
    return out


def variable(m: dict, name: str) -> dict:
    """The variable called `name`, else the first whose name contains it."""
    vs = m["variables"]
    for v in vs:
        if norm(v["text"]) == norm(name) or norm(v["code"]) == norm(name):
            return v
    for v in vs:
        if norm(name) in norm(v["text"]):
            return v
    raise KeyError(f"no variable like {name!r} in {[v['text'] for v in vs]}")


def find(values: list[str], texts: list[str], words: list[str]) -> str | None:
    """Code of the first geography whose label contains one of the words. A
    word ending in a space or "(" must end there, so "REGION I " doesn't
    find "REGION II"."""
    for w in words:
        pat = re.escape(w.strip()) + (r"(?=[\s(\-]|$)" if w[-1] in " (" else "")
        for code, text in zip(values, texts):
            if re.search(pat, text.strip(". "), re.IGNORECASE):
                return code
    return None


def norm(t: str) -> str:
    return re.sub(r"\s+", " ", t).strip(". ").lower()


def fies() -> dict[str, dict[str, float]]:
    """Per region id: yearly spending of a one-person family, and the shares
    of food at home and of transport in all families' spending (2023)."""
    ms, mg = meta(FIES_SIZE), meta(FIES_GROUP)
    geo_s, size, ind = variable(ms, "Region"), variable(ms, "Family Size"), variable(ms, "Indicator")
    geo_g, grp, dec = variable(mg, "Region"), variable(mg, "Expenditure Group"), variable(mg, "Indicator")
    def pick(v: dict, start: str) -> str:
        want = norm(start)
        for c, t in zip(v["values"], v["valueTexts"]):
            if norm(t).startswith(want):
                return c
        raise KeyError(f"{start!r} not in {v['valueTexts'][:50]}")
    one = pick(size, "One person")
    avg = pick(ind, "Average Expenditure")
    groups = {k: pick(grp, k) for k in (FIES_FOOD, FIES_TRANSPORT)}
    groups["total"] = pick(grp, FIES_TOTAL)
    allinc = pick(dec, "All Income")

    codes_s, codes_g = {}, {}
    for rid, _, words, _, _ in REGIONS:
        cs = find(geo_s["values"], geo_s["valueTexts"], words)
        cg = find(geo_g["values"], geo_g["valueTexts"], words)
        if cs is None or cg is None:
            print(f"  FIES: no region for {rid}", file=sys.stderr)
            continue
        codes_s[rid], codes_g[rid] = cs, cg
    a = query(FIES_SIZE, {geo_s["code"]: sorted(set(codes_s.values()), key=int), size["code"]: [one], ind["code"]: [avg]})
    b = query(FIES_GROUP, {geo_g["code"]: sorted(set(codes_g.values()), key=int), grp["code"]: list(groups.values()),
                           dec["code"]: [allinc]})
    text_s = dict(zip(geo_s["values"], geo_s["valueTexts"]))
    text_g = dict(zip(geo_g["values"], geo_g["valueTexts"]))
    gtext = dict(zip(grp["values"], grp["valueTexts"]))
    out = {}
    for rid in codes_s:
        spend = next((v for k, v in a.items() if k[0] == text_s[codes_s[rid]]), None)
        row = {gtext[c]: v for k, v in b.items() for c in groups.values() if k[0] == text_g[codes_g[rid]] and k[1] == gtext[c]}
        total = next((v for k, v in row.items() if k.startswith(FIES_TOTAL)), None)
        food = row.get(gtext[groups[FIES_FOOD]])
        trans = row.get(gtext[groups[FIES_TRANSPORT]])
        if not (spend and total and food and trans):
            print(f"  FIES: incomplete for {rid}: {spend} {total} {food} {trans}", file=sys.stderr)
            continue
        # Table 7 gives the groups as a percentage of the total (the total
        # itself is in millions of pesos).
        share = lambda x: x / 100 if x <= 100 else x / total  # noqa: E731
        out[rid] = {"spend": spend * 1000, "food": share(food), "transport": share(trans)}
        print(f"  FIES {rid}: one person PHP {spend * 1000:,.0f}/yr, food at home {out[rid]['food']:.1%}, transport {out[rid]['transport']:.1%}")
    return out


def cpi() -> tuple[dict[str, dict[str, dict[str, float]]], str]:
    """Per region id and item: index for 2023 (average), the base month and
    the latest month. Also returns the latest month's label."""
    m = meta(CPI)
    geo, com, yr, per = variable(m, "Geolocation"), variable(m, "Commodity"), variable(m, "Year"), variable(m, "Period")
    items = {}
    for key, start in CPI_ITEMS.items():
        code = next((c for c, t in zip(com["values"], com["valueTexts"]) if t.strip().startswith(start)), None)
        if code is None:
            print(f"  CPI: no item {start}", file=sys.stderr)
        else:
            items[key] = code
    codes = {rid: find(geo["values"], geo["valueTexts"], words) for rid, _, words, _, _ in REGIONS}
    years = [c for c, t in zip(yr["values"], yr["valueTexts"]) if t in ("2023", NATIONAL_YEAR, BASE_YEAR) or t >= BASE_YEAR]
    data = query(CPI, {geo["code"]: sorted({c for c in codes.values() if c}, key=int), com["code"]: list(items.values()),
                       yr["code"]: years, per["code"]: per["values"]})
    gtext = dict(zip(geo["values"], geo["valueTexts"]))
    ctext = {k: dict(zip(com["values"], com["valueTexts"]))[c] for k, c in items.items()}
    months = [t for t in per["valueTexts"] if t != "Ave"]
    print(f"  CPI: {len(data)} cells, e.g. {list(data.items())[:3]} ... {list(data.items())[-3:]}")
    latest = max(((y, months.index(p)) for (_, _, y, p) in data if p in months), default=None)
    label = f"{months[latest[1]]} {latest[0]}" if latest else "?"
    out = {}
    for rid, code in codes.items():
        if not code:
            print(f"  CPI: no region for {rid}", file=sys.stderr)
            continue
        out[rid] = {}
        for key, ct in ctext.items():
            def get(y, p):
                return data.get((gtext[code], ct, y, p))
            series = sorted(((y, months.index(p)), v) for (g, c, y, p), v in data.items()
                            if g == gtext[code] and c == ct and p in months)
            if not series:
                continue
            out[rid][key] = {"2023": get("2023", "Ave"), NATIONAL_YEAR: get(NATIONAL_YEAR, "Ave"), "base": get(BASE_YEAR, BASE_MONTH), "now": series[-1][1]}
    return out, label


def meralco_rate() -> tuple[float, str] | None:
    """Meralco's overall rate for a typical household, from its latest advisory."""
    home = http(MERALCO, timeout=60)
    links = re.findall(r'href="([^"]*residential-rates[^"]*)"', home)
    if not links:
        return None
    link = links[0] if links[0].startswith("http") else MERALCO.rstrip("/") + links[0]
    page = re.sub(r"<[^>]+>", " ", http(link, timeout=60))
    page = re.sub(r"\s+", " ", page)
    # The advisory gives both the change (P0.39 per kWh) and the new overall
    # rate (P15.59 per kWh): take the amounts a household rate can be.
    found = [float(x) for x in re.findall(r"(?:P|₱|PHP)\s?(\d{1,2}\.\d{2,4})\s*(?:per kWh|/kWh)", page)]
    found = [x for x in found if 5 <= x <= 40]
    new = re.findall(r"\bto (?:P|₱|PHP)\s?(\d{1,2}\.\d{2,4})", page)
    print(f"  Meralco {link}: amounts {found}, 'to' amounts {new}")
    found = [float(x) for x in new if 5 <= float(x) <= 40] or found
    if not found:
        return None
    month = re.search(r"rates?-(?:this-)?([a-z]+)-(\d{4})", link)
    return max(found), (f"{month.group(1).capitalize()} {month.group(2)}" if month else "")


MONTHS_NL = {"January": "januari", "February": "februari", "March": "maart", "April": "april", "May": "mei",
             "June": "juni", "July": "juli", "August": "augustus", "September": "september",
             "October": "oktober", "November": "november", "December": "december"}
MONTHS_EN = {m[:3]: m for m in MONTHS_NL}


def month_en(label: str | None) -> str:
    """'Nov 2026' or 'november 2026' -> 'November 2026'."""
    if not label:
        return ""
    m, _, y = label.partition(" ")
    return f"{MONTHS_EN.get(m[:3].capitalize(), m)} {y}".strip()


def month_nl(label: str | None) -> str:
    m, _, y = month_en(label).partition(" ")
    return f"{MONTHS_NL.get(m, m)} {y}".strip()


def num_nl(text: str) -> str:
    """English number formatting to Dutch: 1,234.5 -> 1.234,5."""
    return text.replace(",", "\0").replace(".", ",").replace("\0", ".")


def slug(s: str) -> str:
    s = s.lower().replace("ñ", "n")
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def r100(x: float) -> int:
    return int(round(x / 100.0) * 100)


def r500(x: float) -> int:
    return int(round(x / 500.0) * 500)


# Home types. Our city rents are for a studio or one-bedroom condo unit; the
# other kinds are scaled from it, all estimates. Ratios from the same listing
# reports (Q1 2026): bedspace PHP 2,500 to 6,000 and a private room 5,000 to
# 12,000 in Metro Manila, where a studio/1BR condo is 12,000 to 35,000 in
# Makati; a 2-bedroom condo about 1.7 times a studio/1BR. Walk-up apartments
# (no condo amenities) and houses for rent outside the business districts are
# our own estimates from listings.
HOME_TYPES = [
    ("condo", "Condo unit, studio or 1 bedroom", "Condo-unit, studio of 1 slaapkamer", 1.0,
     "A unit in a condominium building, often with pool, gym and security",
     "Een unit in een condominiumgebouw, vaak met zwembad, fitness en bewaking"),
    ("bedspace", "Bedspace", "Bedspace (bed in gedeelde kamer)", 0.2,
     "A bed in a shared room, often with utilities included",
     "Een bed in een gedeelde kamer, vaak met nutsvoorzieningen inbegrepen"),
    ("room", "Private room", "Eigen kamer", 0.38,
     "Your own room in a shared apartment or boarding house",
     "Een eigen kamer in een gedeeld appartement of pension"),
    ("apartment", "Apartment, 1 bedroom (no condo)", "Appartement, 1 slaapkamer (geen condo)", 0.7,
     "A unit in a walk-up apartment building, without condo amenities",
     "Een unit in een gewoon appartementsgebouw, zonder condo-voorzieningen"),
    ("condo-2br", "Condo unit, 2 bedrooms", "Condo-unit, 2 slaapkamers", 1.7, None, None),
    ("house", "House or townhouse", "Huis of rijwoning", 1.5,
     "A whole house, usually 2 or 3 bedrooms, mostly outside the business districts",
     "Een volledig huis, meestal 2 of 3 slaapkamers, vooral buiten de zakenwijken"),
]


def home_types() -> list[dict]:
    out = []
    for tid, en, nl, ratio, hint_en, hint_nl in HOME_TYPES:
        h = {"id": tid, "name": {"en": en, "nl": nl}, "ratio": ratio}
        if hint_en:
            h["hint"] = {"en": hint_en, "nl": hint_nl}
        if tid in DAVAO:
            h["note"] = {"en": "Median asking rent in ads on Lamudi and Dot Property, April 2026 (LiveDavao)",
                         "nl": "Mediane vraagprijs in zoekertjes op Lamudi en Dot Property, april 2026 (LiveDavao)"}
        if ratio != 1.0:
            pct = round(ratio * 100)
            h["ratioNote"] = {
                "en": f"From public listing reports, this kind of home typically costs about {pct}% of a studio or one-bedroom condo unit in the same city",
                "nl": f"Volgens openbare advertentierapporten kost deze soort woning doorgaans zo'n {pct}% van een condo-studio of -appartement met één slaapkamer in dezelfde stad",
            }
        out.append(h)
    return out


def main() -> None:
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    try:
        f = fies()
    except Exception as e:  # keep last run's figures
        print(f"FIES failed: {e}", file=sys.stderr)
        f = {}
    try:
        c, cpi_month = cpi()
    except Exception as e:
        print(f"CPI failed: {e}", file=sys.stderr)
        c, cpi_month = {}, None
    try:
        mer = meralco_rate()
    except Exception as e:
        print(f"Meralco failed: {e}", file=sys.stderr)
        mer = None
    if mer is None and old.get("meralco"):
        mer = (old["meralco"]["rate"], old["meralco"]["month"])
    print(f"Meralco: {mer}; CPI latest: {cpi_month}")

    old_regions = {r["id"]: r for r in old.get("regions", [])}

    def ratio(rid, item, frm):
        v = c.get(rid, {}).get(item) or c.get("ncr", {}).get(item)  # fall back to Manila's index
        if not v or not v.get(frm) or not v.get("now"):
            return None
        return v["now"] / v[frm]

    # What a one-person family spends on food at home per region, and on average.
    survey_food = {rid: x["spend"] * x["food"] for rid, x in f.items()}
    if survey_food:
        average_food = sum(v * PEOPLE[r] for r, v in survey_food.items()) / sum(PEOPLE[r] for r in survey_food)

    regions = []
    for rid, name, _, kwh_rate, cities in REGIONS:
        rent_up = ratio(rid, "rent", "base") or ratio(rid, "all", "base")
        if rent_up is None:  # no index this run: keep the last rents
            prev = {x["id"]: x["rent"] for x in old_regions.get(rid, {}).get("cities", [])}
        costs = {}
        # Food: the national average, moved by how the region compares. Transport:
        # one-person spending x regional share. Both at today's prices.
        fr = f.get(rid)
        if fr:
            food_up = ratio(rid, "food", NATIONAL_YEAR) or 1.0
            tr_up = ratio(rid, "transport", "2023") or 1.0
            food = r100(NATIONAL_FOOD * survey_food[rid] / average_food * food_up)
            trans = r100(fr["spend"] * fr["transport"] / 12 * tr_up)
            when = f" at {month_en(cpi_month)} prices" if cpi_month else ""
            when_nl = f" aan prijzen van {month_nl(cpi_month)}" if cpi_month else ""
            costs["food"] = {"value": food, "type": "estimate", "note": {
                "en": f"Food and eating out per person: the country's total spending (PSA national accounts {NATIONAL_YEAR}), adjusted to how much people in {name} spend on food compared with other regions{when}. If you always cook at home, it can be well below this",
                "nl": f"Eten en uit eten per persoon: wat het hele land uitgeeft (nationale rekeningen {NATIONAL_YEAR} van PSA), aangepast aan hoeveel mensen in {name} aan eten uitgeven tegenover andere regio's{when_nl}. Kook je altijd thuis, dan kan het flink lager liggen"}}
            costs["transport"] = {"value": trans, "type": "yearly", "note": {
                "en": f"People living alone in {name} spend PHP {fr['spend']:,.0f} a year; families there spend {fr['transport']:.1%} of their budget on transport (PSA Family Income and Expenditure Survey 2023){when}",
                "nl": f"Alleenwonenden in {name} geven PHP {num_nl(f"{fr['spend']:,.0f}")} per jaar uit; gezinnen daar besteden {num_nl(f"{fr['transport']:.1%}")} van hun budget aan vervoer (PSA-gezinsbudgetonderzoek 2023){when_nl}"}}
        elif rid in old_regions:
            costs.update({k: v for k, v in old_regions[rid].get("costs", {}).items() if k in ("food", "transport")})
        # Electricity: Meralco's published rate, or our rate kept in step with the index.
        if kwh_rate is None and mer:
            costs["energy"] = {"value": r100(mer[0] * KWH), "type": "estimate", "note": {
                "en": f"Meralco's rate for a typical household ({month_en(mer[1])}: PHP {mer[0]:.2f}/kWh, all in) for {KWH} kWh a month, typical for one person in a small flat",
                "nl": f"Tarief van Meralco voor een gewoon gezin ({month_nl(mer[1])}: PHP {num_nl(f"{mer[0]:.2f}")}/kWh, alles inbegrepen) voor {KWH} kWh per maand, gangbaar voor één persoon in een klein appartement"}}
        else:
            rate = (kwh_rate or 13.0) * (ratio(rid, "electricity", "base") or 1.0)
            costs["energy"] = {"value": r100(rate * KWH), "type": "estimate", "note": {
                "en": f"About PHP {rate:.2f}/kWh from the local power distributor, for {KWH} kWh a month",
                "nl": f"Ongeveer PHP {num_nl(f"{rate:.2f}")}/kWh bij de lokale stroomleverancier, voor {KWH} kWh per maand"}}
        out_cities = []
        for cname, base in cities:
            cid = slug(cname)
            if cname in PER_SQM:
                base = PER_SQM[cname] * UNIT_SQM
            rent = r500(base * rent_up) if rent_up else prev.get(cid, base)
            city = {"id": cid, "name": cname, "rent": rent, "range": [r500(rent * 0.65), r500(rent * 1.6)]}
            if cname == "Davao City":
                city["types"] = {tid: {"rent": mid, "range": [low, high], "ads": n, "source": "listings"}
                                 for tid, (mid, low, high, n) in DAVAO.items()}
            out_cities.append(city)
        regions.append({"id": rid, "name": name, "deposit": 2, "costs": costs, "cities": out_cities})

    data = {
        "code": "PH",
        "name": {"en": "Philippines", "nl": "Filipijnen"},
        "currency": "PHP",
        "locale": "en-PH",
        "regionLabel": {"en": "Region", "nl": "Regio"},
        "deposit": {"kind": "months"},
        "furnishing": 40000,
        "defaults": {"salary": 25000, "savings": 60000},
        "costs": {
            "util": {"value": 500, "type": "estimate", "note": {
                "en": "Water for one person (Maynilad and Manila Water minimum bills are about PHP 250 to 450) plus small building fees",
                "nl": "Water voor één persoon (minimumfactuur Maynilad en Manila Water ongeveer PHP 250 tot 450) plus kleine gebouwkosten"}},
            "energy": {"value": 2300, "type": "estimate"},
            "internet": {"value": 1500, "type": "estimate", "note": {
                "en": "Entry-level home fiber from PLDT, Globe or Converge (list prices PHP 1,299 to 1,699 a month)",
                "nl": "Instap-glasvezel van PLDT, Globe of Converge (lijstprijzen PHP 1.299 tot 1.699 per maand)"}},
            "mobile": {"value": 500, "type": "estimate", "note": {
                "en": "A prepaid data promo or a basic postpaid plan",
                "nl": "Een prepaid-databundel of een eenvoudig abonnement"}},
            "food": {"value": 7000, "type": "estimate"},
            "transport": {"value": 2000, "type": "estimate"},
        },
        "rentType": "estimate",
        "homeTypes": home_types(),
        "rentNote": {
            "en": f"Typical monthly rent of a studio or one-bedroom flat. The Philippines publishes no official rents: these are our estimates from asking rents on property sites (2026), moved along with PSA's rent index{f' to {month_en(cpi_month)}' if cpi_month else ''}",
            "nl": f"Gangbare maandhuur van een studio of appartement met één slaapkamer. De Filipijnen publiceren geen officiële huurprijzen: dit zijn onze schattingen op basis van vraagprijzen op immosites (2026), bijgewerkt met de huurindex van PSA{f' tot {month_nl(cpi_month)}' if cpi_month else ''}"},
        "regions": regions,
        "sample": False,
        "updated": date.today().isoformat(),
        "sources": [
            {"name": "Philippine Statistics Authority, Family Income and Expenditure Survey 2023 (OpenSTAT)",
             "url": "https://openstat.psa.gov.ph/Database/Income-and-Consumption",
             "covers": "Spending of one-person families and the shares of food and transport, per region"},
            {"name": "Philippine Statistics Authority, Annual National Accounts",
             "url": "https://openstat.psa.gov.ph/Database/Economic-Accounts/National-Accounts-of-the-Philippines/Annual-National-Accounts",
             "covers": "Total spending on food and eating out in 2025"},
            {"name": "Philippine Statistics Authority, Consumer Price Index 2018=100 (OpenSTAT)",
             "url": "https://openstat.psa.gov.ph/Database/Prices/Price-Indices",
             "covers": f"Food, transport, rent and electricity prices per region{f', up to {month_en(cpi_month)}' if cpi_month else ''}"},
            {"name": "Meralco rates and charges",
             "url": "https://www.meralco.com.ph/residential/rates-and-charges",
             "covers": f"Electricity rate in Metro Manila, Central Luzon and Calabarzon{f' ({mer[1]})' if mer else ''}"},
            {"name": "BalayHub: Philippine Residential Price Index, 2026 Q3",
             "url": "https://balayhub.com/reports/price-index",
             "covers": f"Median asking rent per m² in {len(PER_SQM)} big cities, for a condo unit of {UNIT_SQM} m²"},
            {"name": "LiveDavao: Davao Living Cost Index, April 2026 (CC BY 4.0)",
             "url": "https://livedavao.com/davao-cost-index/",
             "covers": "Asking rents of two-bedroom condos and houses in Davao City, from ads on Lamudi and Dot Property"},
            {"name": "Listing reports by BalayHub, RentScout, RentCircle and Listd (2026)",
             "url": "https://balayhub.com/blog/cost-of-living-philippines-monthly-budget-2026",
             "covers": "Starting point for our rent estimates in the other cities (not official)"},
        ],
    }
    if mer:
        data["meralco"] = {"rate": mer[0], "month": mer[1]}
    # Keep what visitors shared from the previous run; apply_shared.py refreshes it.
    for r in data["regions"]:
        prev = {x["id"]: x for x in old_regions.get(r["id"], {}).get("cities", [])}
        for city in r["cities"]:
            if prev.get(city["id"], {}).get("shared"):
                city["shared"] = prev[city["id"]]["shared"]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    n = sum(len(r["cities"]) for r in regions)
    print(f"Wrote {OUT.name}: {len(regions)} regions, {n} cities; FIES for {len(f)} regions, CPI for {len(c)}.")


if __name__ == "__main__":
    main()
