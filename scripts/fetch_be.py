"""Fetch Belgian rents per municipality and write them into public/data/be.json.

Source: FPS Finance (FOD Financiën) open data, "Real estate leases - annual
version". It holds the 25th, 50th and 75th percentile monthly rent of every
lease registered in each municipality. We use leases registered as housing,
any kind of landlord, rented by a private person, and take the median.

Municipalities with too few leases have no published figures. They get their
province's median, labelled as an estimate. In student towns (Leuven,
Louvain-la-Neuve, Diepenbeek...) cheap student rooms pull the median far below
what a flat costs, so in those campus towns, where the median is under 75% of
the province's, we also use the province median, again labelled, and keep the
official figure.

Usage:
  python3 scripts/fetch_be.py                 # download the newest version
  python3 scripts/fetch_be.py --csv FILE.csv  # use a local municipality CSV
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import statistics
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "be.json"
CATALOGUE = "https://opendata.fin.belgium.be/download/JSON/config_EN.json"
DATASET_UUID = "fb6485c0-5ed8-11ee-b9b4-0050569393d1"  # Real estate leases - annual version
METADATA_URL = "https://www.geo.be/catalog/details/" + DATASET_UUID

# Provinces by the first two digits of the municipality's NIS code.
PROVINCES = [
    ("antwerp", "Antwerp", "Antwerpen", ("11", "12", "13"), 3),
    ("east-flanders", "East Flanders", "Oost-Vlaanderen", ("41", "42", "43", "44", "45", "46"), 3),
    ("west-flanders", "West Flanders", "West-Vlaanderen", ("31", "32", "33", "34", "35", "36", "37", "38"), 3),
    ("flemish-brabant", "Flemish Brabant", "Vlaams-Brabant", ("23", "24"), 3),
    ("limburg", "Limburg", "Limburg", ("71", "72", "73"), 3),
    ("brussels", "Brussels-Capital", "Brussels Hoofdstedelijk Gewest", ("21",), 2),
    ("walloon-brabant", "Walloon Brabant", "Waals-Brabant", ("25",), 2),
    ("hainaut", "Hainaut", "Henegouwen", ("51", "52", "53", "54", "55", "56", "57", "58"), 2),
    ("liege", "Liège", "Luik", ("61", "62", "63", "64"), 2),
    ("luxembourg", "Luxembourg", "Luxemburg", ("81", "82", "83", "84", "85"), 2),
    ("namur", "Namur", "Namen", ("91", "92", "93"), 2),
]
# Rental deposit in months of rent: Flanders 3, Brussels 2, Wallonia 2
# (blocked account; a bank guarantee in Wallonia can be 3).

# A median below this share of the province median signals many student rooms.
STUDENT_ROOM_RATIO = 0.75
# Only campus towns get that treatment; cheap rural towns keep their own figure.
# NIS codes: Leuven, Ottignies-Louvain-la-Neuve, Diepenbeek (UHasselt).
CAMPUS_TOWNS = {"24062", "25121", "71011"}

# Home types. The lease statistics don't say what kind of home was rented, so
# only the first (any home) is official. The others are the municipality's
# median scaled by how that kind of home typically compares with the median
# of all leases, from rent surveys: the Brussels rent observatory (houses about
# 1.5 times a flat), the CIB/Federia and Dewaele rent barometers (a one-bedroom
# flat around 0.95 and a two-bedroom flat around 1.1 times the median), and kot
# prices in student towns (about 55%). Our estimates, labelled as such.
HOME_TYPES = [
    ("any", "Any home (all registered leases)", "Eender welke woning (alle geregistreerde huurcontracten)", None,
     "Flats, houses and rooms together, as the statistics count them",
     "Appartementen, huizen en kamers samen, zoals de statistiek ze telt"),
    ("kot", "Student room (kot)", "Studentenkamer (kot)", 0.55,
     "A room with shared kitchen and bathroom; mostly for students",
     "Een kamer met gedeelde keuken en badkamer; vooral voor studenten"),
    ("studio", "Studio", "Studio", 0.75,
     "One room with a kitchen corner and own bathroom", "Eén ruimte met kitchenette en eigen badkamer"),
    ("1br", "Apartment, 1 bedroom", "Appartement, 1 slaapkamer", 0.92, None, None),
    ("2br", "Apartment, 2 bedrooms", "Appartement, 2 slaapkamers", 1.1, None, None),
    ("house", "House", "Huis", 1.35,
     "A whole house, often with 2 or 3 bedrooms", "Een volledig huis, vaak met 2 of 3 slaapkamers"),
]


def home_types() -> list[dict]:
    out = []
    for tid, en, nl, ratio, hint_en, hint_nl in HOME_TYPES:
        h = {"id": tid, "name": {"en": en, "nl": nl}, "ratio": ratio or 1.0}
        if hint_en:
            h["hint"] = {"en": hint_en, "nl": hint_nl}
        if ratio:
            pct = round(ratio * 100)
            h["ratioNote"] = {
                "en": f"The official lease statistics don't split rents by kind of home. From Belgian rent surveys, this kind of home typically costs about {pct}% of the median of all leases",
                "nl": f"De officiële huurstatistiek splitst niet op soort woning. Volgens Belgische huurbarometers kost deze soort woning doorgaans zo'n {pct}% van de mediaan van alle huurcontracten",
            }
        out.append(h)
    return out


# German-speaking municipalities use their German name.
GERMAN = {"63001", "63012", "63013", "63023", "63040", "63048", "63061", "63067", "63087"}


def slug(s: str) -> str:
    import unicodedata

    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn").lower()
    out = "".join(c if c.isalnum() else "-" for c in s)
    while "--" in out:
        out = out.replace("--", "-")
    return out.strip("-")


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "livora-data/1.0"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def latest_version() -> tuple[str, str]:
    """Return (version id, zip URL) of the newest annual lease statistics."""
    entries = json.loads(fetch(CATALOGUE))
    versions = [e for e in entries if e.get("UUID") == DATASET_UUID and e.get("Format") == "csv"]
    if not versions:
        sys.exit("The lease dataset is missing from the FPS Finance catalogue.")
    newest = max(versions, key=lambda e: e["versionID"])
    url = newest["DistributionLinks"][0]["Province"]["Links"][0]["Municipality"]["URL"]
    return newest["versionID"], url


def municipality_rows(zip_bytes: bytes) -> list[dict]:
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as z:
        name = next(n for n in z.namelist() if n.startswith("MunicipalityWide") and n.endswith(".csv"))
        text = z.read(name).decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text), delimiter=";"))


def display_name(row: dict) -> str:
    nis, fr, nl = row["NISCode"], row["NameFre"].strip(), row["NameDut"].strip()
    if nis in GERMAN and row.get("NameGer"):
        return row["NameGer"].strip()
    if nis.startswith("21"):
        return fr if fr == nl else f"{fr} / {nl}"
    flemish = nis[:2] in {"11", "12", "13", "23", "24", "31", "32", "33", "34", "35", "36", "37", "38",
                          "41", "42", "43", "44", "45", "46", "71", "72", "73"}
    return nl if flemish else fr


def to_float(v: str) -> float | None:
    try:
        return float(v) if v not in ("", None) else None
    except ValueError:
        return None


def build_regions(rows: list[dict]) -> tuple[list[dict], dict]:
    housing = [
        r for r in rows
        if r["RegistrationType"] == "HousingRegistration" and r["LessorType"] == "TOTAL" and r["TakerType"] == "NaturalPerson"
    ]
    regions, stats = [], {"municipalities": 0, "measured": 0, "filled": 0}
    for rid, name_en, _name_nl, prefixes, deposit in PROVINCES:
        members = [r for r in housing if r["NISCode"][:2] in prefixes]
        medians = [to_float(r["RentP50"]) for r in members]
        known = [m for m in medians if m]
        if not known:
            sys.exit(f"No rent figures at all for {name_en}; the file format may have changed.")
        fallback = round(statistics.median(known))
        cities = []
        for r, m in zip(members, medians):
            rooms = (bool(m) and r["NISCode"] in CAMPUS_TOWNS
                     and m < STUDENT_ROOM_RATIO * fallback)
            measured = bool(m) and not rooms
            city = {
                "id": slug(display_name(r)),
                "name": display_name(r),
                "nis": r["NISCode"],
                "rent": round(m) if measured else fallback,
            }
            if m:
                p25, p75 = to_float(r["RentP25"]), to_float(r["RentP75"])
                if p25 and p75:
                    city["range"] = [round(p25), round(p75)]
                city["leases"] = int(float(r["RentsNumber"] or 0))
                city["official"] = round(m)
            if not measured:
                city["estimated"] = "rooms" if rooms else "few"
            cities.append(city)
            stats["municipalities"] += 1
            stats["measured" if measured else "filled"] += 1
        cities.sort(key=lambda c: c["name"])
        regions.append({"id": rid, "name": name_en, "deposit": deposit, "cities": cities})
    return regions, stats


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", help="local MunicipalityWide CSV instead of downloading")
    args = ap.parse_args()

    if args.csv:
        rows = list(csv.DictReader(open(args.csv, encoding="utf-8-sig"), delimiter=";"))
        version, url = "local", args.csv
    else:
        version, url = latest_version()
        print(f"Downloading lease statistics {version}: {url}")
        rows = municipality_rows(fetch(url))

    regions, stats = build_regions(rows)
    data = json.loads(OUT.read_text(encoding="utf-8"))
    data["regions"] = regions
    data["sample"] = False
    data["updated"] = date.today().isoformat()
    data["homeTypes"] = home_types()
    data["rentNote"] = {
        "en": f"Median monthly rent of homes rented to private persons, registered leases, {version[:4]}",
        "nl": f"Mediane maandhuur van woningen verhuurd aan particulieren, geregistreerde huurcontracten, {version[:4]}",
    }
    data["sources"] = [
        {
            "name": "FPS Finance open data: Real estate leases (annual)",
            "url": METADATA_URL,
            "covers": f"Rent per municipality (reference date {version})",
        }
    ]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)}: {stats['municipalities']} municipalities, "
          f"{stats['measured']} with their own figure, {stats['filled']} using the province median.")


if __name__ == "__main__":
    main()
