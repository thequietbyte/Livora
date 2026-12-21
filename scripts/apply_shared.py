"""Blend the costs visitors chose to share into public/data/{be,ca,kr,ph,ro}.json.

Run after the fetch scripts. The database (Supabase project "livora") only
gives out medians per city and per region, and only where at least 5 people
shared that cost line; see the cost_summary() function there. Visitors share
only the place, whether they live alone or with someone, and the cost lines
they typed; never salary, benefits or savings.

What changes:
  * Cost lines that are still our own estimate take the shared median, for the
    city if it has enough reports, else for its region, labelled "shared".
  * Lines from official statistics, and rent, keep the official figure; the
    shared median is stored beside it and shown as a note.
  * A shared median far from our figure (under a quarter or over four times)
    is ignored as unreliable.

Usage: python3 scripts/apply_shared.py
"""

from __future__ import annotations

import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "public" / "data"
URL = "https://pycoilkxnvhjynqhnnsn.supabase.co/rest/v1/rpc/cost_summary"
KEY = "sb_publishable_QkQftjFD5TtridYnMt2YoQ_ZecL9s4Q"  # public, can only add reports and read medians
FILES = {"BE": "be.json", "CA": "ca.json", "KR": "kr.json", "PH": "ph.json", "RO": "ro.json"}
LINES = ("util", "energy", "internet", "mobile", "food", "transport")


def fetch_summary() -> list[dict]:
    req = urllib.request.Request(URL, data=b"{}", method="POST",
                                 headers={"apikey": KEY, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def plausible(shared: float, ours: float) -> bool:
    return ours <= 0 or 0.25 * ours <= shared <= 4 * ours


def note(reports: int) -> dict:
    return {"en": f"Median of what {reports} people living here shared on Livora",
            "nl": f"Mediaan van wat {reports} mensen die hier wonen deelden op Livora"}


def main() -> None:
    try:
        rows = fetch_summary()
    except Exception as e:  # noqa: BLE001 - the site works fine without shared data
        print(f"Could not read shared costs ({e}); leaving the files as they are.")
        return
    print(f"{len(rows)} shared medians with at least 5 reports.")
    by_place: dict[tuple, dict[str, tuple[float, int]]] = {}
    for r in rows:
        by_place.setdefault((r["country"], r["region_id"], r["city_id"]), {})[r["item"]] = (float(r["median"]), int(r["reports"]))

    for country, name in FILES.items():
        path = DATA / name
        data = json.loads(path.read_text(encoding="utf-8"))
        changed = 0
        for region in data["regions"]:
            region_shared = by_place.get((country, region["id"], None), {})
            region_costs = region.setdefault("costs", {})
            for line in LINES:
                described = region_costs.get(line) or data["costs"][line]
                if line in region_shared and described["type"] in ("estimate", "shared"):
                    median, n = region_shared[line]
                    if plausible(median, data["costs"][line]["value"]):
                        region_costs[line] = {"value": round(median), "type": "shared", "note": note(n)}
                        changed += 1
            if not region_costs:
                region.pop("costs")
            for city in region["cities"]:
                city_shared = by_place.get((country, region["id"], city["id"]), {})
                city.pop("shared", None)
                if not city_shared:
                    continue
                kept = {}
                for item, (median, n) in city_shared.items():
                    ours = city["rent"] if item == "rent" else (city.get("costs", {}).get(item)
                                                               or (region.get("costs", {}).get(item) or data["costs"][item])["value"])
                    if plausible(median, ours):
                        kept[item] = {"median": round(median), "reports": n}
                if kept:
                    city["shared"] = kept
                    changed += 1
        path.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"  {name}: {changed} places or lines updated from shared costs")


if __name__ == "__main__":
    sys.exit(main())
