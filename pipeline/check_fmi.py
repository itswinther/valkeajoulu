"""verify.sh step: data/fmi-dec24.json has the agreed shape, and its published numbers can be recomputed.

Exits 0 or 1 and says what is wrong and what to run. Standard library only, no network.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
problems = []

try:
    data = json.loads((ROOT / "data" / "fmi-dec24.json").read_text(encoding="utf-8"))
    summary = json.loads((ROOT / "evidence" / "fmi-dec24-summary.json").read_text(encoding="utf-8"))
except (OSError, ValueError) as error:
    sys.exit(f"cannot read the FMI files ({error}): run `python pipeline/fetch_fmi.py`")

if data.get("station", {}).get("fmisid") != 100971:
    problems.append("station.fmisid is not 100971 (Helsinki Kaisaniemi)")
if data.get("source", {}).get("licence") != "CC BY 4.0":
    problems.append("source.licence is not CC BY 4.0")

years = data.get("years", {})
numbers = sorted(int(y) for y in years)
if numbers != list(range(numbers[0], numbers[-1] + 1)):
    problems.append("years are not one unbroken run: a missing year must be present with null values")

for year, row in years.items():
    snow, precip, temp, raw = row.get("snow_cm"), row.get("precip_mm"), row.get("tmean_c"), row.get("raw", {})
    if set(row) != {"snow_cm", "precip_mm", "tmean_c", "raw"}:
        problems.append(f"{year}: keys are {sorted(row)}")
    if snow is not None and not (isinstance(snow, (int, float)) and 0 <= snow <= 150):
        problems.append(f"{year}: snow_cm {snow!r} is not a depth between 0 and 150 cm")
    if precip is not None and not (isinstance(precip, (int, float)) and 0 <= precip <= 100):
        problems.append(f"{year}: precip_mm {precip!r} is out of range")
    if temp is not None and not (isinstance(temp, (int, float)) and -45 <= temp <= 15):
        problems.append(f"{year}: tmean_c {temp!r} is out of range for 24 December")
    # A missing measurement must stay missing: FMI's NaN may never have become a 0.
    if raw.get("snow") in (None, "NaN") and snow is not None:
        problems.append(f"{year}: FMI gave no snow depth but snow_cm is {snow!r}")

# Recompute the numbers the page and the write-up quote, from the committed data.
with_snow = [y for y in numbers if years[str(y)]["snow_cm"] is not None]
run_start = numbers[-1]
while str(run_start - 1) in years and years[str(run_start - 1)]["snow_cm"] is not None:
    run_start -= 1
if data.get("accepted_years") != [run_start, numbers[-1]]:
    problems.append(f"accepted_years is {data.get('accepted_years')!r}, the unbroken run of snow depths is {[run_start, numbers[-1]]}")
deepest = max(with_snow, key=lambda y: years[str(y)]["snow_cm"])
recomputed = {
    "accepted_years": [run_start, numbers[-1]],
    "deepest_snow_cm": years[str(deepest)]["snow_cm"],
    "deepest_snow_year": deepest,
    "first_year_with_snow_depth": min(with_snow),
    "years_with_snow_depth": len(with_snow),
    "years_without_snow_depth_after_first": [y for y in range(min(with_snow), numbers[-1] + 1) if y not in with_snow],
    "years_requested": [numbers[0], numbers[-1]],
}
for name, value in recomputed.items():
    if summary.get(name) != value:
        problems.append(f"evidence/fmi-dec24-summary.json says {name} = {summary.get(name)!r}, the data gives {value!r}")

if problems:
    print("\n".join(problems[:20]))
    sys.exit(1)
print(f"{len(numbers)} years {numbers[0]}-{numbers[-1]}, snow depth for {len(with_snow)}, first in {min(with_snow)}")
