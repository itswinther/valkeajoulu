// Every string on the page, in English, Finnish and Swedish. The language follows navigator.languages;
// there is no switcher.

const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  sv: ["jan", "feb", "mar", "apr", "maj", "jun", "jul", "aug", "sep", "okt", "nov", "dec"],
};

// "2026-12-21" as a date in words: en "21 December 2026", fi "21.12.2026", sv "21 december 2026".
const FULL_MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  sv: ["januari", "februari", "mars", "april", "maj", "juni", "juli", "augusti", "september", "oktober", "november", "december"],
};
// "21–22 December 2026" when the filming took more than one day of the same month; otherwise the one date.
function daySpan(from, to, l) {
  if (!from || from === to || from.slice(0, 7) !== to.slice(0, 7)) return longDate(to, l);
  return `${Number(from.slice(8))}${l === "fi" ? "." : ""}–${longDate(to, l)}`;
}
function longDate(iso, l) {
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return String(iso);
  return l === "fi" ? `${d}.${m}.${y}` : `${d} ${FULL_MONTHS[l][m - 1]} ${y}`;
}

// A museum record's date, { from: "1962-02-01", to: "1962-02-28" }, in words and never narrower than the record: a day,
// a whole month, a whole year ("1915") or a span of years ("1937–39"). "kind" is for Finnish, which bends the words.
const FI_MONTHS_FROM = ["tammikuulta", "helmikuulta", "maaliskuulta", "huhtikuulta", "toukokuulta", "kesäkuulta", "heinäkuulta", "elokuulta", "syyskuulta", "lokakuulta", "marraskuulta", "joulukuulta"];
export function recordDate({ from, to }, l) {
  const [y1, m1, d1] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  if (from === to) return { kind: "day", text: longDate(from, l) };
  const lastDay = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
  const whole = d1 === 1 && d2 === lastDay;
  if (whole && y1 === y2 && m1 === m2) return { kind: "month", text: `${l === "fi" ? FI_MONTHS_FROM[m1 - 1] : FULL_MONTHS[l][m1 - 1]} ${y1}` };
  if (whole && m1 === 1 && m2 === 12) {
    if (y1 === y2) return { kind: "year", text: String(y1) };
    const sameCentury = Math.floor(y1 / 100) === Math.floor(y2 / 100);
    return { kind: "years", text: `${y1}–${sameCentury ? String(y2).slice(2) : y2}` };
  }
  return { kind: "days", text: `${longDate(from, l)} – ${longDate(to, l)}` };
}
// The headline on the picture. photoOtherDay stands before the credit when the photo shows snow and the year's Christmas
// Eve had none, or the other way round.
const museumPhoto = {
  en: (date) => `Photo ${recordDate(date, "en").text}`,
  fi: (date) => { const d = recordDate(date, "fi"); return `Valokuva ${{ year: "vuodelta ", years: "vuosilta " }[d.kind] || ""}${d.text}`; },
  sv: (date) => `Fotografi från ${recordDate(date, "sv").text}`,
};

// Words for "the 3rd of 9 in a row": as long as the longest streak since 1911 (11 years).
const ordinalEn = (n) => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
const ORDINALS_FI = ["Ensimmäinen", "Toinen", "Kolmas", "Neljäs", "Viides", "Kuudes", "Seitsemäs", "Kahdeksas", "Yhdeksäs", "Kymmenes", "Yhdestoista"];
const OF_FI = { 3: "kolmesta", 4: "neljästä", 5: "viidestä", 6: "kuudesta", 7: "seitsemästä", 8: "kahdeksasta", 9: "yhdeksästä", 10: "kymmenestä", 11: "yhdestätoista" };
const ORDINALS_SV = ["första", "andra", "tredje", "fjärde", "femte", "sjätte", "sjunde", "åttonde", "nionde", "tionde", "elfte"];
const COUNT_SV = { 3: "tre", 4: "fyra", 5: "fem", 6: "sex", 7: "sju", 8: "åtta", 9: "nio", 10: "tio", 11: "elva" };

export const STRINGS = {
  en: {
    title: "White Christmas Time Machine",
    yearTitle: (y) => `Was it a white Christmas in Helsinki in ${y}?`,
    question: "Was it a white Christmas in Helsinki the year you were born?",
    label: "Year you were born",
    show: "Show",
    placeholder: "YYYY",
    change: (y) => `${y}, change the year`,
    date: (y) => `24 ${MONTHS.en[11]} ${y}`,
    snow: (cm) => `${cm} cm of snow`,
    noSnow: "no snow",
    snowAround: "no snow at the station, snow on open ground nearby",
    sceneUnavailable: "The 3D view is not available on this device.",
    sceneLoading: "Loading the view of that year…",
    srcSnow: "Snow on the ground follows FMI's snow depth for the morning of 24 Dec. Falling snow is drawn only when FMI recorded precipitation that day and the daily mean temperature was at or below 0 °C.",
    noSnowMeasurement: "no snow-depth measurement",
    noTempMeasurement: "no temperature measurement",
    source: "Finnish Meteorological Institute, Helsinki Kaisaniemi",
    outOfRange: (y, from, to) => `No record for ${y}. The data covers ${from}–${to}.`,
    notAYear: (from, to) => `Type a four-digit year between ${from} and ${to}.`,
    dataUnavailable: "The weather data is unavailable right now.",
    sample: "Sample data for testing, not FMI measurements",
    standin: "Stand-in scene, not Senate Square",
    eraLabel: (names) => `3D reconstruction from a photo by ${names}, Helsinki City Museum`,
    eraLabelNoName: "3D reconstruction from a Helsinki City Museum photo",
    and: "and",
    srcPhoto: (names) => (names ? `Photo: ${names}, Helsinki City Museum` : "Photo: Helsinki City Museum"),
    // The museum photo's date as its record gives it (one year, or a span), and the years its scene is used for.
    photoDate: (date, span, serves) => `Photo from ${date} (museum record), used for the scene of the years ${serves}`,
    // The museum photo shown before the square: its words on the picture, and its date line in Sources.
    museum: "Helsinki City Museum",
    museumPhoto: museumPhoto.en,
    photoOtherDay: "Taken on another day",
    museumPhotoSource: (date, y) => `${museumPhoto.en(date)} (museum record), shown before the 3D view for ${y}, cropped to fit the screen`,
    photoOpen: "Show the photo larger",
    photoClose: "Close",
    hint: "Drag to look around",
    sources: "Sources",
    // The first line in Sources: where the numbers on the card come from (the station line, `source`).
    srcNumbers: (source) => `Weather numbers on the card: ${source}, open data`,
    srcScene: "Stand-in 3D scene",
    // Today's scene: the site's own scan of the square, with no museum photo (data/today.json).
    todayLabel: (iso) => `3D scan of Senate Square, ${longDate(iso, "en")}`,
    srcToday: (iso, from) => `3D scene: Senate Square, filmed for this page on ${daySpan(from, iso, "en")}`,
    srcTone: "The colours of the 3D square are matched to the museum's photo",
    srcCleaned: "Market stalls, people and cars were removed digitally; the paving, the lowest steps and parts of the sky, walls, tree and lamps were filled in",
    srcEraScan: (iso) => `The 3D scene is the scan of ${longDate(iso, "en")}, recoloured from the museum photo`,
    srcSoftware: "Rendering: Spark (World Labs, MIT) on three.js (MIT)",
    srcFonts: "Fonts: Fraunces and Inter, via Fontsource",
    // The extra line of a year with a record or a streak (year-note.js).
    note: {
      deepest: ({ from, to }) => `The deepest snow of all years ${from}–${to}`,
      onlyMore: ({ year }) => `Only ${year} had more snow`,
      deepestSince: ({ year }) => `The most snow since ${year}`,
      warmest: ({ from, to }) => `The warmest Christmas Eve of ${from}–${to}`,
      coldestSince: ({ year }) => `The coldest since ${year}`,
      fellLater: () => "Precipitation that day, but bare ground in the morning",
      run: ({ place, length, first, last, white }) => `The ${place === 1 ? "first" : place === length ? "last" : ordinalEn(place)} of ${length} ${white ? "white" : "bare"} ones in a row, ${first}–${last}`,
    },
    srcNote: "The extra line in some years (a record or a streak) is worked out by code from the same FMI measurements since 1911; its wording was written with AI.",
    captionLabel: "Written by AI from FMI's measurements",
    srcCaptions: "The sentence under each year is written by an AI model from FMI's numbers for Kaisaniemi, and code checks each one against those numbers. FMI's figure does not say whether it was rain or snow: the sentence infers it from the day's mean temperature (below 0 °C snow, above +2 °C rain, in between precipitation).",
    srcLog: "This page counts which years are looked up. It stores the year and the time, never who asked: no cookies, no IP address.",
    licence: "licence",
    mean: (temp) => `mean ${temp}`,
    answer: { yes: "Yes, a white Christmas Eve", no: "No, bare ground", around: "Not at the station, but around it" },
    rule: "White = at least 1 cm of snow, morning of 24 Dec",
    srcRule: "The answer follows one rule: a Christmas Eve counts as white when FMI measured a snow depth of at least 1 cm at Helsinki Kaisaniemi on the morning of 24 December. When FMI recorded no snow at the station but snow on the open ground around it, the page answers neither yes nor no; when there is no measurement, it gives no answer. The temperature is the day's mean.",
    share: "Share this year",
    shareText: (y, snow, verdict) => `${verdict === "yes" ? `Christmas Eve ${y} was white in Helsinki: ${snow}.` : `Helsinki on Christmas Eve ${y}: ${snow}.`} What about your year?`,
    copied: "Link copied",
  },
  fi: {
    title: "Valkean joulun aikakone",
    yearTitle: (y) => `Oliko Helsingissä valkea joulu vuonna ${y}?`,
    question: "Oliko Helsingissä valkea joulu sinä vuonna, kun synnyit?",
    label: "Syntymävuotesi",
    show: "Näytä",
    placeholder: "VVVV",
    change: (y) => `${y}, vaihda vuosi`,
    date: (y) => `24.12.${y}`,
    snow: (cm) => `${cm} cm lunta`,
    noSnow: "ei lunta",
    snowAround: "asemalla ei lunta, ympäristössä aukealla lunta",
    sceneUnavailable: "3D-näkymä ei ole käytettävissä tällä laitteella.",
    sceneLoading: "Ladataan sen vuoden näkymää…",
    srcSnow: "Maassa oleva lumi seuraa Ilmatieteen laitoksen lumensyvyyttä 24.12. aamulla. Lumisade piirretään vain, kun Ilmatieteen laitos kirjasi sinä päivänä sadetta ja vuorokauden keskilämpötila oli 0 °C tai alle.",
    noSnowMeasurement: "ei lumensyvyyden mittausta",
    noTempMeasurement: "ei lämpötilan mittausta",
    source: "Ilmatieteen laitos, Helsinki Kaisaniemi",
    outOfRange: (y, from, to) => `Vuodelta ${y} ei ole tietoja. Aineisto kattaa vuodet ${from}–${to}.`,
    notAYear: (from, to) => `Kirjoita nelinumeroinen vuosi väliltä ${from}–${to}.`,
    dataUnavailable: "Säätiedot eivät ole juuri nyt saatavilla.",
    sample: "Testiaineisto, ei Ilmatieteen laitoksen mittauksia",
    standin: "Sijaisnäkymä, ei Senaatintori",
    eraLabel: (names) => `3D-rekonstruktio valokuvasta, kuvaaja ${names}, Helsingin kaupunginmuseo`,
    eraLabelNoName: "3D-rekonstruktio Helsingin kaupunginmuseon valokuvasta",
    and: "ja",
    srcPhoto: (names) => (names ? `Valokuva: ${names}, Helsingin kaupunginmuseo` : "Valokuva: Helsingin kaupunginmuseo"),
    photoDate: (date, span, serves) => `Valokuva ${span ? "vuosilta" : "vuodelta"} ${date} (museon luettelotieto), käytetty vuosien ${serves} näkymässä`,
    museum: "Helsingin kaupunginmuseo",
    museumPhoto: museumPhoto.fi,
    photoOtherDay: "Otettu toisena päivänä",
    museumPhotoSource: (date, y) => `${museumPhoto.fi(date)} (museon luettelotieto), näytetään ennen vuoden ${y} 3D-näkymää, rajattu näytön mukaan`,
    photoOpen: "Näytä valokuva suurempana",
    photoClose: "Sulje",
    hint: "Katsele ympärillesi vetämällä",
    sources: "Lähteet",
    srcNumbers: (source) => `Kortin säätiedot: ${source}, avoin data`,
    srcScene: "Korvaava 3D-näkymä",
    todayLabel: (iso) => `Senaatintorin 3D-skannaus ${longDate(iso, "fi")}`,
    srcToday: (iso, from) => `3D-näkymä: Senaatintori, kuvattu tätä sivua varten ${daySpan(from, iso, "fi")}`,
    srcTone: "3D-torin värit on sovitettu museon valokuvan sävyihin",
    srcCleaned: "Myyntikojut, ihmiset ja autot on poistettu digitaalisesti; kiveys, alimmat portaat sekä osia taivaasta, muureista, kuusesta ja lyhdyistä on täydennetty",
    srcEraScan: (iso) => `3D-näkymä on ${longDate(iso, "fi")} tehty skannaus, väritetty museon valokuvan mukaan`,
    srcSoftware: "Piirto: Spark (World Labs, MIT) ja three.js (MIT)",
    srcFonts: "Fontit: Fraunces ja Inter, Fontsourcen kautta",
    note: {
      deepest: ({ from, to }) => `Vuosien ${from}–${to} paksuin lumipeite`,
      onlyMore: ({ year }) => `Vain vuonna ${year} oli enemmän lunta`,
      deepestSince: ({ year }) => `Eniten lunta vuoden ${year} jälkeen`,
      warmest: ({ from, to }) => `Vuosien ${from}–${to} lämpimin jouluaatto`,
      coldestSince: ({ year }) => `Kylmin jouluaatto vuoden ${year} jälkeen`,
      fellLater: () => "Sinä päivänä satoi, mutta aamulla maa oli paljas",
      run: ({ place, length, first, last, white }) => `${place === length ? "Viimeinen" : ORDINALS_FI[place - 1]} ${OF_FI[length]} peräkkäisestä ${white ? "valkeasta" : "mustasta"}, ${first}–${last}`,
    },
    srcNote: "Joidenkin vuosien lisärivin (ennätys tai peräkkäiset vuodet) ohjelma laskee samoista Ilmatieteen laitoksen mittauksista vuodesta 1911 alkaen; sanamuodot on kirjoitettu tekoälyn avulla.",
    captionLabel: "Tekoälyn kirjoittama Ilmatieteen laitoksen mittauksista",
    srcCaptions: "Vuoden alla olevan lauseen on kirjoittanut tekoälymalli Ilmatieteen laitoksen Kaisaniemen luvuista, ja ohjelma tarkistaa jokaisen lauseen näitä lukuja vasten. Sateen laatua Ilmatieteen laitoksen luku ei kerro: lause päättelee sen vuorokauden keskilämpötilasta (alle 0 °C lunta, yli +2 °C vettä, siltä väliltä sadetta).",
    srcLog: "Sivu laskee, mitä vuosia katsotaan. Tallennamme vuoden ja ajan, emme sitä, kuka kysyi: ei evästeitä, ei IP-osoitetta.",
    licence: "lisenssi",
    mean: (temp) => `keskilämpötila ${temp}`,
    answer: { yes: "Kyllä, valkea jouluaatto", no: "Ei, musta jouluaatto", around: "Asemalla ei, ympärillä kyllä" },
    rule: "Valkea = vähintään 1 cm lunta 24.12. aamulla",
    srcRule: "Vastaus seuraa yhtä sääntöä: jouluaatto on valkea, kun Ilmatieteen laitos mittasi Helsingin Kaisaniemessä 24.12. aamulla vähintään 1 cm lumensyvyyden. Kun asemalla ei ollut lunta mutta ympäröivällä aukealla oli, sivu ei vastaa kyllä eikä ei; kun mittausta ei ole, sivu ei vastaa. Lämpötila on vuorokauden keskilämpötila.",
    share: "Jaa tämä vuosi",
    shareText: (y, snow, verdict) => `${verdict === "yes" ? `Jouluaatto ${y} oli Helsingissä valkea: ${snow}.` : `Jouluaatto ${y} Helsingissä: ${snow}.`} Entä sinun vuotesi?`,
    copied: "Linkki kopioitu",
  },
  sv: {
    title: "Vita julens tidsmaskin",
    yearTitle: (y) => `Var det en vit jul i Helsingfors ${y}?`,
    question: "Var det en vit jul i Helsingfors året du föddes?",
    label: "Året du föddes",
    show: "Visa",
    placeholder: "ÅÅÅÅ",
    change: (y) => `${y}, byt år`,
    date: (y) => `24 ${MONTHS.sv[11]} ${y}`,
    snow: (cm) => `${cm} cm snö`,
    noSnow: "ingen snö",
    snowAround: "ingen snö vid stationen, snö på öppen mark intill",
    sceneUnavailable: "3D-vyn är inte tillgänglig på den här enheten.",
    sceneLoading: "Laddar vyn för det året…",
    srcSnow: "Snön på marken följer Meteorologiska institutets snödjup på morgonen den 24 december. Fallande snö visas bara när institutet registrerade nederbörd den dagen och dygnets medeltemperatur var 0 °C eller lägre.",
    noSnowMeasurement: "ingen mätning av snödjup",
    noTempMeasurement: "ingen temperaturmätning",
    source: "Meteorologiska institutet, Helsingfors Kajsaniemi",
    outOfRange: (y, from, to) => `Inga uppgifter för ${y}. Uppgifterna täcker åren ${from}–${to}.`,
    notAYear: (from, to) => `Skriv ett fyrsiffrigt år mellan ${from} och ${to}.`,
    dataUnavailable: "Väderdatan är inte tillgänglig just nu.",
    sample: "Testdata, inte Meteorologiska institutets mätningar",
    standin: "Ersättningsscen, inte Senatstorget",
    eraLabel: (names) => `3D-rekonstruktion från ett fotografi av ${names}, Helsingfors stadsmuseum`,
    eraLabelNoName: "3D-rekonstruktion från ett fotografi ur Helsingfors stadsmuseum",
    and: "och",
    srcPhoto: (names) => (names ? `Fotografi: ${names}, Helsingfors stadsmuseum` : "Fotografi: Helsingfors stadsmuseum"),
    photoDate: (date, span, serves) => `Fotografi från ${date} (museets uppgift), används för scenen för åren ${serves}`,
    museum: "Helsingfors stadsmuseum",
    museumPhoto: museumPhoto.sv,
    photoOtherDay: "Taget en annan dag",
    museumPhotoSource: (date, y) => `${museumPhoto.sv(date)} (museets uppgift), visas före 3D-vyn för ${y}, beskuret efter skärmen`,
    photoOpen: "Visa fotografiet större",
    photoClose: "Stäng",
    hint: "Dra för att se dig omkring",
    sources: "Källor",
    srcNumbers: (source) => `Väderuppgifterna på kortet: ${source}, öppna data`,
    srcScene: "Ersättande 3D-scen",
    todayLabel: (iso) => `3D-skanning av Senatstorget, ${longDate(iso, "sv")}`,
    srcToday: (iso, from) => `3D-scen: Senatstorget, filmat för den här sidan den ${daySpan(from, iso, "sv")}`,
    srcTone: "3D-torgets färger har anpassats till museets fotografi",
    srcCleaned: "Marknadsstånd, människor och bilar har tagits bort digitalt; stenläggningen, de nedersta trappstegen och delar av himlen, murarna, granen och lyktorna har fyllts i",
    srcEraScan: (iso) => `3D-scenen är skanningen från ${longDate(iso, "sv")}, omfärgad efter museets fotografi`,
    srcSoftware: "Rendering: Spark (World Labs, MIT) på three.js (MIT)",
    srcFonts: "Typsnitt: Fraunces och Inter, via Fontsource",
    note: {
      deepest: ({ from, to }) => `Det djupaste snötäcket ${from}–${to}`,
      onlyMore: ({ year }) => `Bara ${year} hade mer snö`,
      deepestSince: ({ year }) => `Mest snö sedan ${year}`,
      warmest: ({ from, to }) => `Den varmaste julaftonen ${from}–${to}`,
      coldestSince: ({ year }) => `Den kallaste sedan ${year}`,
      fellLater: () => "Det kom nederbörd den dagen, men marken var bar på morgonen",
      run: ({ place, length, first, last, white }) => `Den ${place === length ? "sista" : ORDINALS_SV[place - 1]} av ${COUNT_SV[length]} ${white ? "vita" : "svarta"} i rad, ${first}–${last}`,
    },
    srcNote: "Den extra raden för vissa år (ett rekord eller flera år i rad) räknas ut av kod från samma mätningar av Meteorologiska institutet sedan 1911; formuleringarna är skrivna med hjälp av AI.",
    captionLabel: "Skriven av AI utifrån Meteorologiska institutets mätningar",
    srcCaptions: "Meningen under varje år är skriven av en AI-modell utifrån Meteorologiska institutets siffror för Kajsaniemi, och kod kontrollerar varje mening mot siffrorna. Meteorologiska institutets siffra säger inte om det var regn eller snö: meningen härleder det ur dygnets medeltemperatur (under 0 °C snö, över +2 °C regn, däremellan nederbörd).",
    srcLog: "Sidan räknar vilka år som slås upp. Vi sparar året och tiden, aldrig vem som frågade: inga kakor, ingen IP-adress.",
    licence: "licens",
    mean: (temp) => `dygnets medeltemperatur ${temp}`,
    answer: { yes: "Ja, en vit julafton", no: "Nej, en svart julafton", around: "Inte vid stationen, men runt omkring" },
    rule: "Vit = minst 1 cm snö på morgonen den 24 dec",
    srcRule: "Svaret följer en regel: en julafton räknas som vit när Meteorologiska institutet mätte ett snödjup på minst 1 cm vid Helsingfors Kajsaniemi på morgonen den 24 december. När institutet registrerade ingen snö vid stationen men snö på öppen mark intill svarar sidan varken ja eller nej; när mätning saknas ger sidan inget svar. Temperaturen är dygnets medeltemperatur.",
    share: "Dela det här året",
    shareText: (y, snow, verdict) => `${verdict === "yes" ? `Julaftonen ${y} var vit i Helsingfors: ${snow}.` : `Julaftonen ${y} i Helsingfors: ${snow}.`} Hur var det ditt år?`,
    copied: "Länken kopierad",
  },
};

export function pickLanguage(languages = navigator.languages || [navigator.language || "en"]) {
  for (const tag of languages) {
    const base = String(tag).toLowerCase().split("-")[0];
    if (base in STRINGS) return base;
  }
  return "en";
}

export const lang = pickLanguage();
export const t = STRINGS[lang];
