"""Put asking rents from property sites into public/data/be.json.

Run after fetch_be.py, which fills in the median of registered leases. Those
include student rooms, shared homes and cheaper private lets, so
someone looking for a flat today finds higher prices. This script makes the
asking rent of a flat the default figure and keeps the registered median as
its own home type ("any").

Source: immetrics.be, "Zoekertjesbarometer" (listings barometer). Each month it
publishes the median asking rent, without charges, of the flats and houses
advertised on Immoweb per municipality, where there are at least 20 ads. The
CSV may be reused under CC BY 4.0, with credit and a link. We never read
Immoweb or another property site ourselves.

Municipalities without a figure get their registered median, raised by the gap
between asking rents and registered rents in the same region (the median over
the municipalities that have both), labelled as an estimate.

If the download fails, the last figures (kept under "asking" in be.json) stay.

Usage:
  python3 scripts/fetch_be_listings.py                 # download the newest file
  python3 scripts/fetch_be_listings.py --csv FILE.csv  # use a local file
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import statistics
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "be.json"
PAGE = "https://immetrics.be/nl/vastgoedprijzen/barometer"
FILE = re.compile(r"/data/immetrics-listings-barometer-(\d{4}-\d{2}-\d{2})\.csv")
UA = {"User-Agent": "livora-data/1.0 (+https://github.com/thequietbyte/livora)"}
KINDS = {"apartments": "flat", "houses": "house"}
FEWEST = 50  # municipalities a good file has at least

REGION = {"antwerp": "Flanders", "east-flanders": "Flanders", "west-flanders": "Flanders", "flemish-brabant": "Flanders",
          "limburg": "Flanders", "brussels": "Brussels", "walloon-brabant": "Wallonia", "hainaut": "Wallonia",
          "liege": "Wallonia", "luxembourg": "Wallonia", "namur": "Wallonia"}

# Home types; the first is the default, the rent each municipality shows. The
# flat sizes are scaled from the asking rent of all flats, with the average
# rents by size of new leases signed through estate agents in the first half
# of 2026: CIB rent barometer (Flanders: all flats 943 euros, one bedroom 833,
# two 981; medians: all flats 895, studios 660) and Federia (Brussels: all
# flats 1,366, one bedroom 1,089, two 1,484; medians: 1,250 and 860). Houses:
# immetrics, Belgium, 1,375 euros against 1,055 for flats. Student rooms are
# not in these sources: our own estimate.
SURVEY = ("From estate agents' figures on new leases (CIB and Federia rent barometers, first half of 2026)",
          "Volgens cijfers van makelaars over nieuwe huurcontracten (huurbarometers van CIB en Federia, eerste helft van 2026)")
ADS = ("From asking rents across Belgium (immetrics.be)", "Volgens vraagprijzen in heel België (immetrics.be)")
OWN = ("Our own estimate", "Onze eigen schatting")
HOME_TYPES = [
    ("flat", "Apartment (any size)", "Appartement (alle groottes)", 1.0, None,
     "What flats for rent are advertised for right now", "Waarvoor appartementen nu te huur staan"),
    ("kot", "Student room (kot)", "Studentenkamer (kot)", 0.45, OWN,
     "A room with shared kitchen and bathroom; mostly for students",
     "Een kamer met gedeelde keuken en badkamer; vooral voor studenten"),
    ("studio", "Studio", "Studio", 0.72, SURVEY,
     "One room with a kitchen corner and own bathroom", "Eén ruimte met kitchenette en eigen badkamer"),
    ("1br", "Apartment, 1 bedroom", "Appartement, 1 slaapkamer", 0.85, SURVEY, None, None),
    ("2br", "Apartment, 2 bedrooms", "Appartement, 2 slaapkamers", 1.05, SURVEY, None, None),
    ("house", "House", "Huis", 1.3, ADS,
     "A whole house, often with 2 or 3 bedrooms", "Een volledig huis, vaak met 2 of 3 slaapkamers"),
    ("any", "Any home (registered leases)", "Eender welke woning (geregistreerde huurcontracten)", 0.8, OWN,
     "What people with a registered lease pay: flats, houses and rooms together, older leases included",
     "Wat mensen met een geregistreerd huurcontract betalen: appartementen, huizen en kamers samen, ook oudere contracten"),
]


def home_types(when: tuple[str, str], leases_note: dict) -> list[dict]:
    out = []
    for tid, en, nl, ratio, basis, hint_en, hint_nl in HOME_TYPES:
        h = {"id": tid, "name": {"en": en, "nl": nl}, "ratio": ratio}
        if hint_en:
            h["hint"] = {"en": hint_en, "nl": hint_nl}
        if basis:
            pct = round(ratio * 100)
            h["ratioNote"] = {"en": f"{basis[0]}: about {pct}% of the asking rent of an average flat",
                              "nl": f"{basis[1]}: ongeveer {pct}% van de vraagprijs van een gemiddeld appartement"}
        if tid == "house":
            h["note"] = {"en": f"Median asking rent of houses advertised on Immoweb, without charges ({when[0]}, immetrics.be)",
                         "nl": f"Mediane vraagprijs van huizen te huur op Immoweb, zonder kosten ({when[1]}, immetrics.be)"}
        if tid == "any":
            h["note"] = leases_note
        out.append(h)
    return out


def http(url: str) -> str:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read().decode("utf-8-sig")


def number(v: str | None) -> float | None:
    try:
        return float(v) if v else None
    except ValueError:
        return None


def parse(text: str) -> dict[str, dict[str, dict]]:
    """{NIS code: {"flat" or "house": {"rent", "range", "ads"}}} from the CSV."""
    out: dict[str, dict[str, dict]] = {}
    for row in csv.DictReader(io.StringIO(text)):
        kind = KINDS.get(row["type"])
        rent = number(row["median_asking_rent"])
        if row["level"] != "commune" or not kind or not rent or not 300 <= rent <= 10000:
            continue
        entry: dict = {"rent": round(rent)}
        low, high, ads = (number(row.get(k)) for k in ("asking_rent_p25", "asking_rent_p75", "rent_priced_ads"))
        if low and high and low <= rent <= high:
            entry["range"] = [round(low), round(high)]
        if ads:
            entry["ads"] = int(ads)
        out.setdefault(row["nis"], {})[kind] = entry
    if len(out) < FEWEST:
        raise ValueError(f"only {len(out)} municipalities with an asking rent; the file format may have changed")
    return out


def download() -> dict:
    found = {m.group(1): m.group(0) for m in FILE.finditer(http(PAGE))}
    if not found:
        raise ValueError("no CSV on the barometer page")
    day = max(found)
    print(f"Downloading asking rents of {day}")
    return {"date": day, "rents": parse(http("https://immetrics.be" + found[day]))}


def r10(x: float) -> int:
    return int(round(x / 10.0) * 10)


def month(day: str) -> tuple[str, str]:
    en = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    nl = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"]
    i = int(day[5:7]) - 1
    return f"{en[i]} {day[:4]}", f"{nl[i]} {day[:4]}"


def registered(city: dict) -> dict:
    """The registered-lease figure of a municipality, also on a second run."""
    if "any" in city.get("types", {}):
        return city["types"]["any"]
    return {k: city[k] for k in ("rent", "range", "leases", "estimated", "official") if k in city}


def apply(data: dict, asking: dict) -> dict[str, float]:
    rents = asking["rents"]
    gaps: dict[str, list[float]] = {}
    for region in data["regions"]:
        for city in region["cities"]:
            lease, flat = registered(city), rents.get(city["nis"], {}).get("flat")
            if flat and not lease.get("estimated"):
                gaps.setdefault(REGION[region["id"]], []).append(flat["rent"] / lease["rent"])
    gap = {name: statistics.median(v) for name, v in gaps.items()}
    missing = set(REGION.values()) - set(gap)
    if missing or not all(0.9 <= g <= 1.8 for g in gap.values()):
        raise ValueError(f"unexpected gap between asking and registered rents: {gap}")

    for region in data["regions"]:
        for city in region["cities"]:
            lease, own = registered(city), rents.get(city["nis"], {})
            for k in ("range", "estimated", "source", "ads"):
                city.pop(k, None)
            if "flat" in own:
                city.update(own["flat"], source="listings")
            else:
                city.update(rent=r10(lease["rent"] * gap[REGION[region["id"]]]), estimated="asking")
            city["official"] = lease["rent"]
            city["types"] = {"any": lease}
            if "house" in own:
                city["types"]["house"] = {**own["house"], "source": "listings"}
    return gap


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", help="local barometer CSV, named like the original, instead of downloading")
    args = ap.parse_args()
    data = json.loads(OUT.read_text(encoding="utf-8"))
    try:
        if args.csv:
            day = re.search(r"\d{4}-\d{2}-\d{2}", args.csv).group()
            asking = {"date": day, "rents": parse(Path(args.csv).read_text(encoding="utf-8-sig"))}
        else:
            asking = download()
    except Exception as e:  # noqa: BLE001 - keep the last figures
        print(f"Asking rents not updated: {e}", file=sys.stderr)
        asking = data.get("asking")
        if not asking:
            sys.exit("No earlier asking rents to fall back on.")
    leases_note = next((h["note"] for h in data["homeTypes"] if h["id"] == "any" and "note" in h), data["rentNote"])
    gap = apply(data, asking)

    when = month(asking["date"])
    data["asking"] = asking
    data["homeTypes"] = home_types(when, leases_note)
    data["rentNote"] = {
        "en": f"Median asking rent of flats advertised on Immoweb, without charges ({when[0]}, immetrics.be)",
        "nl": f"Mediane vraagprijs van appartementen te huur op Immoweb, zonder kosten ({when[1]}, immetrics.be)"}
    own = ("immetrics.be", "CIB rent", "Federia rent")
    data["sources"] = [
        {"name": "immetrics.be: listings barometer (CC BY 4.0)", "url": PAGE,
         "covers": f"Asking rents of flats and houses on Immoweb per municipality ({when[0]})"},
        *[s for s in data["sources"] if not s["name"].startswith(own)],
        {"name": "CIB rent barometer, spring 2026", "url": "https://community.cib.be/actua/news/e3493317-1b7c-4df4-88e6-814d2089cb91",
         "covers": "How rents of studios and flats compare by size in Flanders"},
        {"name": "Federia rent barometer, first half of 2026",
         "url": "https://www.federia.immo/images/blog/2026-09-11-barometre-de-locations-federia-s12026_file.pdf",
         "covers": "How rents of studios and flats compare by size in Brussels"},
    ]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    cities = [c for r in data["regions"] for c in r["cities"]]
    print(f"Wrote {OUT.name}: {sum('source' in c for c in cities)} municipalities with an asking rent for flats, "
          f"{sum('house' in c['types'] for c in cities)} for houses, the others raised by {gap}")


if __name__ == "__main__":
    main()
