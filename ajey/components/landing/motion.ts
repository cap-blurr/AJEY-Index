import type { RefObject } from "react";
import { ScrollTrigger, useGSAP } from "./gsap";

/**
 * Sections below the fold register their GSAP setup here instead of running it while React hydrates.
 * A setup runs the first time its section comes within 1.5 viewports of the screen, or earlier when
 * the visitor jumps (anchor links, scroll keys, a restored scroll position). Setting sections up on
 * demand, top to bottom, keeps the hydration task short and keeps the hero intro smooth.
 *
 * Pinned sections keep their scroll distance in CSS (see .pin in landing.css), so creating a
 * ScrollTrigger late never changes the page's layout.
 */

type Entry = { el: Element; run: () => void; layout?: () => void; done: boolean };

const entries = new Set<Entry>();
let observer: IntersectionObserver | null = null;
let armed = false;
let wired = false;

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
  const arm = () => armSectionMotion();
  const jump = () => flushSectionMotion();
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
  ScrollTrigger.addEventListener("refreshInit", layoutSectionMotion);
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
 * Like useGSAP, but the setup waits until the section is needed. Everything the setup creates still
 * belongs to the component's GSAP context, so unmounting reverts it. `layout` runs synchronously
 * once the page is live and again before every ScrollTrigger refresh.
 */
export function useSectionMotion(root: RefObject<HTMLElement | null>, setup: () => void | (() => void), layout?: () => void) {
  useGSAP(
    (_, contextSafe) => {
      const el = root.current;
      if (!el || !contextSafe) return;
      return registerSectionMotion(el, contextSafe(setup), layout);
    },
    { scope: root },
  );
}
