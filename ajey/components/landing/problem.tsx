"use client";
import { useRef } from "react";
import problemImg from "@/public/landing/01-porky-bad-night.jpg";
import { copy } from "@/lib/landing/copy";
import { gsap, MQ } from "./gsap";
import { pinRange, useSectionMotion } from "./motion";
import { Picture } from "./picture";
import SlotMachine from "./slot-machine";
import { Bubble, Chrome, Eyebrow, cssVars } from "./ui";
import s from "./problem.module.css";

export default function Problem() {
  const root = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  useSectionMotion(root, () => {
    const q = gsap.utils.selector(root);
    const mm = gsap.matchMedia();
    const build = (tl: gsap.core.Timeline) =>
      tl
        .from(q("[data-line]"), { yPercent: 40, autoAlpha: 0, stagger: 0.15, duration: 0.5 })
        .from(q("[data-machine]"), { autoAlpha: 0, y: 40, duration: 0.4 }, "<0.2")
        .fromTo(
          q("[data-reel]"),
          // y: 0 stops GSAP from also reading the CSS end offset as pixels.
          { yPercent: 0, y: 0 },
          { yPercent: (_: number, el: Element) => Number((el as HTMLElement).dataset.end), duration: 1.2, stagger: 0.25, ease: "power2.inOut" },
        )
        .from(q("[data-stamp]"), { autoAlpha: 0, scale: 2.2, rotate: -30, duration: 0.3, ease: "back.out(3)" })
        .from(q("[data-bubble]"), { autoAlpha: 0, y: 20, scale: 0.9, duration: 0.3 });
    mm.add(MQ.desktop, () => {
      build(gsap.timeline({ scrollTrigger: { ...pinRange(pin.current!), scrub: 0.6 } }));
    });
    mm.add(MQ.mobile, () => {
      build(gsap.timeline({ scrollTrigger: { trigger: root.current, start: "top 65%" } }));
    });
    return () => mm.revert();
  });

  return (
    <div ref={pin} className="pin" style={cssVars({ "--pin": "150svh" })}>
      <section ref={root} id="problem" className={s.section} aria-labelledby="problem-title">
        <div className={s.media}>
          <Picture set="01-porky-bad-night" src={problemImg} alt={copy.problem.imageAlt} fill placeholder="blur" sizes="100vw" className={s.photo} />
          <div className={s.wash} aria-hidden="true" />
          <div className={s.scrim} aria-hidden="true" />
        </div>
        <div className={s.copy}>
          <Eyebrow data-line>{copy.problem.eyebrow}</Eyebrow>
          <h2 id="problem-title" className={s.title}>
            {copy.problem.title.map((line) => (
              <Chrome key={line} data-line>
                {line}
              </Chrome>
            ))}
          </h2>
          <p className={s.lede} data-line>
            {copy.problem.line}
          </p>
          <SlotMachine />
          <Bubble who="porky" data-bubble>
            {copy.problem.porky}
          </Bubble>
        </div>
      </section>
    </div>
  );
}
