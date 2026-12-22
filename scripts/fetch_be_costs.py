"""Update Belgium's living costs (not rent) in public/data/be.json.

Food, drinks and eating out, Eurostat (open API, no key): what the country
spends in total per person (national accounts, nama_10_cp18), times how much
more people living alone spend than the average person (household budget
survey), at today's food prices (prc_hicp_minr). Households forget part of
what they buy in the survey, so only the ratio comes from it. The survey's
groceries for people living alone are named in the note.

Transport, water, tenant insurance, waste, internet and phone: published
fares and prices, typed here with their source (December 2026).

Energy, Eurostat: the average price households in Belgium
pay per kWh, all taxes and network costs included, for the latest half-year:
  * electricity, nrg_pc_204, consumption band DB (1,000 to 2,499 kWh a year);
  * natural gas, nrg_pc_202, consumption band D2 (20 to 199 GJ a year).
Multiplied by the yearly use of a one-bedroom flat heated with gas. That use
is our assumption (stated in the note), so the line stays labelled "estimate".

Usage: python3 scripts/fetch_be_costs.py
"""

from __future__ import annotations

import itertools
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


def cells(query: str) -> dict[tuple, float]:
    """{(code of each dimension...): value} of a Eurostat table."""
    with urllib.request.urlopen(API + query + "&lang=en", timeout=120) as r:
        d = json.load(r)
    cats = []
    for dim in d["id"]:
        index = d["dimension"][dim]["category"]["index"]
        cats.append(sorted(index, key=index.get))
    return {codes: float(d["value"][str(i)]) for i, codes in enumerate(itertools.product(*cats)) if str(i) in d["value"]}


FOOD = ("CP01", "CP021", "CP111")  # food, alcoholic drinks, restaurants and cafés


def food() -> tuple[int, int, str, str]:
    """Monthly food, drinks and eating out of a person living alone, the
    groceries in it, the year of the accounts and the month of the prices."""
    spend = {(k[-1], h): v for k, v in cells("hbs_exp_t134?geo=BE&unit=PPS_HH").items() for h in ("A1", "TOTAL") if h in k}
    survey = max(y for y, _ in spend)
    household = next(iter(cells(f"ilc_lvph01?geo=BE&time={survey}").values()))  # people per household
    alone = everyone = home = 0.0
    for item in FOOD:
        share = next(v for k, v in cells(f"hbs_str_t224?geo=BE&coicop={item}&time={survey}").items() if "A1" in k) / 1000
        total = next(iter(cells(f"hbs_str_t211?geo=BE&coicop={item}&time={survey}").values())) / 1000
        alone += spend[survey, "A1"] * share
        everyone += spend[survey, "TOTAL"] * total / household
        if item == "CP01":
            home = spend[survey, "A1"] * share
    ratio = alone / everyone
    ppp = next(iter(cells(f"prc_ppp_ind_1?geo=BE&indic_ppp=PPP_EU27_2020&ppp_cat18=A01&time={survey}").values()))

    totals: dict[str, list[float]] = {}
    for item in FOOD:
        for k, v in cells(f"nama_10_cp18?geo=BE&coicop18={item}&unit=CP_MNAC&lastTimePeriod=3").items():
            totals.setdefault(k[-1], []).append(v)
    people = {k[-1]: v for k, v in cells("demo_pjan?geo=BE&age=TOTAL&sex=T&lastTimePeriod=4").items()}
    year = max(y for y, v in totals.items() if len(v) == len(FOOD) and y in people)
    person = sum(totals[year]) * 1e6 / people[year] / 12

    index = {k[-1]: v for k, v in cells(f"prc_hicp_minr?geo=BE&coicop18=CP01&unit=I25&sinceTimePeriod={survey}-01").items()}
    latest = max(index)

    def since(y: str) -> float:
        months = [v for m, v in index.items() if m.startswith(y)]
        if len(months) != 12:
            raise ValueError(f"no full year of food prices for {y}")
        return index[latest] / (sum(months) / 12)

    if not 1 <= ratio <= 1.8:
        raise ValueError(f"unexpected ratio for people living alone: {ratio:.2f}")
    value = person * ratio * since(year)
    groceries = home * ppp / 12 * since(survey)
    print(f"Food: €{person:.0f} per person in {year} x {ratio:.2f} living alone ({household} people per household), prices {latest} -> €{value:.0f} a month, groceries €{groceries:.0f}")
    return round(value / 5) * 5, round(groceries / 5) * 5, year, latest


# Full fare of a monthly pass for adults (25 to 64), December 2026.
PASSES = {
    "flanders": (62, "De Lijn"),
    "brussels": (56, "STIB/MIVB"),
    "wallonia": (42, "TEC"),
}
AREA = {
    "Antwerp": "flanders", "East Flanders": "flanders", "West Flanders": "flanders", "Flemish Brabant": "flanders",
    "Limburg": "flanders", "Brussels-Capital": "brussels", "Walloon Brabant": "wallonia", "Hainaut": "wallonia",
    "Liège": "wallonia", "Luxembourg": "wallonia", "Namur": "wallonia",
}


def pass_cost(area: str) -> dict:
    fare, operator = PASSES[area]
    return {"value": fare, "type": "estimate", "note": {
        "en": f"A monthly {operator} pass at full price (2026). A yearly pass is cheaper per month",
        "nl": f"Een maandabonnement van {operator} aan volle prijs (2026). Een jaarabonnement is goedkoper per maand"}}


# Water, tenant insurance and waste for one person, euros a year.
INSURANCE = 162  # average of 14 insurers, one-bedroom flat (brandverzekering-simulatie.be, November 2026)
WATER_WASTE = {
    # Water: 35 m3 at 2026 rates. Waste: Limburg.net charges a single 148 in
    # 2026, most other places less; Brussels has no waste tax, only paid bags;
    # Liège 106 and Namur 118 for a single in 2026.
    "flanders": (290, 120),
    "brussels": (245, 25),
    "wallonia": (357, 112),
}


def util_cost(area: str) -> dict:
    water, waste = WATER_WASTE[area]
    return {"value": round((water + waste + INSURANCE) / 12), "type": "estimate", "note": {
        "en": f"For one person a year: about €{water} for water (35 m³), €{INSURANCE} for tenant insurance and €{waste} for waste (tax and bags), at 2026 rates",
        "nl": f"Voor één persoon per jaar: ongeveer €{water} voor water (35 m³), €{INSURANCE} voor de huurdersverzekering en €{waste} voor afval (belasting en zakken), aan tarieven van 2026"}}


def fixed_costs(data: dict) -> None:
    """The lines that come from published fares and prices, not from an API."""
    data["costs"]["util"] = util_cost("flanders")
    data["costs"]["transport"] = pass_cost("flanders")
    data["costs"]["internet"] = {"value": 40, "type": "estimate", "note": {
        "en": "Unlimited internet without TV, 100 Mbps or faster: about €34 to €55 a month at Scarlet, hey!, BASE, edpnet and Mobile Vikings. DIGI is cheaper where available",
        "nl": "Onbeperkt internet zonder tv, 100 Mbps of sneller: ongeveer €34 tot €55 per maand bij Scarlet, hey!, BASE, edpnet en Mobile Vikings. DIGI is goedkoper waar beschikbaar"}}
    data["costs"]["mobile"] = {"value": 20, "type": "estimate", "note": {
        "en": "The average mobile bill is about €24 a month; plans with 15 to 30 GB start at about €5",
        "nl": "De gemiddelde gsm-factuur is ongeveer €24 per maand; abonnementen met 15 tot 30 GB beginnen rond €5"}}
    for region in data["regions"]:
        area = AREA[region["name"]]
        region.setdefault("costs", {}).update(transport=pass_cost(area), util=util_cost(area))
    data["sources"] = [s for s in data["sources"] if s["url"] not in {x["url"] for x in PRICE_SOURCES}] + PRICE_SOURCES


PRICE_SOURCES = [
    {"name": "Water rates in Flanders, Brussels and Wallonia (2026)", "url": "https://callmepower.be/fr/eau/prix",
     "covers": "Water for one person"},
    {"name": "Tenant insurance for a one-bedroom flat, 14 insurers compared", "url": "https://www.brandverzekering-simulatie.be/tabel/appartement-huurder.html",
     "covers": "Tenant insurance"},
    {"name": "Limburg.net waste tax (Lanaken, 2026)", "url": "https://www.lanaken.be/afvalbelasting-limburg-net",
     "covers": "Starting point for our waste estimate"},
    {"name": "Selectra: internet plans in Belgium (December 2026)", "url": "https://selectra.be/nl/telecom/internet/goedkoopste-internet",
     "covers": "Home internet"},
    {"name": "CallMePower: mobile bills and BIPT's price comparison (2026)", "url": "https://callmepower.be/nl/telecom/nieuws/onderzoeken/besparen-op-gsm-factuur-bipt",
     "covers": "Phone"},
    {"name": "De Lijn, STIB/MIVB and TEC fares (2026)", "url": "https://www.delijn.be/nl/content/vervoerbewijzen/abonnementen/omnipas/",
     "covers": "Monthly public transport pass"},
]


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
    try:
        value, home, year, month = food()
        data["costs"]["food"] = {"value": value, "type": "estimate", "note": {
            "en": f"Food, drinks and eating out for one person living alone, from what Belgium spends in total (national accounts {year}, Eurostat), at {month} prices. "
                  f"If you always cook at home, count on about €{home}",
            "nl": f"Eten, drinken en uit eten voor één alleenwonende, op basis van wat heel België uitgeeft (nationale rekeningen {year}, Eurostat), aan prijzen van {month}. "
                  f"Kook je altijd thuis, reken dan op ongeveer €{home}"}}
    except Exception as e:  # keep last run's figure
        print(f"Food failed: {e}", file=sys.stderr)
    fixed_costs(data)
    data["sources"] = [s for s in data["sources"] if not s["name"].startswith("Eurostat")] + [
        {"name": "Eurostat: national accounts, household budget survey and food prices (nama_10_cp18, hbs_exp_t134, prc_hicp_minr)",
         "url": "https://ec.europa.eu/eurostat/databrowser/view/nama_10_cp18/default/table",
         "covers": "Food, drinks and eating out for people living alone"},
        {"name": "Eurostat: electricity and gas prices for household consumers (nrg_pc_204, nrg_pc_202)",
         "url": "https://ec.europa.eu/eurostat/databrowser/view/nrg_pc_204/default/table",
         "covers": f"Energy prices per kWh in Belgium ({period_e})"},
    ]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Energy: electricity €{elec:.4f}/kWh ({period_e}), gas €{gas:.4f}/kWh ({period_g}) -> €{monthly:.0f} a month")


if __name__ == "__main__":
    main()
