# White Christmas Eves at Helsinki Kaisaniemi

"White" means that the snow depth on the morning of 24 December was at least the number of centimetres at the top of the column. A cell is white years / years measured. The page and the README use 1 cm.

| 30-year period | ≥ 1 cm | ≥ 2 cm | ≥ 5 cm | ≥ 10 cm |
| --- | --- | --- | --- | --- |
| 1931–1960 | 18/30 | 16/30 | 14/30 | 9/30 |
| 1961–1990 | 24/30 | 22/30 | 18/30 | 14/30 |
| 1991–2020 | 16/30 | 12/30 | 10/30 | 7/30 |

| Decade | ≥ 1 cm | ≥ 2 cm | ≥ 5 cm | ≥ 10 cm |
| --- | --- | --- | --- | --- |
| 1911–1919 | 8/9 | 8/9 | 5/9 | 5/9 |
| 1920–1929 | 6/10 | 6/10 | 5/10 | 4/10 |
| 1930–1939 | 6/10 | 5/10 | 4/10 | 4/10 |
| 1940–1949 | 8/10 | 7/10 | 6/10 | 1/10 |
| 1950–1959 | 4/10 | 4/10 | 4/10 | 4/10 |
| 1960–1969 | 9/10 | 8/10 | 7/10 | 4/10 |
| 1970–1979 | 8/10 | 7/10 | 5/10 | 5/10 |
| 1980–1989 | 6/10 | 6/10 | 6/10 | 5/10 |
| 1990–1999 | 7/10 | 4/10 | 2/10 | 2/10 |
| 2000–2009 | 6/10 | 5/10 | 4/10 | 3/10 |
| 2010–2019 | 4/10 | 4/10 | 4/10 | 2/10 |
| 2020–2025 | 3/6 | 3/6 | 1/6 | 1/6 |
| **1911–2025** | **75/115** | **67/115** | **53/115** | **40/115** |

## How to read it

- **Source.** Finnish Meteorological Institute (FMI), open data, station Helsinki Kaisaniemi (100971), CC BY 4.0. The counting is ours; FMI has not published this table.
- **From 1911**, because the snow depths have no gap from that year on.
- **Four years are neither yes nor no.** For 1982, 1985, 1994 and 2000 FMI's value is 0, which it explains as no snow at the station but snow in the open around it ([FMI, in Finnish](https://www.ilmatieteenlaitos.fi/lisatietoa-havaintosuureista)). They are not counted as white. If they were, 1991–2020 would have 18 of 30 at 1 cm, the same as 1931–1960, and the whole record 79 of 115. At 2, 5 and 10 cm nothing would change.
- **1 cm fits FMI's own words.** FMI says that three black Christmas Eves in a row have come four times at Kaisaniemi: 1928–1930, 1949–1951, 2006–2008 and 2015–2017 ([FMI, in Finnish](https://www.ilmatieteenlaitos.fi/joulunaika)). The table finds exactly those four at 1 cm. FMI has also given "two of three" as the usual share of white Christmases there ([press release, 2010, in Finnish](https://www.ilmatieteenlaitos.fi/tiedote/124040)).
- **Which decade comes out lowest depends on the limit.** At 1 cm the 1950s and the 2010s are level.
- **The station changed.** It moved in 1962 and in 1969 and was automated in 2001, and today's snow gauge is accurate to about 1 cm ([FMI, in Finnish](https://space.fmi.fi/MAGN/HN/Kuvat/kaisaniemi.pdf)). The 1 and 2 cm columns are the softer ones.
- It is one reading a year at one station. The table says nothing about causes, and nothing about Finland as a whole.

## Check it

`python eval/check_decade.py` counts again from FMI's raw values and compares with [decade-finding-table.json](decade-finding-table.json), which `python eval/decade_table.py` writes. `python eval/check_numbers.py` compares this page with that file. `python pipeline/fetch_fmi.py` fetches the measurements from FMI again.
