"""Fill Canada's living costs (everything but rent) into public/data/ca.json.

Run after fetch_ca.py, which rewrites the regions.

Sources (Statistics Canada, open data, no key needed):
  * Survey of Household Spending, the latest year (every two years):
    - 11-10-0222-01: average spending per household by province;
    - 11-10-0233-01: the same for Whitehorse, Yellowknife and Iqaluit;
    - 11-10-0224-01: spending by household type, Canada. We scale each
      province's figures to a person living alone by the national ratio
      between one-person households and all households, line by line.
  * Consumer Price Index, 18-10-0004-01: brings the survey-year figures to
    today's prices, per province and per kind of spending.
  * Market Basket Measure, 11-10-0066-01: the cost of transport (transit
    passes in big cities, a modest car elsewhere) per region and city size,
    divided by two for one person, as the measure itself scales by household
    size with the square root.

Usage: python3 scripts/fetch_ca_costs.py
"""

from __future__ import annotations

import csv
import io
import json
import statistics
import sys
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "ca.json"
TABLE_ZIP = "https://www150.statcan.gc.ca/n1/tbl/csv/{}-eng.zip"
TABLE_PAGE = "https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid={}01"
SHS_PROV, SHS_TYPE, SHS_TERR, CPI, MBM = "11100222", "11100224", "11100233", "18100004", "11100066"
CAT = "Household expenditures, summary-level categories"

# Survey lines that make up each cost line.
LINES = {
    "util": ["Tenants' insurance premiums", "Water and sewage for principal accommodation"],
    "energy": ["Electricity for principal accommodation", "Natural gas for principal accommodation",
               "Other fuel for principal accommodation"],
    "internet": ["Internet access services"],
    "mobile": ["Cell phone and pager services"],
    "food": ["Food purchased from stores"],
}
# Price index used to bring each line to today's prices (first one that exists).
CPI_ITEM = {
    "util": ["Tenants' insurance premiums", "All-items"],
    "energy": ["Water, fuel and electricity", "All-items"],
    "internet": ["Internet access services (200212=100)", "Communications", "All-items"],
    "mobile": ["Cellular services (202304=100)", "Cellular services (2017=100)", "Communications", "All-items"],
    "food": ["Food purchased from stores", "All-items"],
}
# Region id -> (survey geography, price index geography, MBM province name).
GEO = {
    "alberta": ("Alberta", "Alberta", "Alberta"),
    "british-columbia": ("British Columbia", "British Columbia", "British Columbia"),
    "manitoba": ("Manitoba", "Manitoba", "Manitoba"),
    "new-brunswick": ("New Brunswick", "New Brunswick", "New Brunswick"),
    "newfoundland-and-labrador": ("Newfoundland and Labrador", "Newfoundland and Labrador", "Newfoundland and Labrador"),
    "nova-scotia": ("Nova Scotia", "Nova Scotia", "Nova Scotia"),
    "ontario": ("Ontario", "Ontario", "Ontario"),
    "prince-edward-island": ("Prince Edward Island", "Prince Edward Island", "Prince Edward Island"),
    "quebec": ("Quebec", "Quebec", "Quebec"),
    "saskatchewan": ("Saskatchewan", "Saskatchewan", "Saskatchewan"),
    "yukon": ("Whitehorse, Yukon", "Whitehorse, Yukon", "Yukon"),
    "northwest-territories": ("Yellowknife, Northwest Territories", "Yellowknife, Northwest Territories", "Northwest Territories"),
    "nunavut": ("Iqaluit, Nunavut", "Iqaluit, Nunavut", "Nunavut"),
}
# Places with their own Market Basket Measure region (city name -> MBM name).
MBM_CITY = {
    "Calgary": "Calgary, Alberta", "Edmonton": "Edmonton, Alberta", "Brandon": "Brandon, Manitoba",
    "Winnipeg": "Winnipeg, Manitoba", "Cape Breton": "Cape Breton, Nova Scotia", "Halifax": "Halifax, Nova Scotia",
    "Charlottetown": "Charlottetown, Prince Edward Island", "Fredericton": "Fredericton, New Brunswick",
    "Moncton": "Moncton, New Brunswick", "Saint John": "Saint John, New Brunswick",
    "Hamilton": "Hamilton/Burlington, Ontario", "Ottawa": "Ottawa-Gatineau, Ontario part, Ontario/Quebec",
    "Toronto": "Toronto, Ontario", "Montréal": "Montréal, Québec", "Québec City": "Québec, Quebec",
    "Regina": "Regina, Saskatchewan", "Saskatoon": "Saskatoon, Saskatchewan",
    "St. John's": "St. John's, Newfoundland and Labrador", "Vancouver": "Vancouver, British Columbia",
    "Whitehorse": "Yukon, Whitehorse", "Dawson City": "Yukon, rural north",
    "Yellowknife": "Northwest Territories, Yellowknife", "Hay River": "Northwest Territories, South Slave",
    "Inuvik": "Northwest Territories, Beaufort Delta", "Iqaluit": "Nunavut, Iqaluit",
    "Rankin Inlet": "Nunavut, Kivalliq", "Cambridge Bay": "Nunavut, Kitikmeot",
}


def fetch_table(table: str) -> list[dict]:
    url = TABLE_ZIP.format(table)
    print(f"Downloading {url}")
    req = urllib.request.Request(url, headers={"User-Agent": "livora-data/1.0"})
    with urllib.request.urlopen(req, timeout=300) as r:
        data = r.read()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        name = next(n for n in z.namelist() if n.endswith(".csv") and "MetaData" not in n)
        return list(csv.DictReader(io.StringIO(z.read(name).decode("utf-8-sig"))))


def val(r: dict) -> float | None:
    try:
        return float(r["VALUE"]) if r["VALUE"] and r.get("STATUS") not in ("F", "..", "x") else None
    except ValueError:
        return None


def spending(rows: list[dict], year: str, extra: tuple[str, str] | None = None) -> dict[str, dict[str, float]]:
    """{geo: {category: yearly spending}} for one survey year."""
    out: dict[str, dict[str, float]] = defaultdict(dict)
    for r in rows:
        if r["REF_DATE"] != year or (extra and r.get(extra[0]) != extra[1]):
            continue
        v = val(r)
        if v is not None:
            out[r["GEO"]][r[CAT]] = v
    return out


def month_name(ref: str) -> tuple[str, str]:
    import calendar
    y, m = ref.split("-")
    nl = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september",
          "oktober", "november", "december"][int(m) - 1]
    return f"{calendar.month_name[int(m)]} {y}", f"{nl} {y}"


def main() -> None:
    shs_prov, shs_type, shs_terr = fetch_table(SHS_PROV), fetch_table(SHS_TYPE), fetch_table(SHS_TERR)
    cpi_rows, mbm_rows = fetch_table(CPI), fetch_table(MBM)

    year = max(r["REF_DATE"] for r in shs_type)
    single = spending(shs_type, year, ("Household type", "One person households"))["Canada"]
    every = spending(shs_type, year, ("Household type", "All classes"))["Canada"]
    by_geo = spending(shs_prov, year) | spending(shs_terr, year)
    if not single or not every or "Ontario" not in by_geo:
        sys.exit("Household spending tables look different than expected.")

    # Price index: yearly average in the survey year, and the latest month.
    cpi: dict[tuple[str, str], dict[str, float]] = defaultdict(dict)
    for r in cpi_rows:
        v = val(r)
        if v is not None:
            cpi[(r["GEO"], r["Products and product groups"])][r["REF_DATE"]] = v
    latest = max(m for series in cpi.values() for m in series)

    def uplift(geo: str, line: str) -> float:
        for item in CPI_ITEM[line]:
            for g in (geo, "Canada"):
                series = cpi.get((g, item))
                if not series or latest not in series:
                    continue
                base = [v for m, v in series.items() if m.startswith(year)]
                if base:
                    return series[latest] / statistics.mean(base)
        return 1.0

    def monthly(geo: str) -> dict[str, float]:
        spent = by_geo[geo]
        out = {}
        for line, cats in LINES.items():
            total = 0.0
            for c in cats:
                if c in spent and single.get(c) and every.get(c):
                    total += spent[c] * single[c] / every[c]
            out[line] = total / 12 * uplift(GEO_CPI.get(geo, geo), line)
        return out

    GEO_CPI = {survey: cpi_geo for survey, cpi_geo, _ in GEO.values()}

    # Transport from the Market Basket Measure, latest year, newest base.
    mbm_year = max(r["REF_DATE"] for r in mbm_rows)
    mbm_rows = [r for r in mbm_rows if r["REF_DATE"] == mbm_year and r["Component"] == "Transportation"
                and r["Dollar concept"] == "Current dollars"]
    newest_base = max(r["Base year"] for r in mbm_rows)
    transport = {r["GEO"]: val(r) / 2 / 12 for r in mbm_rows if r["Base year"] == newest_base and val(r)}
    all_items = cpi.get(("Canada", "All-items"), {})
    mbm_base = [v for m, v in all_items.items() if m.startswith(mbm_year)]
    mbm_uplift = all_items[latest] / statistics.mean(mbm_base) if mbm_base and latest in all_items else 1.0

    def mbm_for(province: str, size: str) -> float | None:
        for s in (size, "population 30,000 to 99,999", "population under 30,000", "rural"):
            v = transport.get(f"{province}, {s}")
            if v:
                return v * mbm_uplift
        return None

    when_en, when_nl = month_name(latest)
    data = json.loads(OUT.read_text(encoding="utf-8"))
    if data.get("sample"):
        sys.exit("Run fetch_ca.py first.")

    def note(line: str, place_en: str, place_nl: str) -> dict:
        what = {
            "util": ("tenant insurance and water", "huurdersverzekering en water"),
            "energy": ("electricity and heating", "elektriciteit en verwarming"),
            "internet": ("internet", "internet"),
            "mobile": ("their phone plan", "hun gsm-abonnement"),
            "food": ("groceries", "boodschappen"),
        }[line]
        return {
            "en": f"What people living alone in {place_en} spend on {what[0]} (Statistics Canada, {year}), at {when_en} prices",
            "nl": f"Wat alleenwonenden in {place_nl} uitgeven aan {what[1]} (Statistics Canada, {year}), aan prijzen van {when_nl}",
        }

    national = monthly("Canada")
    rounded = lambda v: max(1, round(v))  # noqa: E731
    for line, v in national.items():
        data["costs"][line] = {"value": rounded(v), "type": "yearly", "note": note(line, "Canada", "Canada")}

    biggest_size = "population 100,000 to 499,999"
    for region in data["regions"]:
        survey_geo, _, mbm_prov = GEO[region["id"]]
        costs = {}
        if survey_geo in by_geo:
            for line, v in monthly(survey_geo).items():
                if v > 0:
                    costs[line] = {"value": rounded(v), "type": "yearly", "note": note(line, region["name"], region["name"])}
        capital = {"yukon": "Yukon, Whitehorse", "northwest-territories": "Northwest Territories, Yellowknife",
                   "nunavut": "Nunavut, Iqaluit"}.get(region["id"])
        region_transport = transport[capital] * mbm_uplift if capital in transport else mbm_for(mbm_prov, biggest_size)
        if region_transport:
            costs["transport"] = {
                "value": rounded(region_transport), "type": "yearly",
                "note": {"en": f"Transit pass or a modest car for one person, by city size (Statistics Canada Market Basket Measure, {mbm_year})",
                         "nl": f"Abonnement openbaar vervoer of een bescheiden auto voor één persoon, volgens stadsgrootte (Statistics Canada, {mbm_year})"},
            }
        region["costs"] = costs
        for city in region["cities"]:
            if city["name"] in MBM_CITY and MBM_CITY[city["name"]] in transport:
                t = transport[MBM_CITY[city["name"]]] * mbm_uplift
            else:
                # Big cities without their own MBM region, else smaller centres.
                size = biggest_size if not city.get("estimated") else "population 30,000 to 99,999"
                t = mbm_for(mbm_prov, size)
            if t:
                city["costs"] = {"transport": rounded(t)}
            else:
                city.pop("costs", None)

    region_t = [r["costs"]["transport"]["value"] for r in data["regions"] if "transport" in r["costs"]]
    if region_t:
        data["costs"]["transport"] = {
            "value": round(statistics.median(region_t)), "type": "yearly",
            "note": {"en": f"Transit pass or a modest car for one person (Statistics Canada Market Basket Measure, {mbm_year})",
                     "nl": f"Abonnement openbaar vervoer of een bescheiden auto voor één persoon (Statistics Canada, {mbm_year})"},
        }

    data["sources"] = [s for s in data["sources"] if "Survey of Household Spending" not in s["name"]
                       and "Market Basket" not in s["name"]] + [
        {"name": "Statistics Canada, Survey of Household Spending (tables 11-10-0222, 11-10-0224, 11-10-0233)",
         "url": TABLE_PAGE.format(SHS_TYPE),
         "covers": f"Energy, internet, phone, groceries and insurance for people living alone ({year}), brought to {when_en} prices with the Consumer Price Index (18-10-0004)"},
        {"name": "Statistics Canada, Market Basket Measure (table 11-10-0066)",
         "url": TABLE_PAGE.format(MBM),
         "covers": f"Transport costs by region and city size ({mbm_year})"},
    ]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote costs into {OUT.relative_to(ROOT)}: survey {year}, prices {latest}. Canada: "
          + ", ".join(f"{k} {round(v)}" for k, v in national.items()))
    for region in data["regions"]:
        print(f"  {region['id']}: " + ", ".join(f"{k} {c['value']}" for k, c in region["costs"].items()))


if __name__ == "__main__":
    main()
