"""Update Belgium's energy cost in public/data/be.json from official prices.

Source: Eurostat (open API, no key): the average price households in Belgium
pay per kWh, all taxes and network costs included, for the latest half-year:
  * electricity, nrg_pc_204, consumption band DB (1,000 to 2,499 kWh a year);
  * natural gas, nrg_pc_202, consumption band D2 (20 to 199 GJ a year).
Multiplied by the yearly use of a one-bedroom flat heated with gas. That use
is our assumption (stated in the note), so the line stays labelled "estimate".

Usage: python3 scripts/fetch_be_costs.py
"""

from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "be.json"
API = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/"
ELEC_KWH = 1600   # a year, one-bedroom flat, one person
GAS_KWH = 7000    # a year, gas heating and hot water in a small flat


def latest_price(dataset: str, band: str) -> tuple[float, str]:
    q = f"{dataset}?geo=BE&nrg_cons={band}&tax=I_TAX&currency=EUR&unit=KWH&lastTimePeriod=1&lang=en"
    with urllib.request.urlopen(API + q, timeout=120) as r:
        d = json.load(r)
    values = d.get("value", {})
    times = d["dimension"]["time"]["category"]["index"]
    if not values:
        sys.exit(f"No price in {dataset} for band {band}.")
    period = max(times, key=lambda k: times[k])
    return float(next(iter(values.values()))), period


def nl(price: float) -> str:
    return f"{price:.2f}".replace(".", ",")


def main() -> None:
    elec, period_e = latest_price("nrg_pc_204", "KWH1000-2499")
    gas, period_g = latest_price("nrg_pc_202", "GJ20-199")
    monthly = (elec * ELEC_KWH + gas * GAS_KWH) / 12
    data = json.loads(OUT.read_text(encoding="utf-8"))
    data["costs"]["energy"] = {
        "value": round(monthly),
        "type": "estimate",
        "note": {
            "en": f"Average Belgian household prices ({period_e}: electricity €{elec:.2f}/kWh, gas €{gas:.2f}/kWh, all in) "
                  f"for {ELEC_KWH:,} kWh of power and {GAS_KWH:,} kWh of gas a year, typical for a small flat",
            "nl": f"Gemiddelde Belgische prijzen voor gezinnen ({period_e}: elektriciteit €{nl(elec)}/kWh, gas €{nl(gas)}/kWh, alles inbegrepen) "
                  f"voor {ELEC_KWH:,} kWh stroom en {GAS_KWH:,} kWh gas per jaar, gangbaar voor een klein appartement".replace(f"{ELEC_KWH:,}", f"{ELEC_KWH:,}".replace(",", ".")).replace(f"{GAS_KWH:,}", f"{GAS_KWH:,}".replace(",", ".")),
        },
    }
    data["sources"] = [s for s in data["sources"] if not s["name"].startswith("Eurostat")] + [
        {"name": "Eurostat: electricity and gas prices for household consumers (nrg_pc_204, nrg_pc_202)",
         "url": "https://ec.europa.eu/eurostat/databrowser/view/nrg_pc_204/default/table",
         "covers": f"Energy prices per kWh in Belgium ({period_e})"},
    ]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Energy: electricity €{elec:.4f}/kWh ({period_e}), gas €{gas:.4f}/kWh ({period_g}) -> €{monthly:.0f} a month")


if __name__ == "__main__":
    main()
