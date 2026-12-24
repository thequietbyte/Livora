"""Build public/data/ro.json: rent and living costs in Romania.

Romania publishes no official rent levels (rental contracts are registered
with the tax office, ANAF, but the rents are not published), so this file
mixes official statistics with our own estimates, and labels each line.

Official, fetched here:
  * INS (National Institute of Statistics) TEMPO-Online, open API, no key:
    - FOM106G: average net monthly wage, latest month (the default salary);
    - BUF107J + BUF109J: household budget survey (ABF), how much more people
      living alone spend on food and drinks than the average person. The
      amounts themselves are far too low (families forget part of what they
      buy), so only this ratio is used;
    - IAPC102: harmonised consumer prices (2025=100), to bring the food
      figure to the latest month's prices.
  * Eurostat national accounts (nama_10_cp18): everything the country spends
    on food, drinks and eating out, the level of the food line.
  * Eurostat household budget survey (hbs_exp_t135, hbs_str_t225): how much
    more households under 60 spend on food than older ones. More than half of
    the people living alone in Romania are 65 or over, which pulls the
    average above down; this brings it to someone of working age.
  * Eurostat (open API): electricity and gas prices households pay per kWh,
    all taxes and network costs included, latest half-year, in lei.
  * European Central Bank: the euro rate, since Romanian landlords ask rents
    in euros and the site shows lei.

Property sites (labelled "property sites" on the site), asking rents in euros:
  * apartamente.org, monthly market report: the median asking rent of flats in
    about 30 cities, counted from the ads on Romanian property sites with
    double ads merged. Its CSV may be reused under CC BY 4.0, with credit and
    a link. It covers flats of every size; in the cities where Storia also
    publishes two-room rents the two are within about 10%, so it stands in
    for a two-room flat.
  * Storia's own published rent analyses (typed below): Bucharest per sector,
    and studios and three-room flats in ten cities.
  We never read Storia, OLX or Imobiliare.ro listings ourselves: Storia's
  terms forbid taking data from the platform.

Estimates, typed in this file (labelled "estimate" on the site):
  * Rent in the places those two don't cover: a typical two-room flat (living
    room and one bedroom) in December 2026, in euros, from listing reports
    (2026) and the size of each town. They are NOT moved with INS's rent
    index: since 2026 that index gives social housing a weight of about 26%,
    and it jumped by a third in one month (April 2026) while asking rents on
    the listing sites barely moved.
  * Building fees and water (întreținere), internet, mobile, transport, and
    the yearly use of power and gas behind the energy line.

Usage: python3 scripts/fetch_ro.py
"""

from __future__ import annotations

import csv
import io
import itertools
import json
import re
import sys
import unicodedata
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "ro.json"
TEMPO = "http://statistici.insse.ro:8077/tempo-ins/"
EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/"
ECB = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml"
UA = {"User-Agent": "Mozilla/5.0 (livora price update; +https://github.com/thequietbyte/livora)"}

ELEC_KWH = 1300   # a year, one person in a small flat
GAS_KWH = 6000    # a year, gas boiler (centrală) for heating and hot water in a small flat
EUR_RON = 5.35    # fallback when the ECB can't be reached (BNR, December 2026)

# Our own estimate of the rent of a two-room flat (1 bedroom), euros a month,
# December 2026. Used only where the property-site figures below have none.
# County id, county name, [(place, rent in EUR)]. Bucharest first.
REGIONS = [
    ("bucuresti", "București", [
        ("Sector 1", 690), ("Sector 2", 660), ("Sector 3", 570), ("Sector 4", 510),
        ("Sector 5", 560), ("Sector 6", 520)]),
    ("ilfov", "Ilfov", [
        ("Voluntari (Pipera)", 600), ("Otopeni", 520), ("Popești-Leordeni", 430), ("Chiajna (Militari Residence)", 420),
        ("Bragadiru", 400), ("Pantelimon", 390), ("Buftea", 380)]),
    ("alba", "Alba", [("Alba Iulia", 360), ("Sebeș", 300), ("Aiud", 240), ("Blaj", 240)]),
    ("arad", "Arad", [("Arad", 370), ("Lipova", 220)]),
    ("arges", "Argeș", [("Pitești", 380), ("Mioveni", 290), ("Câmpulung", 250), ("Curtea de Argeș", 250)]),
    ("bacau", "Bacău", [("Bacău", 350), ("Onești", 230), ("Moinești", 210)]),
    ("bihor", "Bihor", [("Oradea", 400), ("Salonta", 230), ("Băile Felix", 330)]),
    ("bistrita-nasaud", "Bistrița-Năsăud", [("Bistrița", 330), ("Beclean", 220)]),
    ("botosani", "Botoșani", [("Botoșani", 280), ("Dorohoi", 200)]),
    ("braila", "Brăila", [("Brăila", 320)]),
    ("brasov", "Brașov", [("Brașov", 520), ("Săcele", 350), ("Râșnov", 340), ("Codlea", 300), ("Făgăraș", 300)]),
    ("buzau", "Buzău", [("Buzău", 320), ("Râmnicu Sărat", 230)]),
    ("calarasi", "Călărași", [("Călărași", 280), ("Oltenița", 220)]),
    ("caras-severin", "Caraș-Severin", [("Reșița", 250), ("Caransebeș", 230)]),
    ("cluj", "Cluj", [("Cluj-Napoca", 600), ("Florești", 480), ("Turda", 330), ("Dej", 300), ("Câmpia Turzii", 280)]),
    ("constanta", "Constanța", [("Constanța", 500), ("Năvodari (Mamaia Nord)", 430), ("Ovidiu", 360), ("Mangalia", 380), ("Medgidia", 270)]),
    ("covasna", "Covasna", [("Sfântu Gheorghe", 280), ("Târgu Secuiesc", 220)]),
    ("dambovita", "Dâmbovița", [("Târgoviște", 330), ("Moreni", 220)]),
    ("dolj", "Dolj", [("Craiova", 430), ("Calafat", 220), ("Băilești", 200)]),
    ("galati", "Galați", [("Galați", 400), ("Tecuci", 230)]),
    ("giurgiu", "Giurgiu", [("Giurgiu", 280)]),
    ("gorj", "Gorj", [("Târgu Jiu", 300), ("Motru", 200)]),
    ("harghita", "Harghita", [("Miercurea Ciuc", 290), ("Odorheiu Secuiesc", 300), ("Gheorgheni", 230)]),
    ("hunedoara", "Hunedoara", [("Deva", 300), ("Hunedoara", 250), ("Petroșani", 230), ("Orăștie", 230)]),
    ("ialomita", "Ialomița", [("Slobozia", 270), ("Urziceni", 230), ("Fetești", 220)]),
    ("iasi", "Iași", [("Iași", 460), ("Pașcani", 250)]),
    ("maramures", "Maramureș", [("Baia Mare", 330), ("Sighetu Marmației", 250)]),
    ("mehedinti", "Mehedinți", [("Drobeta-Turnu Severin", 280), ("Orșova", 230)]),
    ("mures", "Mureș", [("Târgu Mureș", 380), ("Sighișoara", 280), ("Reghin", 250)]),
    ("neamt", "Neamț", [("Piatra Neamț", 320), ("Roman", 250)]),
    ("olt", "Olt", [("Slatina", 280), ("Caracal", 220)]),
    ("prahova", "Prahova", [("Ploiești", 420), ("Câmpina", 300), ("Sinaia", 420), ("Bușteni", 380)]),
    ("salaj", "Sălaj", [("Zalău", 280)]),
    ("satu-mare", "Satu Mare", [("Satu Mare", 320), ("Carei", 230)]),
    ("sibiu", "Sibiu", [("Sibiu", 420), ("Cisnădie", 330), ("Mediaș", 280)]),
    ("suceava", "Suceava", [("Suceava", 360), ("Rădăuți", 240), ("Fălticeni", 230), ("Câmpulung Moldovenesc", 240)]),
    ("teleorman", "Teleorman", [("Alexandria", 250), ("Roșiori de Vede", 200), ("Turnu Măgurele", 200)]),
    ("timis", "Timiș", [("Timișoara", 450), ("Dumbrăvița", 450), ("Giroc", 420), ("Lugoj", 280)]),
    ("tulcea", "Tulcea", [("Tulcea", 300)]),
    ("valcea", "Vâlcea", [("Râmnicu Vâlcea", 320), ("Drăgășani", 220)]),
    ("vaslui", "Vaslui", [("Vaslui", 250), ("Bârlad", 230), ("Huși", 200)]),
    ("vrancea", "Vrancea", [("Focșani", 300), ("Adjud", 200)]),
]

# Median asking rents per city, one CSV a month.
REPORT = "https://apartamente.org/raport-piata"
SKIP = {"Voluntari"}  # Pipera: mostly large, expensive flats, so its median is no guide to a two-room flat
FEWEST_ADS = 100  # cities with fewer flats advertised keep our own estimate
REPORT_NAME = {"Chiajna": "Chiajna (Militari Residence)",
               "Năvodari": "Năvodari (Mamaia Nord)"}  # their name -> ours

# Average asking rents published by Storia, euros a month: studio, two rooms,
# three rooms. June 2026; the figures that report leaves out are from the
# February 2026 one. Recheck when Storia publishes a new analysis:
# https://www.storia.ro/blog/newsroom
STORIA = {
    "Sector 1": (449, 670, 1150), "Sector 2": (375, 670, 999), "Sector 3": (400, 570, 700),
    "Sector 4": (380, 500, 680), "Sector 5": (400, 600, 650), "Sector 6": (398, 549, 600),
    "Cluj-Napoca": (400, 560, 700), "Brașov": (350, 500, 650), "Constanța": (324, 500, 650),
    "Iași": (350, 450, 550), "Timișoara": (300, 436, 500), "Craiova": (300, 420, 500),
    "Sibiu": (300, 400, 500), "Oradea": (295, 400, 490), "Arad": (230, 350, 450),
}

# Share of the people living alone who are 65 or over (INS living conditions
# survey, 2023), used to take their lower food spending out of the average.
ALONE_65 = 0.563
UNDER_60 = ("Y_LT30", "Y30-44", "Y45-59")

# A monthly public transport pass for all city lines, lei: published full
# fares in late 2026. Craiova and Galați are our own estimates.
TRANSPORT = {"bucuresti": 160, "ilfov": 160}
TRANSPORT_CITY = {"Cluj-Napoca": 213, "Florești": 213, "Timișoara": 160, "Dumbrăvița": 160, "Giroc": 160,
                  "Iași": 130, "Brașov": 110, "Constanța": 150, "Oradea": 110, "Sibiu": 90, "Craiova": 110,
                  "Galați": 110, "Ploiești": 131, "Arad": 20}
TRANSPORT_TOWN = 90  # other towns: a city pass, or a few bus tickets and taxi rides

MONTHS_RO = ["ianuarie", "februarie", "martie", "aprilie", "mai", "iunie", "iulie", "august",
             "septembrie", "octombrie", "noiembrie", "decembrie"]
MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
             "October", "November", "December"]
MONTHS_NL = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september",
             "oktober", "november", "december"]


def http(url: str, body: dict | None = None, timeout: int = 180) -> str:
    data = json.dumps(body).encode() if body is not None else None
    headers = dict(UA, **({"Content-Type": "application/json"} if body is not None else {}))
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=timeout) as r:
        return r.read().decode("utf-8-sig", errors="replace")


def tempo(code: str, pick: dict[int, callable]) -> list[list[str]]:
    """Rows of a TEMPO table, as [label of each dimension..., value]. `pick`
    keeps, per dimension number (from 1), the options whose label passes."""
    m = json.loads(http(TEMPO + "matrix/" + code + "?lang=ro"))
    parts = []
    for dim in m["dimensionsMap"]:
        f = pick.get(dim["dimCode"])
        sel = [o for o in dim["options"] if f(o["label"].strip())] if f else dim["options"]
        if not sel:
            raise ValueError(f"{code}: nothing picked in {dim['label']}")
        parts.append(",".join(str(o["nomItemId"]) for o in sel))
    d = m["details"]
    body = {"language": "ro", "encQuery": ":".join(parts), "matCode": code,
            "matMaxDim": d["matMaxDim"], "matUMSpec": d["matUMSpec"], "matRegJ": d.get("matRegJ", 0)}
    text = http(TEMPO + "pivot", body)
    rows = []
    for line in text.splitlines()[1:]:
        cells = [c.strip() for c in line.split(", ")]
        if len(cells) < 2:
            continue
        try:
            float(cells[-1])
        except ValueError:
            continue  # ":" or "-": no figure
        rows.append(cells)
    return rows


def month_of(label: str) -> tuple[int, int] | None:
    """'Luna octombrie 2026' -> (2026, 10)."""
    m = re.search(r"([a-z]+) (\d{4})", label.lower())
    if not m or m.group(1) not in MONTHS_RO:
        return None
    return int(m.group(2)), MONTHS_RO.index(m.group(1)) + 1


def salary() -> tuple[int, tuple[int, int]]:
    rows = tempo("FOM106G", {1: lambda l: l.startswith("TOTAL ECONOMIE")})
    series = sorted((month_of(r[1]), float(r[-1])) for r in rows if month_of(r[1]))
    print(f"  Net wage: {series[-3:]}")
    return int(series[-1][1]), series[-1][0]


def one_person_food() -> tuple[float, float, int]:
    """Monthly food and drinks of people living alone in the latest survey
    year, and how many times the average per person that is."""
    a = tempo("BUF107J", {1: lambda l: l in ("1 persoana", "Total")})
    year = max(int(re.search(r"\d{4}", r[1]).group()) for r in a)
    spend = {r[0]: float(r[-1]) for r in a if str(year) in r[1]}
    b = tempo("BUF109J", {1: lambda l: "alimente si bauturi consumate" in l, 2: lambda l: l in ("1 persoana", "Total"),
                          3: lambda l: str(year) in l})
    share = {r[1]: float(r[-1]) / 100 for r in b}
    alone, average = (spend[k] * share[k] for k in ("1 persoana", "Total"))
    print(f"  Food and drinks {year}, survey: {alone:.0f} lei living alone, {average:.0f} lei per person on average")
    return alone, alone / average, year


def national_food() -> tuple[float, int]:
    """What the whole country spends on food, drinks and eating out, per
    person a month (national accounts, latest year)."""
    total: dict[str, list[float]] = {}
    for item in ("CP01", "CP021", "CP111"):  # food, alcoholic drinks, restaurants and cafés
        rows = eurostat_cells(f"nama_10_cp18?geo=RO&coicop18={item}&unit=CP_MNAC&lastTimePeriod=3&lang=en")
        for k, v in rows.items():
            total.setdefault(k[-1], []).append(v)
    people = {k[-1]: v for k, v in eurostat_cells("demo_pjan?geo=RO&age=TOTAL&sex=T&lastTimePeriod=4&lang=en").items()}
    year = max(y for y, v in total.items() if len(v) == 3 and y in people)
    value = sum(total[year]) * 1e6 / people[year] / 12
    print(f"  Food, drinks and eating out {year}, national accounts: {value:.0f} lei per person a month")
    return value, int(year)


def food_prices(year: int) -> tuple[float, tuple[int, int]] | None:
    """Food prices in the latest month compared with the survey year's average."""
    rows = tempo("IAPC102", {1: lambda l: l.startswith("01.1. ") or l.startswith("01.1.  ")})
    series = {month_of(r[1]): float(r[-1]) for r in rows if month_of(r[1])}
    base = [v for (y, _), v in series.items() if y == year]
    if len(base) < 12:
        return None
    latest = max(series)
    print(f"  Food prices {latest}: {series[latest]} vs {year} average {sum(base) / 12:.2f}")
    return series[latest] / (sum(base) / 12), latest


def eurostat_cells(query: str) -> dict[tuple, float]:
    """{(code of each dimension...): value} of a Eurostat table."""
    d = json.loads(http(EUROSTAT + query))
    cats = []
    for dim in d["id"]:
        index = d["dimension"][dim]["category"]["index"]
        cats.append(sorted(index, key=index.get))
    return {codes: float(d["value"][str(i)]) for i, codes in enumerate(itertools.product(*cats)) if str(i) in d["value"]}


def working_age_food() -> tuple[float, str]:
    """How much more someone of working age living alone spends on food than
    the average person living alone, from food spending per adult by age."""
    spend = eurostat_cells("hbs_exp_t135?geo=RO&unit=PPS_AE&lastTimePeriod=1&lang=en")
    year = max(k[-1] for k in spend)
    per_adult = {k[1]: v for k, v in spend.items() if k[-1] == year}
    share: dict[str, float] = {}
    for item in ("CP01", "CP11"):  # food at home, and eating out
        for k, v in eurostat_cells(f"hbs_str_t225?geo=RO&coicop={item}&time={year}&lang=en").items():
            share[k[1]] = share.get(k[1], 0) + v / 1000
    food = {age: per_adult[age] * share[age] for age in (*UNDER_60, "Y_GE60")}
    older = food["Y_GE60"] / (sum(food[a] for a in UNDER_60) / len(UNDER_60))
    factor = 1 / (ALONE_65 * older + 1 - ALONE_65)
    if not 1 <= factor <= 1.3:
        raise ValueError(f"unexpected age gap in food spending: {factor:.3f}")
    print(f"  Food spending {year}: over 60 at {older:.1%} of under 60, so working age is {factor:.3f} times the average")
    return factor, year


def eurostat_price(dataset: str, band: str) -> tuple[float, str]:
    q = f"{dataset}?geo=RO&nrg_cons={band}&tax=I_TAX&currency=NAC&unit=KWH&lastTimePeriod=1&lang=en"
    d = json.loads(http(EUROSTAT + q))
    values = d.get("value", {})
    if not values:
        raise ValueError(f"no price in {dataset} for {band}")
    times = d["dimension"]["time"]["category"]["index"]
    return float(next(iter(values.values()))), max(times, key=lambda k: times[k])


def parse_report(text: str) -> dict[str, list[int]]:
    """{city: [median asking rent in euros, flats advertised]} from the report's CSV."""
    rows = csv.DictReader(line for line in io.StringIO(text) if not line.startswith("#"))
    out = {}
    for r in rows:
        if r["tabel"] != "orase" or r["tranzactie"] != "inchiriere" or not r["pret_median_eur"]:
            continue
        rent, ads = round(float(r["pret_median_eur"])), int(r["apartamente"])
        if r["oras"] not in SKIP and ads >= FEWEST_ADS and 100 <= rent <= 2000:
            out[REPORT_NAME.get(r["oras"], r["oras"])] = [rent, ads]
    if len(out) < 15:
        raise ValueError(f"only {len(out)} cities with a rent; the file format may have changed")
    return out


def city_rents() -> tuple[dict[str, list[int]], tuple[int, int]]:
    """Median asking rents of the newest finished monthly report."""
    today = date.today()
    year, month = (today.year, today.month - 1) if today.month > 1 else (today.year - 1, 12)
    rents = parse_report(http(f"{REPORT}/{year}-{month:02d}.csv"))
    print(f"  Asking rents {year}-{month:02d}: {len(rents)} cities")
    return rents, (year, month)


def euro_rate() -> tuple[float, str]:
    xml = http(ECB, timeout=60)
    rate = re.search(r"currency=['\"]RON['\"]\s+rate=['\"]([\d.]+)", xml)
    day = re.search(r"time=['\"](\d{4}-\d{2}-\d{2})", xml)
    if not rate:
        raise ValueError("no RON rate")
    return float(rate.group(1)), day.group(1) if day else ""


def en_month(ym: tuple[int, int]) -> str:
    return f"{MONTHS_EN[ym[1] - 1]} {ym[0]}"


def nl_month(ym: tuple[int, int]) -> str:
    return f"{MONTHS_NL[ym[1] - 1]} {ym[0]}"


def num_nl(text: str) -> str:
    """English number formatting to Dutch: 1,234.5 -> 1.234,5."""
    return text.replace(",", "\0").replace(".", ",").replace("\0", ".")


def slug(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def r10(x: float) -> int:
    return int(round(x / 10.0) * 10)


def r50(x: float) -> int:
    return int(round(x / 50.0) * 50)


# Home types. Our city rents are for a two-room flat (garsonieră = studio is
# one room; "2 camere" = living room and one bedroom). The other kinds are
# scaled from it, all estimates. Ratios from the same listing reports (2026):
# a studio is 0.6 to 0.8 of a two-room flat (Bucharest 400 vs 602 euros, Cluj
# 400 vs 599, Iași 350 vs 450), three rooms 1.1 to 1.5 (Bucharest 903, Cluj
# 700, Iași 550). A room in a shared flat and a house are our own estimates.
HOME_TYPES = [
    ("2-rooms", "Flat with 1 bedroom (2 rooms)", "Appartement met 1 slaapkamer (2 kamers)", 1.0,
     "Apartament cu 2 camere: a living room and one bedroom",
     "Apartament cu 2 camere: een woonkamer en één slaapkamer"),
    ("studio", "Studio (garsonieră)", "Studio (garsonieră)", 0.7,
     "One room with a small kitchen and bathroom",
     "Eén kamer met een kleine keuken en badkamer"),
    ("room", "Room in a shared flat", "Kamer in een gedeeld appartement", 0.45,
     "Your own bedroom, sharing kitchen and bathroom",
     "Een eigen slaapkamer, keuken en badkamer gedeeld"),
    ("3-rooms", "Flat with 2 bedrooms (3 rooms)", "Appartement met 2 slaapkamers (3 kamers)", 1.3, None, None),
    ("house", "House", "Huis", 1.6,
     "A whole house, mostly on the edge of town",
     "Een volledig huis, meestal aan de rand van de stad"),
]


def home_types() -> list[dict]:
    out = []
    for tid, en, nl, ratio, hint_en, hint_nl in HOME_TYPES:
        h = {"id": tid, "name": {"en": en, "nl": nl}, "ratio": ratio}
        if hint_en:
            h["hint"] = {"en": hint_en, "nl": hint_nl}
        if tid in ("studio", "3-rooms"):
            h["note"] = {"en": "Average asking rent on the property site Storia (its 2026 rent analyses)",
                         "nl": "Gemiddelde vraagprijs op de immosite Storia (hun huuranalyses van 2026)"}
        if ratio != 1.0:
            pct = round(ratio * 100)
            h["ratioNote"] = {
                "en": f"From public listing reports, this kind of home typically costs about {pct}% of a flat with one bedroom in the same city",
                "nl": f"Volgens openbare advertentierapporten kost deze soort woning doorgaans zo'n {pct}% van een appartement met één slaapkamer in dezelfde stad",
            }
        out.append(h)
    return out


def main() -> None:
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    keep = old.get("fetched", {})

    def attempt(name, fn, *args):
        try:
            return fn(*args)
        except Exception as e:  # keep last run's figure
            print(f"{name} failed: {e}", file=sys.stderr)
            return None

    wage = attempt("Net wage", salary)
    if wage is None and keep.get("wage"):
        wage = (keep["wage"][0], tuple(keep["wage"][1]))
    food = attempt("Household budget survey", one_person_food)
    if food is None and keep.get("food"):
        food = tuple(keep["food"])
    nation = attempt("National accounts", national_food) or keep.get("nation")
    prices = attempt("Food prices", food_prices, nation[1]) if nation else None
    if prices is None and keep.get("prices"):
        prices = (keep["prices"][0], tuple(keep["prices"][1]))
    age = attempt("Food spending by age", working_age_food) or keep.get("age")
    elec = attempt("Eurostat electricity", eurostat_price, "nrg_pc_204", "KWH1000-2499") or keep.get("elec")
    gas = attempt("Eurostat gas", eurostat_price, "nrg_pc_202", "GJ_LT20") or keep.get("gas")
    listed, last = attempt("Asking rents", city_rents), keep.get("listed")
    if last and (not listed or tuple(last[1]) > listed[1]):  # never go back to an older report
        listed = last
    asked, asked_month = (listed[0], tuple(listed[1])) if listed else ({}, None)
    fx = attempt("ECB rate", euro_rate) or keep.get("fx") or (EUR_RON, "")
    print(f"Wage {wage}; food {food}; nation {nation}; prices {prices}; age {age}; electricity {elec}; gas {gas}; euro {fx}")

    costs = {
        "util": {"value": 250, "type": "estimate", "note": {
            "en": "Building fees (întreținere) for one person without heating: about 100 lei for water and sewage, and 150 lei for rubbish, cleaning, lift, administration and the repair fund. Heating is under energy",
            "nl": "Gemeenschappelijke kosten (întreținere) voor één persoon zonder verwarming: ongeveer 100 lei voor water en riolering en 150 lei voor afval, schoonmaak, lift, beheer en het herstelfonds. Verwarming staat bij energie"}},
        "energy": {"value": 320, "type": "estimate"},
        "internet": {"value": 45, "type": "estimate", "note": {
            "en": "Home fibre from Digi, Orange or Vodafone (500 to 1,000 Mbps, about 35 to 70 lei a month)",
            "nl": "Glasvezel thuis bij Digi, Orange of Vodafone (500 tot 1.000 Mbps, ongeveer 35 tot 70 lei per maand)"}},
        "mobile": {"value": 30, "type": "estimate", "note": {
            "en": "A basic plan with unlimited calls and plenty of data (Digi from about 5 euros, others 6 to 9 euros)",
            "nl": "Een basisabonnement met onbeperkt bellen en ruim data (Digi vanaf ongeveer 5 euro, andere 6 tot 9 euro)"}},
        "food": {"value": 900, "type": "estimate"},
        "transport": {"value": TRANSPORT_TOWN, "type": "estimate", "note": {
            "en": "A monthly city bus pass, or a few tickets and taxi rides in a smaller town",
            "nl": "Een maandabonnement voor de stadsbus, of enkele tickets en taxiritten in een kleinere stad"}},
    }
    if food and nation and age:
        _, alone, survey = food
        average, year = nation
        up = prices[0] if prices else 1.0
        when = f", at {en_month(prices[1])} prices" if prices else ""
        when_nl = f", aan prijzen van {nl_month(prices[1])}" if prices else ""
        costs["food"] = {"value": r50(average * up * alone * age[0]), "type": "estimate", "note": {
            "en": f"All food, drinks and eating out in Romania comes to about {r10(average * up):,} lei a month per person, children included "
                  f"(national accounts {year}{when}). Raised for a working-age adult living alone, who spends more than the average person (INS {survey}, Eurostat). "
                  "Cooking everything at home costs less, about 1,000 to 1,500 lei",
            "nl": f"Al het eten, drinken en uit eten in Roemenië komt neer op ongeveer {num_nl(f'{r10(average * up):,}')} lei per maand per persoon, kinderen inbegrepen "
                  f"(nationale rekeningen {year}{when_nl}). Verhoogd voor een alleenwonende volwassene op werkende leeftijd, die meer uitgeeft dan gemiddeld (INS {survey}, Eurostat). "
                  "Alles thuis koken kost minder, ongeveer 1.000 tot 1.500 lei"}}
    if elec and gas:
        monthly = (elec[0] * ELEC_KWH + gas[0] * GAS_KWH) / 12
        costs["energy"] = {"value": r10(monthly), "type": "estimate", "note": {
            "en": f"Average Romanian household prices ({elec[1]}: electricity {elec[0]:.2f} lei/kWh, gas {gas[0]:.2f} lei/kWh, all in, Eurostat) "
                  f"for {ELEC_KWH:,} kWh of power and {GAS_KWH:,} kWh of gas a year, typical for a small flat with its own gas boiler",
            "nl": f"Gemiddelde Roemeense prijzen voor gezinnen ({elec[1]}: elektriciteit {num_nl(f'{elec[0]:.2f}')} lei/kWh, gas {num_nl(f'{gas[0]:.2f}')} lei/kWh, alles inbegrepen, Eurostat) "
                  f"voor {num_nl(f'{ELEC_KWH:,}')} kWh stroom en {num_nl(f'{GAS_KWH:,}')} kWh gas per jaar, gangbaar voor een klein appartement met een eigen gasketel"}}

    old_regions = {r["id"]: r for r in old.get("regions", [])}
    regions = []
    for rid, name, cities in REGIONS:
        rcosts = {}
        if rid in TRANSPORT:
            rcosts["transport"] = {"value": TRANSPORT[rid], "type": "estimate", "note": {
                "en": "Monthly pass for the metro, buses and trams in Bucharest and Ilfov",
                "nl": "Maandabonnement voor metro, bus en tram in Boekarest en Ilfov"}}
        out_cities = []
        for cname, eur in cities:
            storia = STORIA.get(cname)
            found = asked.get(cname) or ([storia[1]] if storia else None)
            rent = r50((found[0] if found else eur) * fx[0])
            city = {"id": slug(cname), "name": cname, "rent": rent, "range": [r50(rent * 0.75), r50(rent * 1.45)]}
            if found:
                city["source"] = "listings"
                if len(found) > 1:
                    city["ads"] = found[1]
            else:
                city["estimated"] = "none"
            if storia:
                city["types"] = {tid: {"rent": r50(eur_type * fx[0]), "source": "listings"}
                                 for tid, eur_type in (("studio", storia[0]), ("3-rooms", storia[2]))}
            if cname in TRANSPORT_CITY:
                city["costs"] = {"transport": TRANSPORT_CITY[cname]}
            out_cities.append(city)
        region = {"id": rid, "name": name, "deposit": 1, "cities": out_cities}
        if rcosts:
            region["costs"] = rcosts
        regions.append(region)

    rate_en = f"{fx[0]:.2f}"
    asked_en = f", {en_month(asked_month)}" if asked_month else ""
    asked_nl = f", {nl_month(asked_month)}" if asked_month else ""
    data = {
        "code": "RO",
        "name": {"en": "Romania", "nl": "Roemenië"},
        "currency": "RON",
        "locale": "ro-RO",
        "regionLabel": {"en": "County", "nl": "District (județ)"},
        "deposit": {"kind": "months"},
        "furnishing": 8000,
        "defaults": {"salary": wage[0] if wage else 5700, "savings": 10000},
        "costs": costs,
        "rentType": "estimate",
        "homeTypes": home_types(),
        "rentNote": {
            "en": f"Typical asking rent of flats on Romanian property sites{asked_en} (apartamente.org, Bucharest per sector from Storia), "
                  f"close to what a flat with one bedroom (2 rooms) costs. Landlords usually ask in euros; converted at {rate_en} lei to the euro (ECB)",
            "nl": f"Gangbare vraagprijs van appartementen op Roemeense immosites{asked_nl} (apartamente.org, Boekarest per sector van Storia), "
                  f"dicht bij wat een appartement met één slaapkamer (2 kamers) kost. Verhuurders vragen meestal euro's; omgerekend aan {num_nl(rate_en)} lei per euro (ECB)"},
        "regions": regions,
        "sample": False,
        "updated": date.today().isoformat(),
        "sources": [
            {"name": "INS Romania, TEMPO-Online: average net wage (FOM106G)",
             "url": "http://statistici.insse.ro:8077/tempo-online/",
             "covers": f"Suggested salary: the average net monthly wage{f' ({en_month(wage[1])})' if wage else ''}"},
            {"name": "INS Romania, household budget survey (ABF, TEMPO BUF107J and BUF109J) and consumer prices (IAPC102)",
             "url": "http://statistici.insse.ro:8077/tempo-online/",
             "covers": "How food spending of people living alone compares with the average, and the latest food prices"},
            {"name": "Eurostat national accounts: household consumption by purpose (nama_10_cp18)",
             "url": "https://ec.europa.eu/eurostat/databrowser/view/nama_10_cp18/default/table",
             "covers": "Total spending on food, drinks and eating out in Romania"},
            {"name": "Eurostat household budget survey (hbs_exp_t135, hbs_str_t225)",
             "url": "https://ec.europa.eu/eurostat/databrowser/view/hbs_exp_t135/default/table",
             "covers": "Food spending by age, to bring the average for people living alone to working age"},
            {"name": "Eurostat: electricity and gas prices for household consumers (nrg_pc_204, nrg_pc_202)",
             "url": "https://ec.europa.eu/eurostat/databrowser/view/nrg_pc_204/default/table",
             "covers": f"Energy prices per kWh in Romania{f' ({elec[1]})' if elec else ''}"},
            {"name": "European Central Bank euro reference rates",
             "url": "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html",
             "covers": "Converting rents asked in euros to lei"},
            {"name": "B1TV: cost of living alone in Bucharest (May 2026)",
             "url": "https://www.b1tv.ro/economic/cat-costa-sa-traiesti-singur-in-bucuresti-in-2026-calcul-complet-de-la-chirie-la-mancare-grafice-1695636.html",
             "covers": "Starting point for building fees and water (not official)"},
            {"name": "Monthly transport passes in big Romanian cities (October 2026)",
             "url": "https://cristiangrosu.ro/abonament-de-transport-public-comparatie-de-preturi-in-marile-orase/",
             "covers": "Public transport in Bucharest, Cluj-Napoca, Timișoara, Brașov, Iași and Sibiu"},
            {"name": "apartamente.org: monthly market report (CC BY 4.0)",
             "url": REPORT,
             "covers": f"Median asking rents in {len(asked)} cities, from ads on Romanian property sites{asked_en}"},
            {"name": "Storia: rent analysis (June and February 2026)",
             "url": "https://www.storia.ro/blog/newsroom/analiza-storia-interesul-pentru-inchirieri-accelereaza",
             "covers": "Average asking rents in the sectors of Bucharest, and of studios and three-room flats in ten cities"},
        ],
        "fetched": {"wage": wage, "food": food, "nation": nation, "prices": prices, "age": age, "elec": elec, "gas": gas, "fx": fx,
                    "listed": [asked, asked_month] if asked else None},
    }
    # Keep what visitors shared from the previous run; apply_shared.py refreshes it.
    for r in data["regions"]:
        prev = {x["id"]: x for x in old_regions.get(r["id"], {}).get("cities", [])}
        for city in r["cities"]:
            if prev.get(city["id"], {}).get("shared"):
                city["shared"] = prev[city["id"]]["shared"]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    n = sum(len(r["cities"]) for r in regions)
    print(f"Wrote {OUT.name}: {len(regions)} counties, {n} places.")


if __name__ == "__main__":
    main()
