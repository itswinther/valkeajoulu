"""Fetch Helsinki Kaisaniemi's 24 December record for every year into data/fmi-dec24.json.

Source: Finnish Meteorological Institute open data (CC BY 4.0), WFS stored query
fmi::observations::weather::daily::simple, called directly (no fmiopendata package: it is GPL).
One request per year, standard library only.

    python pipeline/fetch_fmi.py            # all years, station start .. last finished Christmas
    python pipeline/fetch_fmi.py 1987 1990  # a range, printed only (nothing written)

FMI's conventions, kept in "raw" and converted in the named fields:
  snow  (cm):  -1 = no snow on the ground  -> snow_cm 0;   NaN = no measurement -> null
  rrday (mm):  -1 = no precipitation       -> precip_mm 0; NaN = no measurement -> null
  tday  (°C):  daily mean temperature;                     NaN = no measurement -> null
"""
import datetime as dt
import json
import math
import platform
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

FMISID = 100971  # Helsinki Kaisaniemi, confirmed with fmi::ef::stations on 2026-12-19
STATION_START = 1844  # the station's records begin 1844-07-01
STORED_QUERY = "fmi::observations::weather::daily::simple"
PARAMS = ["snow", "rrday", "tday"]
WFS = "https://opendata.fmi.fi/wfs"
NS = {"wfs": "http://www.opengis.net/wfs/2.0", "BsWfs": "http://xml.fmi.fi/schema/wfs/2.0",
      "gml": "http://www.opengis.net/gml/3.2"}
ROOT = Path(__file__).resolve().parent.parent


def url_for(year: int) -> str:
    day = f"{year}-12-24T00:00:00Z"
    query = {"service": "WFS", "version": "2.0.0", "request": "getFeature", "storedquery_id": STORED_QUERY,
             "fmisid": FMISID, "starttime": day, "endtime": day, "parameters": ",".join(PARAMS)}
    return WFS + "?" + urllib.parse.urlencode(query)


def safe_xml_text(body: bytes, year: int) -> str:
    """FMI's answer as text, refused unless it is plain UTF-8 XML without a document type.

    A DOCTYPE or ENTITY declaration is how XML entity attacks start, and FMI's answers have none. The check
    is made on the decoded text, and only UTF-8 is accepted, so another encoding cannot hide a declaration
    from the check and still reach the parser.
    """
    text = body.decode("utf-8")  # strict: raises on anything that is not UTF-8
    declaration = text[: text.find("?>")].lower() if text.lstrip().startswith("<?xml") else ""
    other_encoding = "encoding=" in declaration and "utf-8" not in declaration
    if "\x00" in text or other_encoding:
        raise RuntimeError(f"{year}: FMI's answer is not plain UTF-8 XML, not parsed")
    if "<!DOCTYPE" in text.upper() or "<!ENTITY" in text.upper():
        raise RuntimeError(f"{year}: unexpected DTD in FMI's answer, not parsed")
    return text


def fetch_year(year: int) -> dict:
    """Return FMI's own strings for the three parameters on 24 Dec of `year` ({} if FMI sent nothing)."""
    request = urllib.request.Request(url_for(year), headers={"User-Agent": "white-christmas-time-machine/0.1"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=60) as response:
                body = response.read(2_000_000)
            tree = ET.ElementTree(ET.fromstring(safe_xml_text(body, year)))
            break
        except Exception as error:  # network hiccup or a 5xx: wait and try again
            if attempt == 3:
                raise RuntimeError(f"{year}: FMI request failed four times: {error}") from error
            time.sleep(2 * (attempt + 1))
    raw = {}
    for element in tree.iterfind(".//BsWfs:BsWfsElement", NS):
        when = element.findtext("BsWfs:Time", namespaces=NS)
        if not when.startswith(f"{year}-12-24"):
            raise RuntimeError(f"{year}: FMI answered for {when}, not for 24 Dec")
        raw[element.findtext("BsWfs:ParameterName", namespaces=NS)] = element.findtext("BsWfs:ParameterValue", namespaces=NS)
    return raw


def number(text: str | None, minus_one_means_zero: bool) -> float | int | None:
    if text is None:
        return None
    value = float(text)
    if math.isnan(value):
        return None
    if minus_one_means_zero and value == -1:
        return 0
    return int(value) if value == int(value) and minus_one_means_zero else value


def convert(raw: dict) -> dict:
    snow = number(raw.get("snow"), True)
    precip = number(raw.get("rrday"), True)
    return {"snow_cm": snow, "precip_mm": None if precip is None else float(precip),
            "tmean_c": number(raw.get("tday"), False), "raw": raw}


def last_finished_christmas() -> int:
    now = dt.datetime.now(dt.timezone.utc)
    # FMI publishes the daily values the next day: count this year's from 25 Dec, 12:00 UTC.
    return now.year if now >= dt.datetime(now.year, 12, 25, 12, tzinfo=dt.timezone.utc) else now.year - 1


def main() -> None:
    if len(sys.argv) == 3:  # a quick look at a range, nothing written
        for year in range(int(sys.argv[1]), int(sys.argv[2]) + 1):
            print(year, convert(fetch_year(year)))
        return

    first, last = STATION_START, last_finished_christmas()
    years = {}
    for year in range(first, last + 1):
        years[str(year)] = convert(fetch_year(year))
        time.sleep(0.25)  # stay far below FMI's limits
        if year % 20 == 0:
            print(f"  fetched up to {year}", flush=True)

    fetched_at = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    # The year box accepts the last unbroken run of snow depths: walk back from the
    # newest year until the first year without a measurement.
    run_start = last
    while run_start > first and years[str(run_start - 1)]["snow_cm"] is not None:
        run_start -= 1
    data = {
        "station": {"fmisid": FMISID, "name": "Helsinki Kaisaniemi", "lat": 60.17523, "lon": 24.94459},
        "source": {"name": "Finnish Meteorological Institute, open data", "licence": "CC BY 4.0",
                   "stored_query": STORED_QUERY, "parameters": PARAMS, "example_url": url_for(1987)},
        "conventions": "snow_cm, precip_mm: FMI's -1 (none) is stored as 0; null = no measurement. raw = FMI's own strings.",
        "fetched_at": fetched_at,
        "accepted_years": [run_start, last],
        "years": years,
    }
    out = ROOT / "data" / "fmi-dec24.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")

    def have(field):
        return [int(y) for y, row in years.items() if row[field] is not None]

    snow, precip, temp = have("snow_cm"), have("precip_mm"), have("tmean_c")
    missing_snow_after_start = [y for y in range(min(snow), last + 1) if y not in snow] if snow else []
    summary = {
        "command": "python pipeline/fetch_fmi.py", "fetched_at": fetched_at,
        "machine": f"{platform.system()} {platform.release()}, {platform.machine()}",
        "station_fmisid": FMISID, "years_requested": [first, last], "requests": last - first + 1,
        "accepted_years": [run_start, last],
        "deepest_snow_cm": max(years[str(y)]["snow_cm"] for y in snow),
        "deepest_snow_year": max(snow, key=lambda y: years[str(y)]["snow_cm"]),
        "first_year_with_snow_depth": min(snow) if snow else None,
        "first_year_with_precipitation": min(precip) if precip else None,
        "first_year_with_mean_temperature": min(temp) if temp else None,
        "years_with_snow_depth": len(snow), "years_with_precipitation": len(precip),
        "years_with_mean_temperature": len(temp),
        "years_without_snow_depth_after_first": missing_snow_after_start,
    }
    (ROOT / "evidence").mkdir(exist_ok=True)
    (ROOT / "evidence" / "fmi-dec24-summary.json").write_text(json.dumps(summary, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
