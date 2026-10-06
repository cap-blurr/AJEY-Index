import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { useGSAP } from "@gsap/react";

if (typeof window !== "undefined") {
  gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText, DrawSVGPlugin);
  // Sections are set up on demand (motion.ts). One that is created after a jump has already scrolled past it
  // must still reveal itself when the visitor scrolls back up to it; play() on a finished animation is a no-op.
  ScrollTrigger.defaults({ toggleActions: "play none play none" });
}

/**
 * Motion modes. Every animated section implements desktop and mobile;
 * reduced keeps the server-rendered final state untouched.
 */
export const MQ = {
  desktop: "(min-width: 900px) and (prefers-reduced-motion: no-preference)",
  mobile: "(max-width: 899px) and (prefers-reduced-motion: no-preference)",
  reduced: "(prefers-reduced-motion: reduce)",
} as const;

export { gsap, ScrollTrigger, SplitText, useGSAP };
