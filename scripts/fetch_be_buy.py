"""Fetch what buying a home costs in Belgium and write it into public/data/be.json.

Sale prices: Statbel, "Real estate sales according to the nature of the
property in the deed of sale". Medians of the prices in notarial deeds, per
municipality, for apartments and houses. Statbel publishes the file as open
data at a plain address (no sign-in, no captcha); we use the newest full year.
Where a municipality had too few sales for Statbel to publish a median, we use
its arrondissement's median, labelled as an estimate.

Mortgage rate: the National Bank of Belgium's interest rate statistics (MIR)
on new loans to households for house purchase, rate fixed for more than ten
years, as published on the ECB data portal (series MIR.M.BE.B.A2C.O.R.A.2250.EUR.N).

Usage:
  python3 scripts/fetch_be_buy.py
  python3 scripts/fetch_be_buy.py --zip vastgoed.zip --rate 3.7 --rate-period 2026-10
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "be.json"
SALES_URL = "https://statbel.fgov.be/sites/default/files/files/opendata/immo/vastgoed_2010_9999.zip"
SALES_PAGE = "https://statbel.fgov.be/en/open-data/real-estate-sales-according-nature-property-deed-sale-belgium"
RATE_SERIES = "M.BE.B.A2C.O.R.A.2250.EUR.N"
RATE_URL = f"https://data-api.ecb.europa.eu/service/data/MIR/{RATE_SERIES}?format=csvdata&lastNObservations=1"
RATE_PAGE = f"https://data.ecb.europa.eu/data/datasets/MIR/MIR.{RATE_SERIES}"

# Our home type id -> Statbel's type (Dutch label, which is plain ASCII).
TYPES = {
    "flat": "Appartementen",
    "house": "Alle huizen met 2, 3, 4 of meer gevels (excl. appartementen)",
    "house23": "Huizen met 2 of 3 gevels (gesloten + halfopen bebouwing)",
    "house4": "Huizen met 4 of meer gevels (open bebouwing)",
}
BUY_TYPES = [
    {"id": "flat", "name": {"en": "Apartment", "nl": "Appartement"}},
    {"id": "house", "name": {"en": "House (any)", "nl": "Huis (alle)"}},
    {"id": "house23", "name": {"en": "Terraced or semi-detached house", "nl": "Rijwoning of halfopen huis"}},
    {"id": "house4", "name": {"en": "Detached house", "nl": "Open bebouwing (vrijstaand huis)"}},
]


def fetch(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "livora-data/1.0"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.read()


def read_sales(zip_bytes: bytes) -> list[dict]:
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as z:
        name = next(n for n in z.namelist() if n.lower().endswith((".txt", ".csv")))
        # The French labels are Latin-1; we only use codes and Dutch labels.
        text = z.read(name).decode("latin-1")
    return list(csv.DictReader(io.StringIO(text), delimiter="|"))


def to_int(v: str | None) -> int | None:
    try:
        return round(float(v)) if v not in ("", None) else None
    except ValueError:
        return None


def latest_year(rows: list[dict]) -> str:
    years = {r["CD_YEAR"] for r in rows if r["CD_PERIOD"] == "Y" and r["CD_niveau_refnis"] == "5" and r["MS_P_50_median"]}
    if not years:
        sys.exit("No yearly sale prices in the Statbel file; its format may have changed.")
    return max(years)


def figures(rows: list[dict], year: str) -> dict[tuple[str, str], dict]:
    """(NIS code, type id) -> {price, range, sales} for every level of area."""
    by_label = {v: k for k, v in TYPES.items()}
    out = {}
    for r in rows:
        if r["CD_YEAR"] != year or r["CD_PERIOD"] != "Y":
            continue
        tid = by_label.get(r["CD_TYPE_NL"].strip())
        if not tid:
            continue
        median = to_int(r["MS_P_50_median"])
        sales = to_int(r["MS_TOTAL_TRANSACTIONS"]) or 0
        f = {"sales": sales}
        if median:
            f["price"] = median
            p25, p75 = to_int(r["MS_P_25"]), to_int(r["MS_P_75"])
            if p25 and p75:
                f["range"] = [p25, p75]
        out[(r["CD_REFNIS"], tid)] = f
    return out


def arrondissement_of(nis: str, codes: set[str]) -> str | None:
    """Statbel's arrondissement code for a municipality: first two digits + 000."""
    code = nis[:2] + "000"
    return code if code in codes else None


def fetch_rate() -> tuple[float, str]:
    text = fetch(RATE_URL).decode("utf-8")
    rows = list(csv.DictReader(io.StringIO(text)))
    if not rows:
        sys.exit("No mortgage rate in the ECB/NBB series.")
    last = max(rows, key=lambda r: r["TIME_PERIOD"])
    return round(float(last["OBS_VALUE"]), 2), last["TIME_PERIOD"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", help="local Statbel zip instead of downloading")
    ap.add_argument("--rate", type=float, help="mortgage rate instead of downloading")
    ap.add_argument("--rate-period", default="")
    args = ap.parse_args()

    data = json.loads(OUT.read_text(encoding="utf-8"))
    rows = read_sales(Path(args.zip).read_bytes() if args.zip else fetch(SALES_URL))
    year = latest_year(rows)
    figs = figures(rows, year)
    codes = {nis for nis, _ in figs}

    stats = {"official": 0, "area": 0, "none": 0}
    for region in data["regions"]:
        for city in region["cities"]:
            nis = city.get("nis")
            buy = {}
            for tid in TYPES:
                own = figs.get((nis, tid)) if nis else None
                if own and own.get("price"):
                    buy[tid] = own
                    stats["official"] += 1
                    continue
                arr = arrondissement_of(nis, codes) if nis else None
                wider = figs.get((arr, tid)) if arr else None
                if wider and wider.get("price"):
                    # Too few sales here: the arrondissement's median, our estimate.
                    buy[tid] = {"price": wider["price"], "sales": own["sales"] if own else 0, "estimated": "area"}
                    stats["area"] += 1
                else:
                    stats["none"] += 1
            if buy:
                city["buy"] = buy
            else:
                city.pop("buy", None)

    if args.rate is not None:
        rate, period = args.rate, args.rate_period
    else:
        rate, period = fetch_rate()

    data["buy"] = {
        "year": year,
        "types": BUY_TYPES,
        "rate": {"value": rate, "period": period, "url": RATE_PAGE},
    }
    sources = [s for s in data.get("sources", []) if s.get("url") not in (SALES_PAGE, RATE_PAGE)]
    sources += [
        {"name": "Statbel: real estate sales according to the deed of sale", "url": SALES_PAGE,
         "covers": f"Median sale prices per municipality ({year})"},
        {"name": "National Bank of Belgium: interest rates on new home loans (ECB data portal)", "url": RATE_PAGE,
         "covers": f"Mortgage rate, fixed for over 10 years ({period})"},
    ]
    data["sources"] = sources
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Sale prices {year}: {stats}. Mortgage rate {rate}% ({period}).")


if __name__ == "__main__":
    main()
