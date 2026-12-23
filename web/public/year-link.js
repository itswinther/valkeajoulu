// A link straight to a year: /1987, the address Share sends, or /?y=1987. Runs in <head>, before the first paint, as a small classic script
// (the page's policy allows no inline script). On such a link it keeps the glass out of the first paint, so the
// question card never flashes before the bar (style.css: html[data-year-link="wait"]), and it asks for the
// weather file, the year sentences and the era scenes at once, in parallel, instead of after the page's main script.
// The glass can never stay hidden: the main script shows it as soon as it knows the answer or that the data is
// unavailable, and keeps its own give-up timer; if the main script never runs, this file's timer shows the card
// with the page's message for unavailable data (English: the page is English until the main script runs).
(function () {
  var GIVE_UP_MS = 8000; // from the start of navigation
  var UNAVAILABLE = "The weather data is unavailable right now."; // same words as STRINGS.en.dataUnavailable

  var year = "";
  try {
    // Cleaned the way the main script cleans it, so ?y=19871 reads as 1987 there and here. ?y= wins over the path.
    var query = new URLSearchParams(location.search);
    var path = /^\/([0-9]{4})$/.exec(location.pathname);
    year = query.has("y") ? (query.get("y") || "").replace(/[^0-9]/g, "").slice(0, 4) : path ? path[1] : "";
  } catch (e) {
    return;
  }
  if (year.length !== 4) return; // no year, or not four digits: the card, as on any visit

  var root = document.documentElement;
  root.setAttribute("data-year-link", "wait");

  function getJson(url, options) {
    var p = fetch(url, options).then(function (res) {
      if (!res.ok) throw new Error(url + " " + res.status);
      return res.json();
    });
    p.catch(function () {}); // whoever uses it handles the failure; never an unhandled rejection
    return p;
  }

  var link = (window.yearLink = {
    year: year,
    giveUpMs: GIVE_UP_MS,
    fmi: getJson("/data/fmi-dec24.json", { cache: "no-cache" }),
    captions: getJson("/data/captions.json", { cache: "no-cache", credentials: "same-origin" }),
    eras: getJson("/data/eras.json", { cache: "no-cache", credentials: "same-origin" }),
    main: false, // the main script sets this once its own give-up timer is running
    poster: null, // the era's posters, when an era serves the year
  });

  // The era's poster from the first paint: the build lists each era's years and posters in #era-posters (above this
  // script); the first era that serves the year is the one the main script picks. Its posters are asked for at once,
  // and they replace the default scene's in the <picture> as soon as the parser has made it, before anything paints.
  try {
    var table = JSON.parse((document.getElementById("era-posters") || {}).textContent || "[]");
    var y = Number(year);
    for (var i = 0; i < table.length && !link.poster; i++) {
      for (var j = 0; j < table[i].serves.length; j++) {
        if (y >= table[i].serves[j][0] && y <= table[i].serves[j][1]) { link.poster = table[i]; break; }
      }
    }
  } catch (e) {
    link.poster = null;
  }
  if (link.poster && window.MutationObserver) {
    var era = link.poster;
    var tallQuery = "(max-aspect-ratio: 1/1)"; // POSTER_TALL_QUERY in web/src/scenes.js
    var pick = window.matchMedia && window.matchMedia(tallQuery).matches ? era.tall : era.wide;
    var pre = document.createElement("link");
    pre.rel = "preload";
    pre.as = "image";
    pre.href = pick.src;
    pre.setAttribute("fetchpriority", "high");
    document.head.appendChild(pre);
    var swap = function () {
      var picture = document.getElementById("poster");
      var img = picture && picture.querySelector("img");
      if (!img) return false;
      var source = picture.querySelector("source");
      if (source) {
        source.srcset = era.tall.src;
        source.width = era.tall.width;
        source.height = era.tall.height;
      }
      img.src = era.wide.src;
      img.width = era.wide.width;
      img.height = era.wide.height;
      picture.setAttribute("data-era-poster", "");
      return true;
    };
    var watch = new MutationObserver(function () { if (swap()) watch.disconnect(); });
    watch.observe(root, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", function () { watch.disconnect(); swap(); });
  }

  setTimeout(function () {
    if (link.main || root.getAttribute("data-year-link") !== "wait") return;
    var field = document.getElementById("year");
    var message = document.getElementById("message");
    if (field) field.value = year;
    if (message) {
      message.textContent = UNAVAILABLE;
      message.hidden = false;
    }
    root.setAttribute("data-year-link", "shown");
  }, Math.max(0, GIVE_UP_MS - (window.performance ? performance.now() : 0)));
})();
