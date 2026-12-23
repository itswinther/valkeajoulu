"""The counts written in README.md and evidence/*.md, compared with the data they come from.

    python eval/check_numbers.py

Reads the tables of evidence/decade-table.md and evidence/photo-alignment.md row by row, and the counts the README
quotes. Standard library only.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
read = lambda name: (ROOT / name).read_text(encoding="utf-8")
table = json.loads(read("evidence/decade-finding-table.json"))
readme, decades, photos_md = read("README.md"), read("evidence/decade-table.md"), read("evidence/photo-alignment.md")
problems = []


def want(text, where, name):
    if text not in where:
        problems.append(f"{name} does not say {text!r}")


# Snow: every "from-to | white/measured" row of the decade table, at the four thresholds.
limits = [str(cm) for cm in table["thresholds_cm"]]
counted = {}
for cm in limits:
    block = table["by_threshold"][cm]
    for row in block["decades"] + block["periods"] + [block["all_1911_to_last"]]:
        counted.setdefault((row["from"], row["to"]), []).append(f"{row['white']}/{row['measured']}")
seen = {}
for first, last, cells in re.findall(r"^\| \**(\d{4})–(\d{4})\** \|((?: \**\d+/\d+\** \|){4})$", decades, re.M):
    seen[int(first), int(last)] = re.findall(r"\d+/\d+", cells)
if seen != counted:
    problems += [f"decade-table.md, {a}–{b}: {seen.get((a, b))}, the data gives {row}" for (a, b), row in counted.items() if seen.get((a, b)) != row]
    problems += [f"decade-table.md has a row {key} the data does not" for key in seen if key not in counted]
one = table["by_threshold"]["1"]
whole = one["all_1911_to_last"]
want(f"{whole['white']} of {whole['measured']}", readme, "README.md")
for period in one["periods"]:
    want(f"{period['white']} of {period['measured']}", readme, "README.md")
want(", ".join(map(str, table["raw_zero_years"][:-1])) + f" and {table['raw_zero_years'][-1]}", decades, "decade-table.md")

# Photos: the verdict of every camera that was tried, and which of them the page uses.
cameras = json.loads(read("data/photo-cameras.json"))["photos"]
album, weather = json.loads(read("data/museum-photos.json")), json.loads(read("data/fmi-dec24.json"))["years"]
shown = {p["id"] for p in album["photos"]}
verdict = lambda c: "right" if "right" in (c["verdict"], c.get("shifted", {}).get("verdict")) else c["verdict"]
table_rows = dict(re.findall(r"^\| `([0-9a-f]{8})` \|.*\| (right|near|no) \|$", photos_md, re.M))
table_rows |= dict(re.findall(r"^\| \[`([0-9a-f]{8})`\]\(\S+\) \|.*\| (right|near|no) \| [^|]+ \|$", photos_md, re.M))
truth = {i[4:12].lower(): verdict(c) for i, c in cameras.items()}
if table_rows != truth:
    problems += [f"photo-alignment.md has a row {k} the data does not" for k in table_rows if k not in truth]
    problems += [f"photo-alignment.md, {k}: {table_rows.get(k)}, the data gives {v}" for k, v in truth.items() if table_rows.get(k) != v]
right = sum(v == "right" for v in truth.values())
want(f"**{right} of {len(truth)}**", readme, "README.md")
want(f"{right} of {len(truth)} photos are right. The page uses {len(shown)} of them", photos_md, "photo-alignment.md")
want(f"The page has {len(shown)} photos", readme, "README.md")
problems += [f"{i} is on the page, but its place is not right" for i in shown if i not in cameras or verdict(cameras[i]) != "right"]
listed = {i for i in re.findall(r"^\| \[`([0-9a-f]{8})`\]", photos_md, re.M)}
if listed != {i[4:12].lower() for i in cameras.keys() - shown}:
    problems.append("photo-alignment.md: the photos left out are not the ones the page leaves out")

# The years in which the photo's snow and the measured snow disagree (snow_cm of -1 or 0 is no snow at the station).
snow = {p["id"]: p["snow"] == "yes" for p in album["photos"]}
depth = {y: weather[y]["snow_cm"] for y in album["years"]}
other_day = sum(cm is not None and snow[album["years"][y]] != (cm >= 1) for y, cm in depth.items())
want(f"In {other_day} of {len(depth)} years its snow disagrees", readme, "README.md")

# The 3D scene: its size as the page's settings give it.
splat = json.loads(read("data/today.json"))["splat"]
want(f"{splat['splats']:,} are on the page", read("evidence/scan-quality.md"), "scan-quality.md")
want(f"{splat['bytes']:,} bytes", read("evidence/page-speed.md"), "page-speed.md")

if problems:
    print("\n".join(problems))
    sys.exit(1)
print(f"{len(counted)} rows of white Christmases, {len(truth)} photos tried and {len(shown)} shown, the README's counts: all as in the data")
