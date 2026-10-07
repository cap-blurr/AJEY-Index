"use client";
import { useLayoutEffect, type ReactNode } from "react";
import { MQ } from "./mq";
import { flushSectionMotion, layoutSectionMotion, motionLoaded, wireSectionMotion } from "./motion";

export default function MotionProvider({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const html = document.documentElement;
    // Read before any class changes, while the first frame's layout is still clean (scrollY needs an up-to-date layout).
    const atTop = window.scrollY === 0 && location.hash.length < 2;
    // The page is live: the lore row lines up for its pan (lore.module.css). Its pan distance, the one layout read
    // among the layout callbacks, waits for the frame after hydration instead of forcing a layout inside it.
    html.classList.add("motion-live");
    let live = true;
    window.requestAnimationFrame(() =>
      window.setTimeout(() => {
        if (live) layoutSectionMotion();
      }),
    );
    wireSectionMotion();
    // A page that did not open at the top (restored scroll, #hash) may be showing any section, so set them all up now.
    // Otherwise everything waits for the visitor's first scroll, touch or key press (motion.ts): until then only the
    // hero is on screen, and it plays without GSAP. This sets GSAP and Lenis up whenever they land.
    if (!atTop) flushSectionMotion();
    let undo: (() => void) | undefined;
    motionLoaded().then(({ gsap, Lenis, ScrollTrigger }) => {
      if (!live) return;
      const mm = gsap.matchMedia();
      mm.add(MQ.desktop, () => {
        // Lenis already honours each section's scroll-margin-top (72px, landing.css), so no extra offset here.
        const lenis = new Lenis({ lerp: 0.1, anchors: true });
        const scrub = (window as unknown as { __heroScrub?: () => void }).__heroScrub;
        // The hero intro (hero-player.ts) scrubs in the same callback as ScrollTrigger, so both land in the scroll's frame.
        const off = lenis.on("scroll", () => {
          ScrollTrigger.update();
          scrub?.();
        });
        const tick = (time: number) => lenis.raf(time * 1000);
        gsap.ticker.add(tick);
        gsap.ticker.lagSmoothing(0);
        return () => {
          off();
          gsap.ticker.remove(tick);
          gsap.ticker.lagSmoothing(500, 33);
          lenis.destroy();
        };
      });
      mm.add(MQ.reduced, () => {
        // The boot script hid intro elements for motion; reduced users must see them.
        html.classList.remove("motion-ok");
      });
      undo = () => mm.revert();
      // ScrollTrigger refreshes itself on window load and resize. Web fonts are the one thing it cannot see:
      // if any are still loading now, the triggers that exist by the time they land were measured with fallback metrics.
      if (document.fonts && document.fonts.status !== "loaded") {
        document.fonts.ready.then(() => {
          if (live && ScrollTrigger.getAll().length) ScrollTrigger.refresh();
        });
      }
    });
    return () => {
      live = false;
      undo?.();
      html.classList.remove("motion-live");
    };
  }, []);
  return <>{children}</>;
}
