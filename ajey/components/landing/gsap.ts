// The motion bundle: GSAP, its plugins and Lenis. Only motion.ts imports it, and only dynamically (loadMotion),
// so none of it is downloaded until the visitor first scrolls, touches or presses a key.
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger, DrawSVGPlugin);
// Sections are set up on demand (motion.ts). One that is created after a jump has already scrolled past it
// must still reveal itself when the visitor scrolls back up to it; play() on a finished animation is a no-op.
ScrollTrigger.defaults({ toggleActions: "play none play none" });

export { gsap, Lenis, ScrollTrigger };
