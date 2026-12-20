"""Fetch Korean rents and write them into public/data/kr.json.

Source: MOLIT (Ministry of Land, Infrastructure and Transport) real transaction
price system, rt.molit.go.kr, "조건별 자료제공" download page. It is public and
needs no account; a nationwide download may span at most one month, and the
site allows 100 downloads a day.

We take reported rental contracts for the homes a person moving out usually
rents: officetels, villas (연립/다세대) and one-room houses (단독/다가구), with
at most 50 m² of floor area. Only new monthly-rent (월세) contracts count,
from the last six complete months (the most recent month is left out because
contracts may be reported up to 30 days late). Per city or district we take the
median monthly rent and the median deposit. Places with fewer than 10 such
contracts use their province's median, labelled as an estimate.

That mix of small homes is the default home type. Each kind is also kept on
its own per place under "types", along with small apartments (up to 60 m²),
using the same rules. Goshiwon rooms are not in MOLIT's data at all; the site
scales the small-home rent for them by a hand-set ratio, labelled as an
estimate, as it does for any kind a place has too few contracts of.

Usage:
  python3 scripts/fetch_kr.py                  # download from rt.molit.go.kr
  python3 scripts/fetch_kr.py --csv A.csv ...  # use local downloads instead
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import statistics
import sys
import time
import urllib.parse
import urllib.request
import http.cookiejar
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data" / "kr.json"
BASE = "https://rt.molit.go.kr"
PAGE = BASE + "/pt/xls/xls.do?mobileAt="

# Officetel, villa (연립/다세대), detached / multi-household house (단독/다가구).
KINDS = {"D": "officetel", "B": "villa", "C": "house", "A": "apartment"}
# Kinds in the default "small home" mix; apartments are a home type of their own.
SMALL_HOME_KINDS = ("D", "B", "C")
MAX_AREA = 50.0     # m²
MAX_AREA_APARTMENT = 60.0   # m², the common "24-pyeong" small apartment fits

# Home types: (id, kind code or None, English, Dutch, hint EN, hint NL).
# The first, the mix of small homes, is the default.
HOME_TYPES = [
    ("small", None, "Any small home (up to 50 m²)", "Eender welke kleine woning (tot 50 m²)",
     "Officetels, villas and one-room flats together", "Officetels, villa's en eenkamerwoningen samen"),
    ("goshiwon", None, "Goshiwon room", "Goshiwon-kamer",
     "A tiny furnished room, often with shared kitchen; usually no or a small deposit",
     "Een heel kleine gemeubelde kamer, vaak met gedeelde keuken; meestal weinig of geen waarborg"),
    ("officetel", "D", "Officetel", "Officetel",
     "Studio in a mixed office and housing building", "Studio in een gebouw met kantoren en woningen"),
    ("oneroom", "C", "One-room in a house (dagagu)", "Eenkamerwoning in een huis (dagagu)",
     "A studio in a multi-household house", "Een studio in een huis met meerdere wooneenheden"),
    ("villa", "B", "Villa (small flat)", "Villa (klein appartement)",
     "A flat in a low-rise building of up to 4 floors", "Een appartement in een laag gebouw van max. 4 verdiepingen"),
    ("apartment", "A", "Apartment (up to 60 m²)", "Appartement (tot 60 m²)",
     "A flat in a large apartment complex", "Een appartement in een groot appartementscomplex"),
]
# Goshiwon rent compared with the small-home median: around ₩400,000 a month
# in Seoul against a small-home median near ₩650,000 (our estimate).
GOSHIWON_RATIO = 0.6
# Goshiwons ask little or no deposit; ₩500,000 is common.
GOSHIWON_DEPOSIT = 500_000
MIN_CONTRACTS = 10
MONTHS = 6

# Province-level areas: (id, English name). Unknown names are romanized.
SIDO = {
    "서울특별시": ("seoul", "Seoul"),
    "부산광역시": ("busan", "Busan"),
    "대구광역시": ("daegu", "Daegu"),
    "인천광역시": ("incheon", "Incheon"),
    "광주광역시": ("gwangju", "Gwangju"),
    "대전광역시": ("daejeon", "Daejeon"),
    "울산광역시": ("ulsan", "Ulsan"),
    "세종특별자치시": ("sejong", "Sejong"),
    "경기도": ("gyeonggi", "Gyeonggi-do"),
    "강원특별자치도": ("gangwon", "Gangwon"),
    "강원도": ("gangwon", "Gangwon"),
    "충청북도": ("north-chungcheong", "North Chungcheong"),
    "충청남도": ("south-chungcheong", "South Chungcheong"),
    "전북특별자치도": ("north-jeolla", "North Jeolla"),
    "전라북도": ("north-jeolla", "North Jeolla"),
    "전라남도": ("south-jeolla", "South Jeolla"),
    "전남광주통합특별시": ("gwangju-south-jeolla", "Gwangju & South Jeolla"),
    "경상북도": ("north-gyeongsang", "North Gyeongsang"),
    "경상남도": ("south-gyeongsang", "South Gyeongsang"),
    "제주특별자치도": ("jeju", "Jeju"),
}
# Deposit fallback (KRW) for a region without enough contracts of its own.
DEFAULT_DEPOSIT = 5_000_000

# Official romanizations that the simple rules below get wrong.
ROMAN_OVERRIDES = {
    "종로": "Jongno", "동래": "Dongnae", "신라": "Silla", "광명": "Gwangmyeong",
    "중랑": "Jungnang", "남동": "Namdong", "강릉": "Gangneung", "정릉": "Jeongneung",
    "의령": "Uiryeong", "청량": "Cheongnyang", "태릉": "Taereung", "선릉": "Seolleung",
    "칠곡": "Chilgok", "울릉": "Ulleung", "영동": "Yeongdong", "음성": "Eumseong",
    "부평": "Bupyeong", "미추홀": "Michuhol", "옹진": "Ongjin", "광산": "Gwangsan",
    "합천": "Hapcheon", "곡성": "Gokseong", "익산": "Iksan", "목포": "Mokpo",
    "옥천": "Okcheon", "북": "Buk", "중": "Jung", "동": "Dong", "서": "Seo", "남": "Nam",
}

# ---------------------------------------------------------------- romanization
_INITIAL = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"]
_VOWEL = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we",
          "wi", "yu", "eu", "ui", "i"]
# Final consonant sound class: index -> (letters at end / before consonant)
_FINAL = ["", "k", "k", "k", "n", "n", "n", "t", "l", "k", "m", "l", "l", "l", "p", "l", "m", "p", "p",
          "t", "t", "ng", "t", "t", "k", "t", "p", "t"]
# Final consonant carried over before a vowel (ㅇ initial): its initial-form letters.
_FINAL_LIAISON = ["", "g", "kk", "ks", "n", "nj", "nh", "d", "r", "lg", "lm", "lb", "ls", "lt", "lp", "lh",
                  "m", "b", "ps", "s", "ss", "ng", "j", "ch", "k", "t", "p", "h"]


def _syllables(word: str):
    for ch in word:
        code = ord(ch) - 0xAC00
        if 0 <= code < 11172:
            yield code // 588, (code % 588) // 28, code % 28
        else:
            yield None, ch, None


def romanize(word: str) -> str:
    """Revised Romanization of Korean for place names, with the common sound
    changes at syllable boundaries. Good for most names; ROMAN_OVERRIDES covers
    the rest we know of."""
    if word in ROMAN_OVERRIDES:
        return ROMAN_OVERRIDES[word]
    syl = [x for x in _syllables(word)]
    out = []
    for i, (ini, vow, fin) in enumerate(syl):
        if ini is None:
            out.append(vow)
            continue
        prev_fin = syl[i - 1][2] if i and syl[i - 1][0] is not None else 0
        nxt = syl[i + 1][0] if i + 1 < len(syl) else None
        # Initial, as changed by the previous syllable's final.
        if ini == 5:                                   # ㄹ
            init = "l" if prev_fin in (4, 8) else ("n" if prev_fin else "r")
        elif ini == 2 and prev_fin == 8:               # ㄹ + ㄴ -> l-l
            init = "l"
        elif ini == 11 and prev_fin and prev_fin != 21:
            init = _FINAL_LIAISON[prev_fin]            # final carried over a silent ㅇ
        else:
            init = _INITIAL[ini]
        # Final, as changed by the next syllable's initial.
        tail = _FINAL[fin] if fin else ""
        if fin and nxt is not None:
            if nxt == 11 and fin != 21:
                tail = ""                              # carried to the next syllable
            elif nxt in (2, 6, 5):                     # before ㄴ, ㅁ or ㄹ
                if fin == 4 and nxt == 5:
                    tail = "l"
                else:
                    tail = {"k": "ng", "t": "n", "p": "m"}.get(tail, tail)
        out.append(init + _VOWEL[vow] + tail)
    s = "".join(out)
    return s[:1].upper() + s[1:]


def place_name(kor: str) -> str:
    """'수원시' -> 'Suwon', '종로구' -> 'Jongno-gu', '울주군' -> 'Ulju-gun'."""
    stem, suffix = kor[:-1], kor[-1]
    if suffix == "시":
        return romanize(stem)
    return f"{romanize(stem)}-{'gu' if suffix == '구' else 'gun'}"


def slug(s: str) -> str:
    out = "".join(c if c.isalnum() else "-" for c in s.lower())
    while "--" in out:
        out = out.replace("--", "-")
    return out.strip("-")


# -------------------------------------------------------------------- download
def month_ranges(today: date) -> list[tuple[str, str]]:
    """The MONTHS complete months before last month, oldest first."""
    y, m = today.year, today.month
    ranges = []
    for back in range(2, 2 + MONTHS):
        mm, yy = m - back, y
        while mm <= 0:
            mm, yy = mm + 12, yy - 1
        nxt_y, nxt_m = (yy + 1, 1) if mm == 12 else (yy, mm + 1)
        last = (date(nxt_y, nxt_m, 1) - date(yy, mm, 1)).days
        ranges.append((f"{yy}-{mm:02d}-01", f"{yy}-{mm:02d}-{last:02d}"))
    return sorted(ranges)


def download(kinds: dict, ranges: list[tuple[str, str]]) -> list[tuple[str, str]]:
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    opener.addheaders = [("User-Agent", "Mozilla/5.0 (livora-data)"), ("Referer", PAGE)]
    for attempt in range(5):        # the site is sometimes slow to answer from abroad
        try:
            opener.open(PAGE, timeout=90).read()
            break
        except Exception as e:  # noqa: BLE001
            print(f"  opening the download page failed ({e}); retrying")
            time.sleep(30 * (attempt + 1))
    else:
        sys.exit("rt.molit.go.kr did not answer; keeping the old file.")
    files = []
    for kind in kinds:
        for start, end in ranges:
            form = {
                "srhThingNo": kind, "srhDelngSecd": "2", "srhAddrGbn": "1", "srhLfstsSecd": "1",
                "srhSidoCd": "", "srhSggCd": "", "srhEmdCd": "", "srhLoadCd": "", "srhHsmpCd": "",
                "srhArea": "", "srhLrArea": "", "srhFromAmount": "", "srhToAmount": "", "srhNewRonSecd": "",
                "srhFromDt": start, "srhToDt": end, "sidoNm": "", "sggNm": "", "emdNm": "", "loadNm": "",
                "areaNm": "", "hsmpNm": "", "mobileAt": "",
            }
            body = urllib.parse.urlencode(form).encode()
            raw = b""
            for attempt in range(3):
                try:
                    raw = opener.open(BASE + "/pt/xls/ptXlsCSVDown.do", data=body, timeout=600).read()
                    break
                except Exception as e:  # noqa: BLE001 - retry any network error
                    print(f"  {kind} {start}: {e}; retrying")
                    time.sleep(10 * (attempt + 1))
            if not raw:
                sys.exit(f"Could not download {KINDS[kind]} {start[:7]}; keeping the old file.")
            text = raw.decode("cp949", errors="replace")
            print(f"  {KINDS[kind]} {start[:7]}: {len(text.splitlines())} lines")
            files.append((kind, text))
            time.sleep(2)
    return files


def parse(text: str) -> list[dict]:
    """The CSV starts with notes; the table starts at the line beginning "NO"."""
    lines = text.splitlines()
    start = next((i for i, l in enumerate(lines) if l.startswith('"NO"')), None)
    if start is None:
        return []
    return list(csv.DictReader(io.StringIO("\n".join(lines[start:]))))


def to_num(v: str) -> float | None:
    try:
        return float(v.replace(",", "")) if v and v.strip() not in ("-", "") else None
    except ValueError:
        return None


# ---------------------------------------------------------------------- build
def city_of(address: str) -> tuple[str, str] | None:
    """('서울특별시', '종로구') from '서울특별시 종로구 숭인동'; a province's city
    keeps its city level ('경기도 수원시 권선구 고색동' -> '수원시')."""
    parts = address.split()
    if not parts:
        return None
    sido = parts[0]
    if len(parts) < 2 or parts[1][-1] not in "시군구":
        return sido, ""              # e.g. Sejong: no city level
    return sido, parts[1]


def build_regions(rows: list[dict], kinds: tuple[str, ...] = SMALL_HOME_KINDS,
                  max_area: float = MAX_AREA) -> tuple[list[dict], dict]:
    groups: dict[str, dict[str, list[tuple[float, float]]]] = {}
    for r in rows:
        if r.get("_kind", kinds[0]) not in kinds:
            continue
        if r.get("전월세구분") != "월세":
            continue
        if r.get("계약구분", "신규") not in ("신규", ""):
            continue
        area_key = next((k for k in r if k and "면적" in k), None)
        area = to_num(r.get(area_key, "")) if area_key else None
        if area is None or area > max_area:
            continue
        rent, deposit = to_num(r.get("월세금(만원)", "")), to_num(r.get("보증금(만원)", ""))
        if not rent or deposit is None:
            continue
        place = city_of(r.get("시군구", ""))
        if not place:
            continue
        sido, sgg = place
        groups.setdefault(sido, {}).setdefault(sgg, []).append((rent * 10_000, deposit * 10_000))

    stats = {"places": 0, "measured": 0, "filled": 0, "contracts": 0}
    regions = []
    for sido, places in groups.items():
        rid, rname = SIDO.get(sido, (slug(romanize(sido)), romanize(sido)))
        all_rents = [x[0] for v in places.values() for x in v]
        all_deps = [x[1] for v in places.values() for x in v]
        if len(all_rents) < MIN_CONTRACTS:
            print(f"  skipped {sido}: only {len(all_rents)} contracts")
            continue
        fallback = int(round(statistics.median(all_rents), -3))
        region_dep = int(round(statistics.median(all_deps), -5)) if all_deps else DEFAULT_DEPOSIT
        cities = []
        for sgg, deals in places.items():
            name = place_name(sgg) if sgg else rname
            if rid == "gwangju-south-jeolla" and sgg.endswith("구"):
                name = f"Gwangju {name}"      # Gwangju's districts inside the merged special city
            rents = [d[0] for d in deals]
            city = {"id": slug(name), "name": name, "local": sgg or sido, "leases": len(deals)}
            if len(deals) >= MIN_CONTRACTS:
                q = statistics.quantiles(rents, n=4)
                city["rent"] = int(round(statistics.median(rents), -3))
                city["range"] = [int(round(q[0], -3)), int(round(q[2], -3))]
                city["deposit"] = int(round(statistics.median(d[1] for d in deals), -5))
                stats["measured"] += 1
            else:
                city["rent"] = fallback
                city["estimated"] = "few"
                stats["filled"] += 1
            stats["places"] += 1
            stats["contracts"] += len(deals)
            cities.append(city)
        cities.sort(key=lambda c: c["name"])
        regions.append({"id": rid, "name": rname, "deposit": region_dep, "cities": cities})
    order = list(dict.fromkeys(v[0] for v in SIDO.values()))
    regions.sort(key=lambda r: order.index(r["id"]) if r["id"] in order else len(order))
    return regions, stats


def add_home_types(regions: list[dict], rows: list[dict]) -> dict[str, float]:
    """Add each kind's own rent per place under "types"; return each home
    type's national ratio to the small-home rent."""
    by_place = {(r["id"], c["id"]): c for r in regions for c in r["cities"]}
    ratios: dict[str, float] = {"small": 1.0, "goshiwon": GOSHIWON_RATIO}
    for tid, kind, *_ in HOME_TYPES:
        if not kind:
            continue
        kind_regions, _ = build_regions(rows, (kind,), MAX_AREA_APARTMENT if kind == "A" else MAX_AREA)
        pairs = []
        for kr in kind_regions:
            for kc in kr["cities"]:
                city = by_place.get((kr["id"], kc["id"]))
                if not city:
                    continue
                typed = {k: kc[k] for k in ("rent", "range", "leases", "deposit", "estimated") if k in kc}
                city.setdefault("types", {})[tid] = typed
                if "estimated" not in kc and "estimated" not in city:
                    pairs.append(kc["rent"] / city["rent"])
        ratios[tid] = round(statistics.median(pairs), 3) if pairs else 1.0
        print(f"  {tid}: {len(pairs)} places with their own figure, ratio to small homes {ratios[tid]:.2f}")
    return ratios


def home_types(ratios: dict[str, float], first: str, last: str) -> list[dict]:
    out = []
    for tid, kind, en, nl, hint_en, hint_nl in HOME_TYPES:
        h = {"id": tid, "name": {"en": en, "nl": nl}, "hint": {"en": hint_en, "nl": hint_nl}, "ratio": ratios.get(tid, 1.0)}
        if kind:
            h["note"] = {"en": f"Median monthly rent of new leases: {en.lower()}, {first} to {last}",
                         "nl": f"Mediane maandhuur van nieuwe huurcontracten: {nl.lower()}, {first} tot {last}"}
            h["ratioNote"] = {"en": f"Across Korea this costs {ratios.get(tid, 1.0):.2f} times the small-home median",
                              "nl": f"In heel Korea kost dit {ratios.get(tid, 1.0):.2f} keer de mediaan van kleine woningen"}
        else:
            h["deposit"] = GOSHIWON_DEPOSIT
            h["ratioNote"] = {"en": "MOLIT has no goshiwon data; we take about 60% of the small-home median (goshiwon rooms in Seoul go for around ₩400,000)",
                              "nl": "MOLIT heeft geen cijfers over goshiwons; we nemen ongeveer 60% van de mediaan van kleine woningen (een goshiwon-kamer in Seoel kost rond ₩400.000)"}
        out.append(h)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--csv", nargs="*", help="local rt.molit.go.kr CSV downloads")
    args = ap.parse_args()

    ranges = month_ranges(date.today())
    if args.csv:
        # Local files carry no kind: the apartment file has a 주택유형 column.
        files = [("", open(p, encoding="cp949", errors="replace").read()) for p in args.csv]
    else:
        print(f"Downloading {len(KINDS) * len(ranges)} files from rt.molit.go.kr ({ranges[0][0]} to {ranges[-1][1]})")
        files = download(KINDS, ranges)
    rows = []
    for kind, text in files:
        for r in parse(text):
            r["_kind"] = kind or ("A" if r.get("주택유형") == "아파트" else "")
            rows.append(r)
    if not rows:
        sys.exit("No contracts parsed; the download format may have changed.")
    regions, stats = build_regions(rows)
    ratios = add_home_types(regions, rows)
    if len(regions) < 10:
        sys.exit(f"Only {len(regions)} provinces found; something is off, keeping the old file.")

    first, last = ranges[0][0][:7], ranges[-1][0][:7]
    data = json.loads(OUT.read_text(encoding="utf-8"))
    data["regions"] = regions
    data["sample"] = False
    data["updated"] = date.today().isoformat()
    data["rentType"] = "official"
    data["homeTypes"] = home_types(ratios, first, last)
    data["rentNote"] = {
        "en": f"Median monthly rent of new leases for small homes (officetels, villas, one-room houses up to 50 m²), {first} to {last}",
        "nl": f"Mediane maandhuur van nieuwe huurcontracten voor kleine woningen (officetels, villa's, eenkamerwoningen tot 50 m²), {first} tot {last}",
    }
    data["sources"] = [s for s in data.get("sources", []) if not s["name"].startswith("MOLIT")] + [
        {"name": "MOLIT real transaction price system (국토교통부 실거래가 공개시스템)",
         "url": PAGE,
         "covers": f"Reported monthly-rent contracts {first} to {last}: rent and deposit per city or district, by kind of home (officetel, villa, one-room house, apartment)"},
    ]
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {OUT.relative_to(ROOT)}: {len(regions)} provinces, {stats['places']} places "
          f"({stats['measured']} with their own figure, {stats['filled']} using the province median), "
          f"from {stats['contracts']} contracts.")


if __name__ == "__main__":
    main()
