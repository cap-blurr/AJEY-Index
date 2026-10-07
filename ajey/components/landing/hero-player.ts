/**
 * The hero intro, played without React or GSAP so it never waits for the bundle. hero.tsx inlines it
 * right after the hero's markup, so it runs while the HTML is parsed, before the first paint.
 *
 * Desktop: the ▶ PLAY cover stays up and scrolling through the hero's pin plays the intro in step with
 * the scroll; past the pin the photo zooms and the copy drifts out, as before. Scrolling back rewinds.
 * Phones: the intro plays once the photo has loaded, 1.5x faster. Reduced motion: nothing runs, the
 * boot script never added .motion-ok, so the page shows its final state.
 *
 * Web Animations keep transform and opacity on the compositor. The choreography mirrors the GSAP
 * timeline it replaces (positions in seconds at desktop speed); GSAP's eases are sampled into linear().
 * Classes on <html>: motion-started (the player owns the intro; cancels the 3s CSS fallback),
 * hero-open (the intro has begun, so the covered photo is painted), hero-uncovered (cover fully faded),
 * hero-played (phones: the intro finished and the final state is plain CSS).
 *
 * Self-contained on purpose: it is stringified with Function#toString, so no imports or outer names.
 */
function heroPlayer() {
  const html = document.documentElement;
  const section = document.getElementById("top");
  const wrapper = section && section.parentElement;
  if (!section || !wrapper || !html.classList.contains("motion-ok") || typeof section.animate !== "function") return;
  const hero: HTMLElement = section;
  const pin: HTMLElement = wrapper;
  html.classList.add("motion-started");

  const one = function (sel: string) {
    return hero.querySelector(sel) as HTMLElement | null;
  };
  const all = function (sel: string) {
    return Array.prototype.slice.call(hero.querySelectorAll(sel)) as HTMLElement[];
  };
  const linear =
    typeof CSS !== "undefined" && CSS.supports && CSS.supports("animation-timing-function", "linear(0, 1)");
  const ease = function (fn: (p: number) => number, fallback: string) {
    if (!linear) return fallback;
    const points = [];
    for (let i = 0; i <= 30; i++) points.push(Math.round(fn(i / 30) * 10000) / 10000);
    return "linear(" + points.join(", ") + ")";
  };
  const back = function (overshoot: number) {
    return function (p: number) {
      p -= 1;
      return p * p * ((overshoot + 1) * p + overshoot) + 1;
    };
  };
  const OUT2 = ease(function (p) {
    return 1 - Math.pow(1 - p, 3);
  }, "cubic-bezier(0.215, 0.61, 0.355, 1)");
  const OUT3 = ease(function (p) {
    return 1 - Math.pow(1 - p, 4);
  }, "cubic-bezier(0.165, 0.84, 0.44, 1)");
  const BACK2 = ease(back(2), "cubic-bezier(0.34, 1.6, 0.64, 1)");
  const BACK3 = ease(back(3), "cubic-bezier(0.34, 1.9, 0.6, 1)");
  const INOUT1 = "cubic-bezier(0.455, 0.03, 0.515, 0.955)";
  const HIDE = { opacity: 0, visibility: "hidden" };
  const SHOW = { opacity: 1, visibility: "visible" };
  const INTRO = 1550; // ms at desktop speed: the ticker, last in, lands at 1.1s + 0.45s

  const img = one("img") as HTMLImageElement | null;
  const desktop = window.matchMedia("(min-width: 900px)");
  let anims: Animation[] = [];
  let exits: Animation[] = [];
  let mode = "";

  /** speed: 1 on desktop, 1.5 on phones (the old timeline's timeScale). */
  function build(speed: number) {
    const list: Animation[] = [];
    const at = function (el: HTMLElement | null, frames: Keyframe[], start: number, duration: number, easing: string) {
      if (!el) return;
      list.push(el.animate(frames, { delay: (start * 1000) / speed, duration: (duration * 1000) / speed, easing: easing, fill: "both" }));
    };
    at(one("[data-zoom]"), [{ transform: "scale(1.08)" }, { transform: "none" }], 0, 1.5, OUT2);
    at(one("[data-cover]"), [{ opacity: 1, visibility: "visible" }, HIDE], 0.15, 0.25, OUT3);
    at(one("[data-split]"), [{ visibility: "hidden" }, { visibility: "visible" }], 0.35, 0, "linear");
    all("[data-char]").forEach(function (el, i) {
      at(el, [HIDE, SHOW], 0.35 + i * 0.02, 0.45, BACK2);
    });
    at(
      one("[data-flicker]"),
      [
        { opacity: 0, visibility: "visible", easing: INOUT1 },
        { opacity: 1, easing: INOUT1 },
        { opacity: 0.15, easing: INOUT1 },
        { opacity: 1, easing: INOUT1 },
        { opacity: 0.4, easing: INOUT1 },
        { opacity: 1, visibility: "visible" },
      ],
      0.75,
      0.6,
      "linear",
    );
    all("[data-tag]").forEach(function (el, i) {
      at(el, [{ opacity: 0, visibility: "hidden", scale: "0.6" }, { opacity: 1, visibility: "visible", scale: "1" }], 0.85 + i * 0.1, 0.35, BACK3);
    });
    all("[data-rise]").forEach(function (el, i) {
      at(el, [{ opacity: 0, visibility: "hidden", transform: "translateY(18px)" }, { opacity: 1, visibility: "visible", transform: "none" }], 0.95 + i * 0.08, 0.45, OUT3);
    });
    at(one("[data-ticker]"), [{ opacity: 0, visibility: "hidden", transform: "translateY(100%)" }, { opacity: 1, visibility: "visible", transform: "none" }], 1.1, 0.45, OUT3);
    return list;
  }

  function clear() {
    anims.concat(exits).forEach(function (a) {
      a.cancel();
    });
    anims = [];
    exits = [];
    html.classList.remove("hero-open", "hero-uncovered");
  }

  // Phones: play once the photo is ready (or after 2.5s), then hand the final state to CSS.
  function playOnce() {
    if (mode !== "mobile" || anims.length || html.classList.contains("hero-played")) return;
    html.classList.add("hero-open");
    anims = build(1.5);
    Promise.all(
      anims.map(function (a) {
        return a.finished;
      }),
    ).then(
      function () {
        html.classList.add("hero-played");
        clear();
      },
      function () {},
    );
  }

  // Desktop: the scroll through the pin is the playhead. Measured at the first scroll, not while the page is
  // still parsing: at the top the playhead is 0 anyway, and reading layout now would force an early full layout.
  let pinLength = 0;
  let heroHeight = 1;
  let measured = false;
  function measure() {
    heroHeight = Math.max(hero.offsetHeight, 1);
    pinLength = Math.max(pin.offsetHeight - heroHeight, 1);
    measured = true;
  }
  function scrub() {
    if (mode !== "desktop") return;
    if (!measured) measure();
    const y = window.scrollY - pin.offsetTop;
    const t = Math.min(Math.max(y / pinLength, 0), 1) * INTRO;
    anims.forEach(function (a) {
      a.currentTime = t;
    });
    exits[0].currentTime = Math.min(Math.max((y - pinLength) / heroHeight, 0), 1) * 1000;
    exits[1].currentTime = Math.min(Math.max((y - pinLength) / (heroHeight * 0.55), 0), 1) * 1000;
    html.classList.toggle("hero-open", t > 0);
    html.classList.toggle("hero-uncovered", t >= 400);
  }

  function setMode() {
    const next = desktop.matches ? "desktop" : "mobile";
    if (next === mode || mode === "off") return;
    const first = mode === "";
    clear();
    mode = next;
    if (mode === "desktop") {
      html.classList.remove("hero-played");
      anims = build(1);
      exits = [
        (one("[data-scroll]") as HTMLElement).animate([{ transform: "none" }, { transform: "scale(1.15)" }], { duration: 1000, fill: "both" }),
        (one("[data-copy]") as HTMLElement).animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-25%)", opacity: 0, visibility: "hidden" }], { duration: 1000, fill: "both" }),
      ];
      anims.concat(exits).forEach(function (a) {
        a.pause();
        a.currentTime = 0;
      });
      // A page restored mid-scroll fires a scroll event, which scrubs to the right place.
      if (!first) scrub();
    } else if (first) {
      if (img && img.complete) playOnce();
      else {
        if (img) {
          img.addEventListener("load", playOnce);
          img.addEventListener("error", playOnce);
        }
        setTimeout(playOnce, 2500);
      }
    } else {
      // Narrowed from desktop: the visitor has already met the hero, so show its final state.
      html.classList.add("hero-played");
    }
  }

  setMode();
  if (desktop.addEventListener) desktop.addEventListener("change", setMode);
  // Reduced motion switched on mid-visit: drop the intro and show the final state.
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduce.addEventListener)
    reduce.addEventListener("change", function () {
      if (!reduce.matches) return;
      clear();
      mode = "off";
      html.classList.add("hero-played");
    });
  window.addEventListener("scroll", scrub, { passive: true });
  window.addEventListener("resize", function () {
    measured = false;
    scrub();
  });
  // Lenis calls this from its own scroll callback, so the scrub lands in the same frame as the scroll.
  (window as unknown as { __heroScrub?: () => void }).__heroScrub = scrub;
  // The photo stays unpainted under the cover until the intro begins; decode it now so the first scroll shows it at once.
  if (img && typeof img.decode === "function") {
    const decode = function () {
      img!.decode().catch(function () {});
    };
    if (img.complete) decode();
    else img.addEventListener("load", decode);
  }
}

export const heroPlayerScript = `(${heroPlayer.toString()})()`;
