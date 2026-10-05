"use client";
import Image from "next/image";
import { useRef } from "react";
import ideaImg from "@/public/landing/02-coin-pool-cannonball.jpg";
import { copy } from "@/lib/landing/copy";
import { gsap, MQ, useGSAP } from "./gsap";
import GoldCoins from "./gold-coins";
import { Bubble, Chrome, Eyebrow, Neon, cssVars } from "./ui";
import s from "./idea.module.css";

const SPLASH = { x: 30, y: 72 }; // Django's splash, in % of the stage
const BUBBLES = [
  { who: "django", x: 6, y: 64 },
  { who: "porky", x: 55, y: 76 },
] as const;

/** Function-based tween value: the offset from a coin's resting centre back to the splash point. */
function fromSplash(axis: "x" | "y") {
  return (_: number, target: Element) => {
    const coin = target as HTMLElement;
    const layer = coin.parentElement;
    if (!layer) return 0;
    const splash = axis === "x" ? (SPLASH.x / 100) * layer.clientWidth : (SPLASH.y / 100) * layer.clientHeight;
    const centre = axis === "x" ? coin.offsetLeft + coin.offsetWidth / 2 : coin.offsetTop + coin.offsetHeight / 2;
    return splash - centre;
  };
}

export default function Idea() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      const build = (tl: gsap.core.Timeline, fromScale: number) =>
        tl
          .fromTo(q("[data-zoom]"), { scale: fromScale }, { scale: 1, duration: 2, ease: "power2.inOut" }, 0)
          .from(q("[data-coin]"), { x: fromSplash("x"), y: fromSplash("y"), scale: 0, autoAlpha: 0, duration: 1, stagger: 0.03, ease: "power3.out" }, 1.1)
          .from(q("[data-reveal]"), { autoAlpha: 0, y: 30, duration: 0.5, stagger: 0.15 }, 1.4)
          .to(q('[data-coin][data-layer="1"]'), { yPercent: -70, duration: 1, ease: "none" }, 2.1)
          .to(q('[data-coin][data-layer="2"]'), { yPercent: -35, duration: 1, ease: "none" }, 2.1)
          .from(q('[data-bubble="django"]'), { autoAlpha: 0, scale: 0.8, y: 20, duration: 0.35 }, 2.2)
          .from(q('[data-bubble="porky"]'), { autoAlpha: 0, scale: 0.8, y: 20, duration: 0.35 }, 2.5);
      const trigger = (end: string) => ({ trigger: root.current, start: "top top", end, pin: true, scrub: 0.8, invalidateOnRefresh: true });
      mm.add(MQ.desktop, () => {
        build(gsap.timeline({ scrollTrigger: trigger("+=200%") }), 2.4);
      });
      mm.add(MQ.mobile, () => {
        build(gsap.timeline({ scrollTrigger: trigger("+=120%") }), 1.8);
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="idea" className={s.section} aria-labelledby="idea-title">
      <div className={s.stage}>
        <div className={s.zoom} data-zoom>
          <Image src={ideaImg} alt={copy.idea.imageAlt} fill placeholder="blur" sizes="100vw" className={s.photo} />
          <div className={s.wash} aria-hidden="true" />
        </div>
        <GoldCoins />
      </div>
      <div className={s.fade} aria-hidden="true" />
      <div className={s.copy}>
        <Eyebrow>{copy.idea.eyebrow}</Eyebrow>
        <h2 id="idea-title" className={s.title}>
          <Chrome className={s.top} data-reveal>
            {copy.idea.title}
          </Chrome>
          <Neon className={s.punch} data-reveal>
            {copy.idea.punch}
          </Neon>
        </h2>
      </div>
      <div className={s.overlay}>
        {BUBBLES.map((b) => (
          <Bubble key={b.who} who={b.who} className={s.bubble} style={cssVars({ "--x": b.x, "--y": b.y })} data-bubble={b.who}>
            {copy.idea[b.who]}
          </Bubble>
        ))}
      </div>
    </section>
  );
}
