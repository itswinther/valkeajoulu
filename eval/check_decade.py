"""Check for verify.sh: recompute the decade table from data/fmi-dec24.json and compare it with the JSON.

Written separately from decade_table.py on purpose (it reads FMI's raw strings, not snow_cm), so one mistake
cannot hide in both. Exit 0 = the table matches; exit 1 = a readable reason on stderr.

    python eval/check_decade.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
data = json.loads((ROOT / "data" / "fmi-dec24.json").read_text(encoding="utf-8"))
table = json.loads((ROOT / "evidence" / "decade-finding-table.json").read_text(encoding="utf-8"))
problems = []

if table["data_fetched_at"] != data["fetched_at"]:
    problems.append(f"table was made from data fetched {table['data_fetched_at']}, the data file says {data['fetched_at']}")

depth = {}  # year -> cm as a number, or None when FMI sent NaN; FMI's -1 and 0 are both "0 cm"
for year, row in data["years"].items():
    text = row["raw"].get("snow")
    value = float(text) if text is not None else float("nan")
    depth[int(year)] = None if value != value else max(value, 0.0)
last = data["accepted_years"][1]
if depth[last] is None or any(depth[y] is None for y in range(data["accepted_years"][0], last + 1)):
    problems.append("accepted_years contains a year without a snow depth")


def tally(first, last_year, cm):
    years = [y for y in range(first, last_year + 1) if y in depth and depth[y] is not None]
    return len(years), [y for y in years if depth[y] >= cm]


def runs(cm, white):
    flags = [(y, depth[y] >= cm) for y in range(1911, last + 1)]
    best, found, current = 0, [], []
    for y, is_white in flags + [(last + 1, not white)]:
        if is_white == white:
            current.append(y)
            continue
        if len(current) > best:
            best, found = len(current), []
        if len(current) == best and current:
            found.append((current[0], current[-1]))
        current = []
    return best, found


for cm in table["thresholds_cm"]:
    block = table["by_threshold"][str(cm)]
    for entry in block["decades"] + block["periods"] + [block["incomplete_1892_1910"], block["all_1911_to_last"]]:
        measured, white = tally(entry["from"], entry["to"], cm)
        if (entry["measured"], entry["white"], entry["white_years"]) != (measured, len(white), white):
            problems.append(f"{cm} cm, {entry['from']}-{entry['to']}: table says {entry['white']} of {entry['measured']}, data says {len(white)} of {measured}")
    for key, white in (("longest_white_run", True), ("longest_bare_run", False)):
        length, found = runs(cm, white)
        said = [(r["from"], r["to"]) for r in block[key]["runs"]]
        if (block[key]["length"], said) != (length, found):
            problems.append(f"{cm} cm {key}: table says {block[key]['length']} {said}, data says {length} {found}")

zeros = sorted(int(y) for y, row in data["years"].items() if row["raw"].get("snow") in ("0", "0.0"))
if zeros != table["raw_zero_years"]:
    problems.append(f"raw-0 years: table says {table['raw_zero_years']}, data says {zeros}")

# FMI's own list of three bare Christmas Eves in a row (https://www.ilmatieteenlaitos.fi/joulunaika) must be what the 1 cm table finds
fmi_runs = [(1928, 1930), (1949, 1951), (2006, 2008), (2015, 2017)]
found = [(r["from"], r["to"]) for r in table["by_threshold"]["1"]["longest_bare_run"]["runs"]]
if found != fmi_runs:
    problems.append(f"FMI names {fmi_runs} as the runs of three bare Christmas Eves; the 1 cm table finds {found}")

if problems:
    print("FAIL: decade table does not match data/fmi-dec24.json", file=sys.stderr)
    for p in problems:
        print("  - " + p, file=sys.stderr)
    sys.exit(1)
print(f"PASS: decade table matches data/fmi-dec24.json (fetched {data['fetched_at']}); 4 thresholds, FMI's four runs of three bare Christmas Eves found")
