"use client";
import { useLayoutEffect, type ReactNode } from "react";
import Lenis from "lenis";
import { gsap, MQ, ScrollTrigger } from "./gsap";
import { armSectionMotion, flushSectionMotion, layoutSectionMotion, wireSectionMotion } from "./motion";

export default function MotionProvider({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const html = document.documentElement;
    // The page is live: pinned sections get their sticky wrappers (landing.css) and the lore row its pan distance.
    html.classList.add("motion-live");
    layoutSectionMotion();
    wireSectionMotion();
    // A page that did not open at the top (restored scroll, #hash) may be showing any section, so set them all up now.
    // Otherwise the hero intro arms the observer when it finishes; this timer covers a page with no intro.
    const atTop = window.scrollY === 0 && location.hash.length < 2;
    if (!atTop) flushSectionMotion();
    const fallback = window.setTimeout(armSectionMotion, 3000);

    const mm = gsap.matchMedia();
    mm.add(MQ.desktop, () => {
      // Lenis already honours each section's scroll-margin-top (72px, landing.css), so no extra offset here.
      const lenis = new Lenis({ lerp: 0.1, anchors: true });
      const off = lenis.on("scroll", ScrollTrigger.update);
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
    // ScrollTrigger refreshes itself on window load and resize. Web fonts are the one thing it cannot see:
    // if any are still loading now, the triggers that exist by the time they land were measured with fallback metrics.
    let live = true;
    if (document.fonts && document.fonts.status !== "loaded") {
      document.fonts.ready.then(() => {
        if (live && ScrollTrigger.getAll().length) ScrollTrigger.refresh();
      });
    }
    return () => {
      live = false;
      window.clearTimeout(fallback);
      mm.revert();
      html.classList.remove("motion-live");
    };
  }, []);
  return <>{children}</>;
}
