"""Fetch Canadian rents and write them into public/data/ca.json.

Sources (Statistics Canada, open data, no key needed):
  * Table 46-10-0092-01, quarterly rent statistics: the average asking rent of a
    one-bedroom apartment in 42 big cities (census metropolitan areas). Asking
    rents are what someone moving out pays for a new lease today.
  * Table 34-10-0133-01, CMHC Rental Market Survey (every October): the
    average rent of a one-bedroom apartment in about 200 centres of 10,000
    people or more. These are rents of current tenants, many of whom signed
    years ago, so they run below what a new lease costs.

Big cities use the asking rent. Other centres take their CMHC average raised
by the gap between asking and CMHC rents in the big cities of the same
province (the national gap where a province has none), labelled as an
estimate with the CMHC figure kept. Places in neither table (most of the
territories) keep a hand estimate, also labelled.

Usage:
  python3 scripts/fetch_ca.py                       # download both tables
  python3 scripts/fetch_ca.py --asking A.csv --cmhc B.csv   # local CSVs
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
import zipfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "ca.json"
ASKING_TABLE = "46100092"
CMHC_TABLE = "34100133"
TABLE_ZIP = "https://www150.statcan.gc.ca/n1/tbl/csv/{}-eng.zip"
TABLE_PAGE = "https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid={}01"

# id, name as Statistics Canada writes it, deposit in months of rent.
# Deposits: Alberta 1, BC 0.5, Manitoba 0.5, New Brunswick 1, Newfoundland
# 0.75, Nova Scotia 0.5, Ontario last month's rent, PEI 1, Quebec none
# (not allowed), Saskatchewan 1, territories 1.
PROVINCES = [
    ("alberta", "Alberta", 1),
    ("british-columbia", "British Columbia", 0.5),
    ("manitoba", "Manitoba", 0.5),
    ("new-brunswick", "New Brunswick", 1),
    ("newfoundland-and-labrador", "Newfoundland and Labrador", 0.75),
    ("nova-scotia", "Nova Scotia", 0.5),
    ("ontario", "Ontario", 1),
    ("prince-edward-island", "Prince Edward Island", 1),
    ("quebec", "Quebec", 0),
    ("saskatchewan", "Saskatchewan", 1),
    ("northwest-territories", "Northwest Territories", 1),
    ("nunavut", "Nunavut", 1),
    ("yukon", "Yukon", 1),
]
PROVINCE_ID = {name: pid for pid, name, _ in PROVINCES}

# Hand estimates (one-bedroom, CAD per month) for places neither table covers.
# Used only when the tables have no figure for them.
HAND_ESTIMATES = {
    "yukon": {"Whitehorse": 1650, "Dawson City": 1400},
    "northwest-territories": {"Yellowknife": 1900, "Hay River": 1500, "Inuvik": 1900},
    "nunavut": {"Iqaluit": 2600, "Rankin Inlet": 2400, "Cambridge Bay": 2400},
}

# Clearer names for a few CMHC centres.
RENAME = {
    "ottawa-gatineau ontario part": "Ottawa",
    "ottawa-gatineau quebec part": "Gatineau",
    "québec": "Québec City",
    "bonnyvill no. 87": "Bonnyville No. 87",
    "sainte- sophie": "Sainte-Sophie",
    "saint-lin--laurentides": "Saint-Lin–Laurentides",
}


def slug(s: str) -> str:
    import unicodedata

    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn").lower()
    out = "".join(c if c.isalnum() else "-" for c in s)
    while "--" in out:
        out = out.replace("--", "-")
    return out.strip("-")


def fetch_table(table: str) -> list[dict]:
    url = TABLE_ZIP.format(table)
    print(f"Downloading {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "livora-data/1.0"})
    with urllib.request.urlopen(req, timeout=300) as r:
        data = r.read()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        name = next(n for n in z.namelist() if n.endswith(".csv") and "MetaData" not in n)
        text = z.read(name).decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text)))


def read_csv(path: str) -> list[dict]:
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def key(name: str) -> str:
    """Comparable form of a centre name: 'Ottawa - Gatineau (Ontario part)' and
    'Ottawa-Gatineau' + 'Ontario part' both become 'ottawa-gatineau ontario part'."""
    name = name.lower().replace(" - ", "-")
    name = re.sub(r"\(([^)]*)\)", r" \1", name)
    return re.sub(r"\s+", " ", name).strip()


def value(row: dict) -> float | None:
    try:
        v = float(row["VALUE"]) if row["VALUE"] else None
    except ValueError:
        return None
    return v if v and row.get("STATUS") not in ("F", "..", "x") else None


def asking_rents(rows: list[dict]) -> tuple[str, dict[str, float]]:
    """Latest quarter and {centre key: average asking rent of a 1-bedroom}."""
    rows = [r for r in rows if r["Rental unit type"] == "Apartment - 1 bedroom"
            and r["Estimates"] == "Average asking rent"]
    if not rows:
        sys.exit("No one-bedroom asking rents found; table 46-10-0092 may have changed.")
    latest = max(r["REF_DATE"] for r in rows)
    out = {}
    for r in rows:
        v = value(r)
        if r["REF_DATE"] == latest and v and "Census metropolitan area" in r["GEO"]:
            out[key(r["GEO"].split(", Census metropolitan area")[0])] = v
    return latest, out


def cmhc_rents(rows: list[dict]) -> tuple[str, list[tuple[str, str, str, float | None]]]:
    """Latest survey year and [(province id, display name, key, 1-bedroom rent)]."""
    rows = [r for r in rows if r["Type of unit"] == "One bedroom units"
            and r["Type of structure"] == "Row and apartment structures of three units and over"]
    if not rows:
        sys.exit("No one-bedroom CMHC rents found; table 34-10-0133 may have changed.")
    latest = max(r["REF_DATE"] for r in rows)
    out = []
    for r in rows:
        if r["REF_DATE"] != latest:
            continue
        parts = [p.strip() for p in r["GEO"].split(",")]
        if len(parts) == 3 and parts[1].endswith(" part"):
            name, province = f"{parts[0]} {parts[1]}", parts[1][: -len(" part")]
        elif len(parts) == 2 and "/" not in parts[1]:
            name, province = parts[0], parts[1]
        else:
            continue  # a centre spanning two provinces as a whole; its parts are listed too
        province = province.replace("-", " ")
        if province not in PROVINCE_ID:
            print(f"  skipped {r['GEO']}: unknown province")
            continue
        k = key(name)
        display = RENAME.get(k) or re.sub(r" (Ontario|Quebec|New Brunswick|Alberta|Saskatchewan) part$", "", name)
        out.append((PROVINCE_ID[province], display, k, value(r)))
    return latest, out


def build_regions(asking: dict[str, float], cmhc: list) -> tuple[list[dict], dict]:
    # Match big-city asking rents to CMHC centres: by full name, else by the
    # first part of a hyphenated name ('belleville-quinte west' -> 'belleville').
    by_key = {k: (pid, display, rent) for pid, display, k, rent in cmhc}
    matched: dict[str, str] = {}
    for ak in asking:
        if ak in by_key:
            matched[ak] = ak
        else:
            first = ak.split("-")[0]
            hits = [k for k in by_key if k == first]
            if len(hits) == 1:
                matched[hits[0]] = ak
            else:
                print(f"  asking rent for '{ak}' has no CMHC centre; left out")

    # Gap between asking and CMHC rents, per province and nationally.
    gaps: dict[str, list[float]] = {}
    for ck, ak in matched.items():
        pid, _, rent = by_key[ck]
        if rent:
            gaps.setdefault(pid, []).append(asking[ak] / rent)
    all_gaps = [g for v in gaps.values() for g in v]
    if not all_gaps:
        sys.exit("Could not match any big city between the two tables.")
    national = statistics.median(all_gaps)
    gap = {pid: statistics.median(v) for pid, v in gaps.items()}
    print("  asking/CMHC gap: national %.2f, " % national
          + ", ".join(f"{pid} {g:.2f}" for pid, g in sorted(gap.items())))

    stats = {"asking": 0, "adjusted": 0, "hand": 0, "skipped": 0}
    regions = []
    for pid, name, deposit in PROVINCES:
        cities, seen = [], set()
        for cpid, display, k, rent in cmhc:
            if cpid != pid:
                continue
            ak = matched.get(k)
            if ak:
                city = {"id": slug(display), "name": display, "rent": round(asking[ak])}
                if rent:
                    city["official"] = round(rent)
                stats["asking"] += 1
            elif rent:
                city = {"id": slug(display), "name": display,
                        "rent": round(rent * gap.get(pid, national) / 10) * 10,
                        "official": round(rent), "estimated": "adjusted"}
                stats["adjusted"] += 1
            else:
                stats["skipped"] += 1
                continue
            if city["id"] in seen:
                continue
            seen.add(city["id"])
            cities.append(city)
        for display, rent in HAND_ESTIMATES.get(pid, {}).items():
            if slug(display) not in seen:
                cities.append({"id": slug(display), "name": display, "rent": rent, "estimated": "none"})
                seen.add(slug(display))
                stats["hand"] += 1
        if not cities:
            sys.exit(f"No places at all for {name}.")
        cities.sort(key=lambda c: c["name"])
        regions.append({"id": pid, "name": name, "deposit": deposit, "cities": cities})
    return regions, stats


def quarter_label(ref: str) -> str:
    year, month = ref.split("-")
    return f"Q{(int(month) - 1) // 3 + 1} {year}"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--asking", help="local CSV of table 46-10-0092")
    ap.add_argument("--cmhc", help="local CSV of table 34-10-0133")
    args = ap.parse_args()

    asking_rows = read_csv(args.asking) if args.asking else fetch_table(ASKING_TABLE)
    cmhc_rows = read_csv(args.cmhc) if args.cmhc else fetch_table(CMHC_TABLE)
    quarter, asking = asking_rents(asking_rows)
    year, cmhc = cmhc_rents(cmhc_rows)
    regions, stats = build_regions(asking, cmhc)

    q = quarter_label(quarter)
    data = json.loads(OUT.read_text(encoding="utf-8"))
    data["regions"] = regions
    data["sample"] = False
    data["updated"] = date.today().isoformat()
    data["rentType"] = "official"
    data["rentNote"] = {
        "en": f"Average asking rent of a one-bedroom apartment, {q}",
        "nl": f"Gemiddelde vraaghuur van een appartement met één slaapkamer, {q}",
    }
    data["sources"] = [
        {"name": "Statistics Canada, table 46-10-0092-01: Quarterly rent statistics",
         "url": TABLE_PAGE.format(ASKING_TABLE),
         "covers": f"Asking rent in big cities ({q})"},
        {"name": "Statistics Canada, table 34-10-0133-01: CMHC average rents",
         "url": TABLE_PAGE.format(CMHC_TABLE),
         "covers": f"Average rent in smaller centres (October {year})"},
    ]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)}: {stats['asking']} cities with asking rents, "
          f"{stats['adjusted']} estimated from CMHC rents, {stats['hand']} hand estimates, "
          f"{stats['skipped']} centres without a figure left out.")


if __name__ == "__main__":
    main()
