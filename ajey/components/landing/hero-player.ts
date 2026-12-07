/**
 * The hero intro, ON AIR cinema mode, video playback, and synced podcast subtitles, played without React
 * or GSAP so nothing waits for the framework bundle. hero.tsx inlines it right after the hero's markup,
 * so it runs while the HTML is parsed, before the first paint.
 *
 * ON AIR Cinema Choreography:
 * - Default (`/`): Once uncovered, the hero flashes the neon lockup briefly (~0.95s), then powers it down
 *   like a Miami neon sign (`hero-cinema`) and lifts the bottom terrace shadow so Django & Porky's skit
 *   plays completely unobstructed with synced subtitles. Right at 13.85s—as Django lands the "thank god
 *   AjeyMarkets is a thing now" punchline—the neon headline & CTAs ignite back onto the screen as the
 *   end-card, holding for 4.5s on mute before looping (or holding cleanly on the final frame if unmuted).
 * - `?cinema=unmute`: Keeps the hero headline visible on muted loop, and triggers the neon power-down +
 *   13.85s end-card ignition as soon as the visitor clicks "Unmute podcast" or "Watch with sound".
 * - `?nocover=1`: Skips the VHS title card to preview direct-load behavior.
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
  const ENDCARD_AT = 13.85; // seconds into the 15s clip when Django lands the AjeyMarkets punchline
  const MUTED_HOLD_MS = 4500; // ms to showcase the lit-up hero end-card before restarting the muted loop

  const CUES = [
    { s: 0.45, e: 3.15, who: "django", name: "DJANGO", text: "Bro, remember that dog coin I aped last week?" },
    { s: 3.35, e: 6.45, who: "django", name: "DJANGO", text: "Looked away for five minutes\u2014boom, totally rugged." },
    { s: 6.8, e: 8.15, who: "porky", name: "PORKY", text: "Like you always do." },
    { s: 8.45, e: 10.35, who: "django", name: "DJANGO", text: "Yeah, alright, it sucked!" },
    { s: 10.6, e: 14.55, who: "django", name: "DJANGO", text: "But thank god AjeyMarkets is a thing now\u2014so that can't happen anymore." },
  ];

  const CUES = [
    { s: 0.45, e: 3.15, who: "django", name: "DJANGO", text: "Bro, remember that dog coin I aped last week?" },
    { s: 3.35, e: 6.45, who: "django", name: "DJANGO", text: "Looked away for five minutes\u2014boom, totally rugged." },
    { s: 6.8, e: 8.15, who: "porky", name: "PORKY", text: "Like you always do." },
    { s: 8.45, e: 10.35, who: "django", name: "DJANGO", text: "Yeah, alright, it sucked!" },
    { s: 10.6, e: 14.55, who: "django", name: "DJANGO", text: "But thank god AjeyMarkets is a thing now\u2014so that can't happen anymore." },
  ];

  const cover = one("[data-cover]");
  const copyBox = one("[data-copy]");
  const copyStage = one("[data-copy-stage]");
  const video = one("[data-hero-video]") as HTMLVideoElement | null;
  const captions = one("[data-captions]");
  const captionsExit = one("[data-captions-exit]");
  const captionWho = one("[data-caption-who]");
  const captionText = one("[data-caption-text]");
  const videoControls = one("[data-video-controls]");
  const videoControlsExit = one("[data-video-controls-exit]");
  const muteBtn = one("[data-hero-mute]");
  const watchBtn = one("[data-hero-watch]");
  const cinemaToggleBtn = one("[data-hero-cinema-toggle]");
  const restartBtn = one("[data-hero-restart]");

  const search = window.location.search;
  const noCover = /(?:^\?|&)nocover=1(?:&|$)/.test(search);
  const unmuteOnlyCinema = /(?:^\?|&)cinema=unmute(?:&|$)/.test(search);

  const desktop = window.matchMedia("(min-width: 900px)");
  const landscape = window.matchMedia("(min-aspect-ratio: 5/4)");
  let anims: Animation[] = [];
  let exits: Animation[] = [];
  let mode = "";
  let scrollAnim = 0;
  let cueRaf = 0;
  let activeCueIdx = -1;
  let videoStarted = false;
  let isUncovered = false;
  let isRevealed = false;
  let cinema = false;
  let manualCinema: boolean | null = null;
  let endcardShown = false;
  let autoHideTimer = 0;
  let loopHoldTimer = 0;

  function clearCinemaTimers() {
    if (autoHideTimer) {
      clearTimeout(autoHideTimer);
      autoHideTimer = 0;
    }
    if (loopHoldTimer) {
      clearTimeout(loopHoldTimer);
      loopHoldTimer = 0;
    }
  }

  function syncCopyInteractivity() {
    if (!copyStage) return;
    const hiddenByCinema = cinema && landscape.matches;
    if (!isUncovered || hiddenByCinema) copyStage.setAttribute("inert", "");
    else copyStage.removeAttribute("inert");
  }

  function setCinema(next: boolean, wakeAnimation: boolean) {
    if (cinema === next) return;
    cinema = next;
    if (next) {
      html.classList.remove("hero-cinema-wake");
      html.classList.add("hero-cinema");
    } else {
      html.classList.remove("hero-cinema");
      if (wakeAnimation) html.classList.add("hero-cinema-wake");
    }
    if (cinemaToggleBtn) cinemaToggleBtn.setAttribute("aria-pressed", next ? "true" : "false");
    syncCopyInteractivity();
  }

  function scheduleAutoHide(delayMs: number) {
    if (autoHideTimer) clearTimeout(autoHideTimer);
    autoHideTimer = window.setTimeout(function () {
      autoHideTimer = 0;
      if (!isUncovered || manualCinema !== null) return;
      if (video && !video.paused && video.currentTime < ENDCARD_AT - 0.5) {
        setCinema(true, false);
      }
    }, delayMs);
  }

  if (video) {
    video.muted = true;
    const hideTracks = function () {
      if (!video.textTracks) return;
      for (let i = 0; i < video.textTracks.length; i++) video.textTracks[i].mode = "hidden";
    };
    hideTracks();
    video.addEventListener("loadedmetadata", hideTracks);
  }

  function updateCue() {
    if (!video || !captions || !captionWho || !captionText) return;
    const t = video.currentTime;
    let found = -1;
    for (let i = 0; i < CUES.length; i++) {
      if (t >= CUES[i].s && t <= CUES[i].e) {
        found = i;
        break;
      }
    }
    if (found !== activeCueIdx) {
      activeCueIdx = found;
      if (found === -1) {
        captions.setAttribute("data-cue-active", "false");
      } else {
        const cue = CUES[found];
        captions.setAttribute("data-speaker", cue.who);
        captionWho.textContent = cue.name;
        captionText.textContent = cue.text;
        captions.setAttribute("data-cue-active", "true");
      }
    }

    // Ignite the neon hero end-card right as Django lands the AjeyMarkets punchline (~13.85s).
    const autoActive = !unmuteOnlyCinema || !video.muted;
    if (autoActive && manualCinema === null && cinema && !endcardShown && t >= ENDCARD_AT) {
      endcardShown = true;
      setCinema(false, true);
    }
  }

  function tickCue() {
    cueRaf = 0;
    updateCue();
    if (video && !video.paused && !video.ended) {
      cueRaf = requestAnimationFrame(tickCue);
    }
  }

  function startVideo(fromZero: boolean) {
    if (!video) return;
    if (loopHoldTimer) {
      clearTimeout(loopHoldTimer);
      loopHoldTimer = 0;
    }
    if (fromZero) {
      endcardShown = false;
      try {
        video.currentTime = 0;
      } catch {}
      activeCueIdx = -2;
      updateCue();
    }
    videoStarted = true;
    const p = video.play();
    if (p && typeof p.catch === "function") p.catch(function () {});
    if (!cueRaf) cueRaf = requestAnimationFrame(tickCue);
  }

  function pauseVideo(rewind: boolean) {
    if (!video) return;
    video.pause();
    if (cueRaf) {
      cancelAnimationFrame(cueRaf);
      cueRaf = 0;
    }
    if (rewind) {
      clearCinemaTimers();
      videoStarted = false;
      isRevealed = false;
      endcardShown = false;
      manualCinema = null;
      html.classList.remove("hero-cinema", "hero-cinema-wake");
      cinema = false;
      if (cinemaToggleBtn) cinemaToggleBtn.setAttribute("aria-pressed", "false");
      try {
        video.currentTime = 0;
      } catch {}
      activeCueIdx = -2;
      updateCue();
    }
  }

  if (video) {
    video.addEventListener("play", function () {
      if (!cueRaf) cueRaf = requestAnimationFrame(tickCue);
    });
    video.addEventListener("timeupdate", updateCue);
    video.addEventListener("seeked", updateCue);
    video.addEventListener("ended", function () {
      activeCueIdx = -1;
      if (captions) captions.setAttribute("data-cue-active", "false");
      // Make sure the hero end-card is lit up at the end of the take.
      if (manualCinema === null && cinema) {
        endcardShown = true;
        setCinema(false, true);
      }
      // If unmuted, rest cleanly on the final frame + lit end-card instead of looping loud dialogue.
      if (!video.muted) return;

      // In ?cinema=unmute while muted, loop immediately since the headline stayed up the whole time.
      if (unmuteOnlyCinema && manualCinema === null) {
        startVideo(true);
        return;
      }

      // Default muted cycle: hold the lit-up hero end-card for 4.5s so visitors can read & click CTAs,
      // then power the neon sign down and play the next loop.
      loopHoldTimer = window.setTimeout(function () {
        loopHoldTimer = 0;
        if (!isUncovered || !video.muted) return;
        if (manualCinema === null) setCinema(true, false);
        startVideo(true);
      }, MUTED_HOLD_MS);
    });
  }

  function enterSoundCinema() {
    if (!video) return;
    clearCinemaTimers();
    manualCinema = null;
    if (mode === "desktop" && !noCover) {
      if (!measured) measure();
      if (window.scrollY < pin.offsetTop + pinLength) {
        stopAutoScroll();
        window.scrollTo(0, pin.offsetTop + pinLength);
        scrub();
      }
    }
    video.muted = false;
    html.classList.add("hero-unmuted");
    if (muteBtn) muteBtn.setAttribute("aria-pressed", "true");
    setCinema(true, false);
    startVideo(true);
  }

  if (muteBtn && video) {
    muteBtn.addEventListener("click", function () {
      if (video.muted) {
        enterSoundCinema();
      } else {
        video.muted = true;
        html.classList.remove("hero-unmuted");
        muteBtn.setAttribute("aria-pressed", "false");
        if (unmuteOnlyCinema && manualCinema === null) setCinema(false, true);
      }
    });
  }

  if (watchBtn) {
    watchBtn.addEventListener("click", enterSoundCinema);
  }

  if (cinemaToggleBtn) {
    cinemaToggleBtn.addEventListener("click", function () {
      clearCinemaTimers();
      const next = !cinema;
      manualCinema = next;
      setCinema(next, !next);
    });
  }

  if (restartBtn && video) {
    restartBtn.addEventListener("click", function () {
      clearCinemaTimers();
      manualCinema = null;
      const shouldHide = !unmuteOnlyCinema || !video.muted;
      if (shouldHide) setCinema(true, false);
      startVideo(true);
    });
  }

  function markRevealed(revealed: boolean) {
    const was = isRevealed;
    isRevealed = revealed;
    if (revealed && !was && !unmuteOnlyCinema && manualCinema === null) {
      scheduleAutoHide(1050);
    }
  }

  function syncA11y(uncovered: boolean) {
    isUncovered = uncovered;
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
    if (videoControls) {
      if (uncovered) videoControls.removeAttribute("inert");
      else videoControls.setAttribute("inert", "");
    }
    syncCopyInteractivity();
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
    startVideo(true);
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
        markRevealed(true);
      },
      function () {},
    );
  }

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
    if (noCover) {
      if (exits.length >= 2) {
        const past = Math.max(y, 0);
        exits[0].currentTime = Math.min(past / heroHeight, 1) * 1000;
        const fadeT = Math.min(past / (heroHeight * 0.55), 1) * 1000;
        for (let i = 1; i < exits.length; i++) exits[i].currentTime = fadeT;
      }
      if (y > heroHeight) pauseVideo(false);
      else if (video && video.paused && !loopHoldTimer && (!video.ended || video.muted)) startVideo(false);
      return;
    }
    if (!anims.length) return;
    const t = Math.min(Math.max(y / pinLength, 0), 1) * INTRO;
    anims.forEach(function (a) {
      a.currentTime = t;
    });
    if (exits.length >= 2) {
      exits[0].currentTime = Math.min(Math.max((y - pinLength) / heroHeight, 0), 1) * 1000;
      const fadeT = Math.min(Math.max((y - pinLength) / (heroHeight * 0.55), 0), 1) * 1000;
      for (let i = 1; i < exits.length; i++) exits[i].currentTime = fadeT;
    }
    const opened = t > 12;
    const uncovered = t >= 340;
    html.classList.toggle("hero-open", opened);
    html.classList.toggle("hero-uncovered", uncovered);
    syncA11y(uncovered);
    markRevealed(t >= 1250);

    if (!opened) {
      if (videoStarted || (video && !video.paused)) pauseVideo(true);
    } else if (y > pinLength + heroHeight) {
      pauseVideo(false);
    } else if (!videoStarted) {
      startVideo(true);
    } else if (video && video.paused && !loopHoldTimer && !video.ended) {
      startVideo(false);
    }
  }

  function openTape() {
    if (mode === "desktop") {
      if (!measured) measure();
      stopAutoScroll();
      html.classList.add("hero-open");
      if (!videoStarted) startVideo(true);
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

  window.addEventListener("wheel", stopAutoScroll, { passive: true });
  window.addEventListener("touchstart", stopAutoScroll, { passive: true });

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

  function buildExits() {
    const list: Animation[] = [
      (one("[data-scroll]") as HTMLElement).animate([{ transform: "none" }, { transform: "scale(1.15)" }], { duration: 1000, fill: "both" }),
      (copyBox as HTMLElement).animate([{ transform: "none", opacity: 1 }, { transform: "translateY(-25%)", opacity: 0, visibility: "hidden" }], { duration: 1000, fill: "both" }),
    ];
    if (captionsExit) list.push(captionsExit.animate([{ opacity: 1 }, { opacity: 0, visibility: "hidden" }], { duration: 1000, fill: "both" }));
    if (videoControlsExit) list.push(videoControlsExit.animate([{ opacity: 1 }, { opacity: 0, visibility: "hidden" }], { duration: 1000, fill: "both" }));
    return list;
  }

  function setMode() {
    const next = desktop.matches ? "desktop" : "mobile";
    if (next === mode || mode === "off") return;
    const first = mode === "";
    clear();
    mode = next;

    if (noCover) {
      pin.style.setProperty("--pin", "0px");
      html.classList.add("hero-played", "hero-uncovered", "hero-open");
      syncA11y(true);
      markRevealed(true);
      if (mode === "desktop") {
        exits = buildExits();
        exits.forEach(function (a) {
          a.pause();
          a.currentTime = 0;
        });
        scrub();
      }
      startVideo(true);
      return;
    }

    if (mode === "desktop") {
      html.classList.remove("hero-played");
      anims = build(1);
      exits = buildExits();
      anims.concat(exits).forEach(function (a) {
        a.pause();
        a.currentTime = 0;
      });
      syncA11y(false);
      if (!first || window.scrollY > 0) scrub();
    } else if (first) {
      if (window.scrollY > 8) {
        html.classList.add("hero-played");
        syncA11y(true);
        startVideo(true);
      } else {
        syncA11y(false);
      }
    } else {
      html.classList.add("hero-played");
      syncA11y(true);
      startVideo(false);
    }
  }

  setMode();
  if (desktop.addEventListener) desktop.addEventListener("change", setMode);
  if (landscape.addEventListener) landscape.addEventListener("change", syncCopyInteractivity);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduce.addEventListener)
    reduce.addEventListener("change", function () {
      if (!reduce.matches) return;
      clear();
      pauseVideo(true);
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
  (window as unknown as { __heroScrub?: () => void }).__heroScrub = scrub;
}

export const heroPlayerScript = `(${heroPlayer.toString()})()`;
