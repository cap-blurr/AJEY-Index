import { useLayoutEffect, type RefObject } from "react";
import type { ScrollTrigger } from "gsap/ScrollTrigger";

/**
 * Sections below the fold register their GSAP setup here instead of running it while React hydrates.
 * A setup runs the first time its section comes within 1.5 viewports of the screen, or earlier when
 * the visitor jumps (anchor links, scroll keys, a restored scroll position). Setting sections up on
 * demand, top to bottom, keeps the hydration task short.
 *
 * GSAP itself is not in the page's first bundle: loadMotion() fetches it (with ScrollTrigger, DrawSVG
 * and Lenis) at the visitor's first scroll, touch or key press, or when the page opens away from the top.
 * Until then only the hero is on screen, every section below already shows its final, server-rendered
 * state, and the hero's intro runs from an inline script (hero-player.ts), so nothing waits for it.
 *
 * Pinned sections keep their scroll distance in CSS (see .pin in landing.css), so creating a
 * ScrollTrigger late never changes the page's layout.
 */

/** The motion bundle, gsap.ts. */
export type Motion = typeof import("./gsap");

type Entry = { el: Element; run: () => void; layout?: () => void; done: boolean };

const entries = new Set<Entry>();
let observer: IntersectionObserver | null = null;
let armed = false;
let wired = false;
let motion: Promise<Motion> | null = null;
let resolveLoaded: (value: Motion) => void = () => {};
const loaded = new Promise<Motion>((resolve) => {
  resolveLoaded = resolve;
});

/** Fetches the motion bundle once; a failed fetch can be retried by the next caller. */
export function loadMotion(): Promise<Motion> {
  motion ??= import("./gsap").then(
    (bundle) => {
      bundle.ScrollTrigger.addEventListener("refreshInit", layoutSectionMotion);
      resolveLoaded(bundle);
      return bundle;
    },
    (error: unknown) => {
      motion = null;
      throw error;
    },
  );
  return motion;
}

/** Resolves when the motion bundle has loaded, without asking for it. */
export function motionLoaded(): Promise<Motion> {
  return loaded;
}

const JUMP_KEYS = new Set(["End", "Home", "PageDown", "PageUp", "ArrowDown", "ArrowUp", " ", "Tab", "Enter"]);

function inDocumentOrder(list: Entry[]): Entry[] {
  return list.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

function run(entry: Entry) {
  if (entry.done) return;
  entry.done = true;
  observer?.unobserve(entry.el);
  entry.run();
}

function pending(): Entry[] {
  return inDocumentOrder([...entries].filter((entry) => !entry.done));
}

/** Sets up every section that is still waiting, top to bottom. */
export function flushSectionMotion() {
  pending().forEach(run);
}

/** Re-applies the layout callbacks (for example the lore pan distance). Runs before ScrollTrigger measures. */
export function layoutSectionMotion() {
  for (const entry of inDocumentOrder([...entries])) entry.layout?.();
}

function observe(entry: Entry) {
  observer ??= new IntersectionObserver(
    (records) => {
      const due = records.filter((record) => record.isIntersecting).flatMap((record) => [...entries].filter((entry) => entry.el === record.target && !entry.done));
      inDocumentOrder(due).forEach(run);
    },
    { rootMargin: "150% 0px 150% 0px" },
  );
  observer.observe(entry.el);
}

function wire() {
  if (wired) return;
  wired = true;
  const arm = () => {
    loadMotion().catch(() => {});
    armSectionMotion();
  };
  const jump = () => {
    loadMotion().catch(() => {});
    flushSectionMotion();
  };
  // A scroll means the next section is needed soon; a jump may land anywhere, so everything is set up first.
  window.addEventListener("wheel", arm, { passive: true, once: true });
  window.addEventListener("touchstart", arm, { passive: true, once: true });
  window.addEventListener("scroll", arm, { passive: true, once: true });
  window.addEventListener("hashchange", jump);
  window.addEventListener("keydown", (event) => {
    if (JUMP_KEYS.has(event.key)) jump();
  });
  window.addEventListener(
    "pointerdown",
    (event) => {
      if ((event.target as Element | null)?.closest?.('a[href^="#"]')) jump();
    },
    { capture: true },
  );
}

/** Installs the scroll and jump listeners. Scrolling arms the observer; a jump sets everything up at once. */
export function wireSectionMotion() {
  wire();
}

/** Starts watching the viewport, so each section is set up as it comes within reach. */
export function armSectionMotion() {
  wire();
  if (armed) return;
  armed = true;
  pending().forEach(observe);
}

/**
 * For a scrubbed timeline with invalidateOnRefresh: a refresh drops the start state of every staggered
 * from() tween the playhead has not reached yet, which ScrollTrigger only repairs for pinned timelines.
 * Rendering the timeline end to start puts the start states back, then the scrub position is restored.
 */
export function renderFromStates(self: ScrollTrigger) {
  const tl = self.animation;
  if (!tl) return;
  const progress = tl.totalProgress();
  tl.render(tl.duration(), true, true);
  tl.render(0, true, true);
  tl.totalProgress(progress, true);
}

/** The ScrollTrigger range of a CSS-pinned section: from the wrapper's top to the end of its spacer. */
export function pinRange(wrap: HTMLElement) {
  return {
    trigger: wrap,
    start: "top top",
    end: () => `+=${wrap.offsetHeight - ((wrap.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0)}`,
  };
}

export function registerSectionMotion(el: Element, setup: () => void, layout?: () => void): () => void {
  const entry: Entry = { el, run: setup, layout, done: false };
  entries.add(entry);
  if (armed) observe(entry);
  return () => {
    entries.delete(entry);
    observer?.unobserve(el);
  };
}

/**
 * The section's GSAP setup, run once the section is needed and the motion bundle has loaded. Everything the
 * setup creates belongs to a GSAP context scoped to the section, so unmounting reverts it, and a cleanup the
 * setup returns runs then too. `layout` runs once the page is live, in the frame after hydration (MotionProvider),
 * and again before every ScrollTrigger refresh.
 */
export function useSectionMotion(root: RefObject<HTMLElement | null>, setup: (motion: Motion) => void | (() => void), layout?: () => void) {
  // A layout effect, like useGSAP: MotionProvider's own layout effect, which runs after its children's,
  // expects every section to be registered already.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    let alive = true;
    let context: { revert: () => void } | undefined;
    const unregister = registerSectionMotion(
      el,
      () => {
        loadMotion().then(
          (bundle) => {
            if (alive) context = bundle.gsap.context(() => setup(bundle), el);
          },
          () => {},
        );
      },
      layout,
    );
    return () => {
      alive = false;
      unregister();
      context?.revert();
    };
    // Set up once per mount, as useGSAP did without dependencies; setups read everything else through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
