"use client";
import { useRef } from "react";
import carImg from "@/public/landing/09-sendoff-convertible.jpg";
import { copy, social } from "@/lib/landing/copy";
import { gsap, MQ } from "./gsap";
import { pinRange, useSectionMotion } from "./motion";
import { Picture } from "./picture";
import { ButtonLink, Chrome, RetroGrid, cssVars } from "./ui";
import s from "./sendoff.module.css";

export default function SendOff() {
  const root = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  useSectionMotion(root, () => {
    const q = gsap.utils.selector(root);
    const mm = gsap.matchMedia();
    const shine = () =>
      gsap.fromTo(q("[data-shine]"), { backgroundPosition: "100% 0%, 0% 0%" }, { backgroundPosition: "0% 0%, 0% 0%", duration: 1.1, ease: "power2.inOut" });
    mm.add(MQ.desktop, () => {
      gsap
        .timeline({ scrollTrigger: { ...pinRange(pin.current!), scrub: 0.8 } })
        .fromTo(q("[data-pan]"), { xPercent: 6 }, { xPercent: -6, ease: "none", duration: 1 }, 0)
        .fromTo(q("[data-streaks]"), { backgroundPositionX: "0px" }, { backgroundPositionX: "-2400px", ease: "none", duration: 1 }, 0)
        .from(q("[data-rise]"), { autoAlpha: 0, y: 30, stagger: 0.1, duration: 0.3 }, 0.45)
        .add(shine(), 0.7);
    });
    mm.add(MQ.mobile, () => {
      gsap
        .timeline({ scrollTrigger: { trigger: q("[data-copy]")[0], start: "top 80%" } })
        .from(q("[data-rise]"), { autoAlpha: 0, y: 24, stagger: 0.1, duration: 0.5 })
        .add(shine(), 0.2);
    });
    return () => mm.revert();
  });

  return (
    <div ref={pin} className="pin" style={cssVars({ "--pin": "150svh" })}>
      <section ref={root} id="join" className={s.section} aria-labelledby="join-title">
        <div className={s.media}>
          <div className={s.pan} data-pan>
            <Picture set="09-sendoff-convertible" src={carImg} alt={copy.sendoff.imageAlt} fill placeholder="blur" sizes="100vw" className={s.photo} />
          </div>
          <div className={s.wash} aria-hidden="true" />
          <div className={s.streaks} data-streaks aria-hidden="true" />
          <div className={s.fade} aria-hidden="true" />
        </div>
        <div className={s.copy} data-copy>
          <RetroGrid className={s.grid} />
          <h2 id="join-title" data-rise>
            <Chrome className={s.title} data-shine>
              {copy.sendoff.title}
            </Chrome>
          </h2>
          <div className={s.ctas} data-rise>
            <ButtonLink href="/app">{copy.sendoff.primary} →</ButtonLink>
            {social.pod && (
              <ButtonLink href={`https://x.com/${social.pod}`} variant="secondary" target="_blank" rel="noopener noreferrer">
                {copy.sendoff.x} ↗
              </ButtonLink>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
