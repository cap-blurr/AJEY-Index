"use client";
import { useRef } from "react";
import ideaImg from "@/public/landing/02-coin-pool-cannonball.jpg";
import { copy } from "@/lib/landing/copy";
import { gsap, MQ } from "./gsap";
import { pinRange, renderFromStates, useSectionMotion } from "./motion";
import { Picture } from "./picture";
import GoldCoins from "./gold-coins";
import { Bubble, Chrome, Eyebrow, Neon, cssVars } from "./ui";
import s from "./idea.module.css";

const SPLASH = { x: 30, y: 72 }; // Django's splash, in % of the stage
const COIN_STAGGER = 0.03;
const BUBBLES = [
  { who: "django", x: 6, y: 64 },
  { who: "porky", x: 55, y: 76 },
] as const;

type Offset = { x: number; y: number };

/**
 * Function-based tween values: the offset from each coin's resting centre back to the splash point.
 * All coins are measured in one pass and cached for the current task, so GSAP's per-coin writes
 * cannot force a layout per read. The cache clears in a microtask; a refresh (resize) measures again.
 */
function splashOffsets() {
  let cache: Map<Element, Offset> | null = null;
  const measure = (layer: HTMLElement) => {
    const map = new Map<Element, Offset>();
    const splashX = (SPLASH.x / 100) * layer.clientWidth;
    const splashY = (SPLASH.y / 100) * layer.clientHeight;
    for (const el of layer.children) {
      const coin = el as HTMLElement;
      map.set(coin, { x: splashX - (coin.offsetLeft + coin.offsetWidth / 2), y: splashY - (coin.offsetTop + coin.offsetHeight / 2) });
    }
    queueMicrotask(() => {
      cache = null;
    });
    return map;
  };
  return (axis: "x" | "y") => (_: number, target: Element) => {
    const layer = target.parentElement;
    if (!layer) return 0;
    cache ??= measure(layer);
    return cache.get(target)?.[axis] ?? 0;
  };
}

/** Each coin keeps its place in the stagger even when its hidden siblings are left out of the tween. */
function staggerByOrder(_: number, target: Element) {
  const layer = target.parentElement;
  return layer ? Array.prototype.indexOf.call(layer.children, target) * COIN_STAGGER : 0;
}

export default function Idea() {
  const root = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  useSectionMotion(root, () => {
    const q = gsap.utils.selector(root);
    const mm = gsap.matchMedia();
    const offset = splashOffsets();
    const build = (tl: gsap.core.Timeline, fromScale: number, mobile: boolean) => {
      // On phones the back layers are display: none (gold-coins.module.css), so only the front coins are animated.
      const coins = q(mobile ? '[data-coin][data-layer="1"]' : "[data-coin]");
      tl.fromTo(q("[data-zoom]"), { scale: fromScale }, { scale: 1, duration: 2, ease: "power2.inOut" }, 0)
        .from(coins, { x: offset("x"), y: offset("y"), scale: 0, autoAlpha: 0, duration: 1, stagger: mobile ? staggerByOrder : COIN_STAGGER, ease: "power3.out" }, 1.1)
        .from(q("[data-reveal]"), { autoAlpha: 0, y: 30, duration: 0.5, stagger: 0.15 }, 1.4)
        .to(q('[data-coin][data-layer="1"]'), { yPercent: -70, duration: 1, ease: "none" }, 2.1);
      if (!mobile) tl.to(q('[data-coin][data-layer="2"]'), { yPercent: -35, duration: 1, ease: "none" }, 2.1);
      return tl
        .from(q('[data-bubble="django"]'), { autoAlpha: 0, scale: 0.8, y: 20, duration: 0.35 }, 2.2)
        .from(q('[data-bubble="porky"]'), { autoAlpha: 0, scale: 0.8, y: 20, duration: 0.35 }, 2.5);
    };
    const trigger = () => ({ ...pinRange(pin.current!), scrub: 0.8, invalidateOnRefresh: true, onRefresh: renderFromStates });
    mm.add(MQ.desktop, () => {
      build(gsap.timeline({ scrollTrigger: trigger() }), 2.4, false);
    });
    mm.add(MQ.mobile, () => {
      build(gsap.timeline({ scrollTrigger: trigger() }), 1.8, true);
    });
    return () => mm.revert();
  });

  return (
    <div ref={pin} className="pin pin-mobile" style={cssVars({ "--pin": "200svh", "--pin-mobile": "120svh" })}>
      <section ref={root} id="idea" className={s.section} aria-labelledby="idea-title">
        <div className={s.stage}>
          <div className={s.zoom} data-zoom>
            <Picture set="02-coin-pool-cannonball" src={ideaImg} alt={copy.idea.imageAlt} fill placeholder="blur" sizes="100vw" className={s.photo} />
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
    </div>
  );
}
