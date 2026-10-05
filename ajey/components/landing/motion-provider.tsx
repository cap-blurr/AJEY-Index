"use client";
import { useEffect, type ReactNode } from "react";
import Lenis from "lenis";
import { gsap, MQ, ScrollTrigger } from "./gsap";

export default function MotionProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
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
      document.documentElement.classList.remove("motion-ok");
    });
    const refresh = () => ScrollTrigger.refresh();
    document.fonts?.ready.then(refresh);
    window.addEventListener("load", refresh);
    return () => {
      window.removeEventListener("load", refresh);
      mm.revert();
    };
  }, []);
  return <>{children}</>;
}
