"""White Christmases at Helsinki Kaisaniemi: per decade, per 30-year period, longest runs, raw-0 years.

"White" = snow depth on the morning of 24 December at or above a threshold (1, 2, 5 and 10 cm).
Counts start at 1911 (the unbroken run of snow depths); 1892-1910 are shown apart as incomplete.
A year without a snow-depth measurement is counted as "no measurement", never as bare. This only counts: no causes.

    python eval/decade_table.py     # writes evidence/decade-finding-table.json (the .md is written by hand from it)
"""
import datetime as dt
import json
import platform
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THRESHOLDS = [1, 2, 5, 10]
FIRST_UNBROKEN = 1911
PERIODS = [(1931, 1960), (1961, 1990), (1991, 2020)]  # WMO normal periods; 1911-1930 is not one


def snow_by_year(data):
    return {int(y): row["snow_cm"] for y, row in data["years"].items()}


def count(snow, first, last, threshold):
    """White / measured / no-measurement counts and the white years for first..last (only years FMI has)."""
    years = [y for y in range(first, last + 1) if y in snow]
    measured = [y for y in years if snow[y] is not None]
    white = [y for y in measured if snow[y] >= threshold]
    return {"from": first, "to": last, "measured": len(measured), "white": len(white), "white_years": white,
            "no_measurement": len(years) - len(measured)}


def longest_runs(snow, last, threshold, want_white):
    """Longest runs of consecutive white (or bare) Christmas Eves from 1911; every run of the longest length."""
    runs, start = [], None
    for y in range(FIRST_UNBROKEN, last + 2):
        hit = y <= last and (snow[y] >= threshold) == want_white
        if hit and start is None:
            start = y
        if not hit and start is not None:
            runs.append((start, y - 1))
            start = None
    best = max(b - a + 1 for a, b in runs)
    return {"length": best, "runs": [{"from": a, "to": b} for a, b in runs if b - a + 1 == best]}


def build(data):
    snow = snow_by_year(data)
    last = data["accepted_years"][1]
    out = {"thresholds_cm": THRESHOLDS, "by_threshold": {}}
    for t in THRESHOLDS:
        starts = [FIRST_UNBROKEN] + list(range(1920, last + 1, 10))  # the 1910s are 1911-1919 (9 years)
        decades = [count(snow, s, min(s // 10 * 10 + 9, last), t) for s in starts]
        out["by_threshold"][str(t)] = {
            "decades": decades,
            "incomplete_1892_1910": count(snow, 1892, 1910, t),
            "periods": [count(snow, a, b, t) for a, b in PERIODS],
            "all_1911_to_last": count(snow, FIRST_UNBROKEN, last, t),
            "longest_white_run": longest_runs(snow, last, t, True),
            "longest_bare_run": longest_runs(snow, last, t, False),
        }
    raw_zero = [int(y) for y, row in data["years"].items() if row["raw"].get("snow") in ("0", "0.0")]
    out["raw_zero_years"] = raw_zero
    out["raw_minus_one_years_from_1911"] = sum(1 for y, r in data["years"].items() if int(y) >= FIRST_UNBROKEN and r["raw"].get("snow") in ("-1", "-1.0"))
    # if the raw-0 years (no snow at the station, snow in the open around it) were counted as white at 1 cm
    out["raw_zero_decades"] = sorted({f"{y // 10 * 10}s" for y in raw_zero})
    # The same question for the 30-year periods and the whole record, at 1 cm: the count as it stands, and the
    # count if a reader took the raw-0 years as white. Whether one period is "the lowest" can depend on this.
    at_1cm = out["by_threshold"]["1"]
    def with_raw_zero(block):
        extra = [y for y in raw_zero if block["from"] <= y <= block["to"]]
        return {"from": block["from"], "to": block["to"], "white": block["white"], "raw_zero_years": extra,
                "white_if_raw_zero_counted": block["white"] + len(extra), "measured": block["measured"]}
    out["raw_zero_sensitivity_1cm"] = {"periods": [with_raw_zero(b) for b in at_1cm["periods"]],
                                       "all_1911_to_last": with_raw_zero(at_1cm["all_1911_to_last"])}
    return out


def main():
    data = json.loads((ROOT / "data" / "fmi-dec24.json").read_text(encoding="utf-8"))
    result = {"command": "python eval/decade_table.py", "machine": f"{platform.system()} {platform.release()}, {platform.machine()}",
              "written_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
              "station": data["station"]["name"], "fmisid": data["station"]["fmisid"], "source": data["source"]["name"],
              "data_fetched_at": data["fetched_at"], "accepted_years": data["accepted_years"],
              "definition": "white = snow_cm on the morning of 24 Dec >= threshold; no measurement is never counted as bare"}
    result.update(build(data))
    (ROOT / "evidence" / "decade-finding-table.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8", newline="\n")
    for t in THRESHOLDS:
        block = result["by_threshold"][str(t)]
        print(f"{t} cm: " + ", ".join(f"{d['from']}s {d['white']}/{d['measured']}" for d in block["decades"]))
        print("   periods: " + ", ".join(f"{p['from']}-{p['to']} {p['white']}/{p['measured']}" for p in block["periods"]))
        print(f"   longest white {block['longest_white_run']}  longest bare {block['longest_bare_run']}")
    print("raw 0:", result["raw_zero_years"])


if __name__ == "__main__":
    main()
