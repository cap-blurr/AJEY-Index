/**
 * The hero intro, played without React or GSAP so it never waits for the bundle. hero.tsx inlines it
 * right after the hero's markup, so it runs while the HTML is parsed, before the first paint.
 *
 * Desktop: the interactive VHS title card stays up over the blurred 4K sunset hero. Scrolling through
 * the 70svh pin scrubs the intro in step with the scroll (scrolling back rewinds), and clicking
 * "Play tape" or the pulsating "Scroll down to play" CTA smoothly eases through the pin into the
 * uncovered hero. Past the pin, the photo zooms and the copy drifts out.
 * Phones: shows the interactive VHS title card; tapping "Play tape", tapping the scroll CTA, or
 * swiping/scrolling opens the tape and plays the entrance at 1.5x speed, then hands final state to CSS.
 * Reduced motion: nothing runs; the boot script never added .motion-ok, so the page shows its final state.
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
  const OUT_EXPO = "cubic-bezier(0.16, 1, 0.3, 1)";
  const OUT_QUART = "cubic-bezier(0.25, 1, 0.5, 1)";
  const INOUT1 = "cubic-bezier(0.455, 0.03, 0.515, 0.955)";
  const INTRO = 1400; // ms at desktop speed

  const cover = one("[data-cover]");
  const copyBox = one("[data-copy]");
  const desktop = window.matchMedia("(min-width: 900px)");
  let anims: Animation[] = [];
  let exits: Animation[] = [];
  let mode = "";
  let scrollAnim = 0;

  function syncA11y(uncovered: boolean) {
    if (cover) {
      if (uncovered) cover.setAttribute("aria-hidden", "true");
      else cover.removeAttribute("aria-hidden");
    }
    if (copyBox) {
      if (uncovered) {
        copyBox.removeAttribute("aria-hidden");
        copyBox.removeAttribute("inert");
      } else {
        copyBox.setAttribute("aria-hidden", "true");
        copyBox.setAttribute("inert", "");
      }
    }
  }

  /** speed: 1 on desktop, 1.5 on phones. */
  function build(speed: number) {
    const list: Animation[] = [];
    const at = function (el: HTMLElement | null, frames: Keyframe[], delayMs: number, durationMs: number, easing: string) {
      if (!el) return;
      list.push(el.animate(frames, { delay: delayMs / speed, duration: durationMs / speed, easing: easing, fill: "both" }));
    };
    at(one("[data-zoom]"), [{ transform: "scale(1.08)" }, { transform: "scale(1)" }], 0, 1350, OUT_EXPO);
    at(
      cover,
      [
        { opacity: 1, transform: "scale(1)", visibility: "visible" },
        { opacity: 0, transform: "scale(1.03)", visibility: "hidden" },
      ],
      40,
      320,
      OUT_EXPO,
    );
    at(one("[data-split]"), [{ visibility: "hidden" }, { visibility: "visible" }], 260, 0, "linear");
    all("[data-char]").forEach(function (el, i) {
      at(
        el,
        [
          { opacity: 0, visibility: "hidden", transform: "translateY(10px)" },
          { opacity: 1, visibility: "visible", transform: "translateY(0)" },
        ],
        260 + i * 18,
        380,
        OUT_EXPO,
      );
    });
    at(
      one("[data-flicker]"),
      [
        { opacity: 0, visibility: "visible", easing: INOUT1 },
        { opacity: 1, easing: INOUT1 },
        { opacity: 0.2, easing: INOUT1 },
        { opacity: 1, easing: INOUT1 },
        { opacity: 0.45, easing: INOUT1 },
        { opacity: 1, visibility: "visible" },
      ],
      620,
      520,
      "linear",
    );
    all("[data-tag]").forEach(function (el, i) {
      at(
        el,
        [
          { opacity: 0, visibility: "hidden", transform: "scale(0.86) translateY(6px)" },
          { opacity: 1, visibility: "visible", transform: "scale(1) translateY(0)" },
        ],
        700 + i * 95,
        340,
        OUT_QUART,
      );
    });
    all("[data-rise]").forEach(function (el, i) {
      at(
        el,
        [
          { opacity: 0, visibility: "hidden", transform: "translateY(18px)" },
          { opacity: 1, visibility: "visible", transform: "translateY(0)" },
        ],
        780 + i * 85,
        420,
        OUT_EXPO,
      );
    });
    at(
      one("[data-ticker]"),
      [
        { opacity: 0, visibility: "hidden", transform: "translateY(100%)" },
        { opacity: 1, visibility: "visible", transform: "translateY(0)" },
      ],
      960,
      420,
      OUT_EXPO,
    );
    return list;
  }

  function stopAutoScroll() {
    if (scrollAnim) {
      cancelAnimationFrame(scrollAnim);
      scrollAnim = 0;
    }
  }

  function clear() {
    stopAutoScroll();
    anims.concat(exits).forEach(function (a) {
      a.cancel();
    });
    anims = [];
    exits = [];
    html.classList.remove("hero-open", "hero-uncovered");
  }

  // Mobile: plays once the visitor taps "Play tape" / Scroll CTA or starts swiping/scrolling.
  function playOnce() {
    if (mode !== "mobile" || anims.length || html.classList.contains("hero-played")) return;
    html.classList.add("hero-open");
    syncA11y(true);
    anims = build(1.5);
    Promise.all(
      anims.map(function (a) {
        return a.finished;
      }),
    ).then(
      function () {
        html.classList.add("hero-played");
        clear();
        syncA11y(true);
      },
      function () {},
    );
  }

  // Desktop: the scroll through the pin is the playhead.
  let pinLength = 0;
  let heroHeight = 1;
  let measured = false;
  function measure() {
    heroHeight = Math.max(hero.offsetHeight, 1);
    pinLength = Math.max(pin.offsetHeight - heroHeight, 1);
    measured = true;
  }

  function scrub() {
    if (mode !== "desktop" || !anims.length) return;
    if (!measured) measure();
    const y = window.scrollY - pin.offsetTop;
    const t = Math.min(Math.max(y / pinLength, 0), 1) * INTRO;
    anims.forEach(function (a) {
      a.currentTime = t;
    });
    if (exits.length === 2) {
      exits[0].currentTime = Math.min(Math.max((y - pinLength) / heroHeight, 0), 1) * 1000;
      exits[1].currentTime = Math.min(Math.max((y - pinLength) / (heroHeight * 0.55), 0), 1) * 1000;
    }
    const opened = t > 12;
    const uncovered = t >= 340;
    html.classList.toggle("hero-open", opened);
    html.classList.toggle("hero-uncovered", uncovered);
    syncA11y(uncovered);
  }

  // Click handler for both "Play tape" and the pulsating "Scroll down to play" CTA.
  function openTape() {
    if (mode === "desktop") {
      if (!measured) measure();
      stopAutoScroll();
      html.classList.add("hero-open");
      const startY = window.scrollY;
      const targetY = pin.offsetTop + pinLength;
      const dist = targetY - startY;
      if (Math.abs(dist) < 2) {
        scrub();
        return;
      }
      const duration = 680;
      const t0 = performance.now();
      const step = function (now: number) {
        const p = Math.min((now - t0) / duration, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        window.scrollTo(0, Math.round(startY + dist * eased));
        scrub();
        if (p < 1) scrollAnim = requestAnimationFrame(step);
        else scrollAnim = 0;
      };
      scrollAnim = requestAnimationFrame(step);
    } else if (mode === "mobile") {
      playOnce();
    }
  }

  all("[data-play-tape]").forEach(function (btn) {
    btn.addEventListener("click", openTape);
  });

  // Cancel programmatic scroll immediately if the visitor manually takes over.
  window.addEventListener("wheel", stopAutoScroll, { passive: true });
  window.addEventListener("touchstart", stopAutoScroll, { passive: true });

  // Mobile swipe-up or scroll automatically unlocks the fixed title card so nobody ever feels trapped.
  let touchStartY = 0;
  window.addEventListener(
    "touchstart",
    function (e) {
      if (mode === "mobile" && e.touches && e.touches[0]) touchStartY = e.touches[0].clientY;
    },
    { passive: true },
  );
  window.addEventListener(
    "touchmove",
    function (e) {
      if (mode === "mobile" && !html.classList.contains("hero-played") && e.touches && e.touches[0]) {
        if (touchStartY - e.touches[0].clientY > 18) playOnce();
      }
    },
    { passive: true },
  );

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
        (copyBox as HTMLElement).animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-25%)", opacity: 0, visibility: "hidden" }], { duration: 1000, fill: "both" }),
      ];
      anims.concat(exits).forEach(function (a) {
        a.pause();
        a.currentTime = 0;
      });
      syncA11y(false);
      // Restore scrubbed position if the page opened mid-scroll or switched from mobile.
      if (!first || window.scrollY > 0) scrub();
    } else if (first) {
      if (window.scrollY > 8) {
        html.classList.add("hero-played");
        syncA11y(true);
      } else {
        syncA11y(false);
      }
    } else {
      // Narrowed from desktop: show final state cleanly.
      html.classList.add("hero-played");
      syncA11y(true);
    }
  }

  setMode();
  if (desktop.addEventListener) desktop.addEventListener("change", setMode);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduce.addEventListener)
    reduce.addEventListener("change", function () {
      if (!reduce.matches) return;
      clear();
      mode = "off";
      html.classList.add("hero-played");
      syncA11y(true);
    });
  window.addEventListener(
    "scroll",
    function () {
      if (mode === "desktop") scrub();
      else if (mode === "mobile" && window.scrollY > 8) playOnce();
    },
    { passive: true },
  );
  window.addEventListener("resize", function () {
    measured = false;
    scrub();
  });
  // Lenis calls this from its own scroll callback, so the scrub lands in the same frame as the scroll.
  (window as unknown as { __heroScrub?: () => void }).__heroScrub = scrub;
}

export const heroPlayerScript = `(${heroPlayer.toString()})()`;
