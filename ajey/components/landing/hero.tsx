"use client";
import { useRef } from "react";
import heroImg from "@/public/landing/00-hero-golden-hour.jpg";
import { copy } from "@/lib/landing/copy";
import { gsap, MQ, SplitText, useGSAP } from "./gsap";
import { armSectionMotion } from "./motion";
import { Picture } from "./picture";
import Ticker from "./ticker";
import { ButtonLink, Chrome, NameTag, Neon, RetroGrid, chromeSplit, cssVars } from "./ui";
import s from "./hero.module.css";

// Name-tag anchors in % of the photo. Django's tag grows right from his hat; Porky's grows left from his cap.
const TAGS = [
  { who: "django", x: 15, y: 25, shift: "0%" },
  { who: "porky", x: 87, y: 28, shift: "-100%" },
] as const;

export default function Hero() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      const intro = (short: boolean) => {
        document.documentElement.classList.add("motion-started");
        const title = q("[data-split]")[0] as HTMLElement;
        // The line being split is aria-hidden and the title carries a visually hidden copy, so SplitText must not add
        // its own aria-label: that attribute is not allowed on a plain span, which is what the chrome line is.
        const split = SplitText.create(q("[data-split-text]"), { type: "chars", tag: "span", charsClass: chromeSplit.char, aria: "none" });
        title.classList.add(chromeSplit.split);
        // Fixed positions keep the whole intro at ≈1.5s; mobile plays the same timeline faster (≈1s).
        // Once it has played, the sections below start setting themselves up as they come into reach.
        gsap
          .timeline({ defaults: { ease: "power3.out" }, onComplete: () => armSectionMotion() })
          .from(q("[data-zoom]"), { scale: 1.08, duration: 1.5, ease: "power2.out" }, 0)
          .to(q("[data-cover]"), { autoAlpha: 0, duration: 0.25 }, 0.15)
          .set(title, { visibility: "inherit" }, 0.35)
          .from(split.chars, { yPercent: 120, rotate: 8, autoAlpha: 0, duration: 0.45, stagger: 0.02, ease: "back.out(2)" }, 0.35)
          .set(q("[data-flicker]"), { visibility: "inherit", opacity: 0 }, 0.75)
          .to(q("[data-flicker]"), { keyframes: { opacity: [0, 1, 0.15, 1, 0.4, 1] }, duration: 0.6, ease: "none" }, 0.75)
          .from(q("[data-tag]"), { autoAlpha: 0, scale: 0.6, duration: 0.35, stagger: 0.1, ease: "back.out(3)" }, "<0.1")
          .from(q("[data-rise]"), { autoAlpha: 0, y: 18, duration: 0.45, stagger: 0.08 }, "<0.1")
          .from(q("[data-ticker]"), { autoAlpha: 0, yPercent: 100, duration: 0.45 }, "<0.15")
          .timeScale(short ? 1.5 : 1);
        return () => {
          split.revert();
          title.classList.remove(chromeSplit.split);
        };
      };
      mm.add(MQ.desktop, () => {
        const undo = intro(false);
        gsap.to(q("[data-scroll]"), {
          scale: 1.15,
          ease: "none",
          scrollTrigger: { trigger: root.current, start: "top top", end: "bottom top", scrub: true },
        });
        gsap.to(q("[data-copy]"), {
          yPercent: -25,
          autoAlpha: 0,
          ease: "none",
          scrollTrigger: { trigger: root.current, start: "top top", end: "55% top", scrub: true },
        });
        return undo;
      });
      mm.add(MQ.mobile, () => intro(true));
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="top" className={s.hero} aria-labelledby="hero-title">
      <div className={s.stage}>
        <div className={s.scroll} data-scroll>
          <div className={s.zoom} data-zoom>
            <Picture set="00-hero-golden-hour" src={heroImg} alt={copy.hero.imageAlt} fill priority placeholder="blur" sizes="100vw" className={s.photo} />
            <div className={s.wash} aria-hidden="true" />
          </div>
        </div>
        {TAGS.map((tag) => (
          <NameTag
            key={tag.who}
            who={tag.who}
            className={s.tag}
            style={cssVars({ "--x": tag.x, "--y": tag.y, "--shift": tag.shift })}
            data-intro
            data-tag
          />
        ))}
      </div>
      <div className={s.fade} aria-hidden="true" />
      <RetroGrid className={s.grid} />
      <div className={s.copy} data-copy>
        <h1 id="hero-title" className={s.title}>
          <Chrome className={s.top} data-intro data-split>
            <span className="sr-only">{copy.hero.title}</span>
            <span aria-hidden="true" data-split-text>
              {copy.hero.title}
            </span>
          </Chrome>
          <Neon className={s.punch} data-intro data-flicker>
            {copy.hero.punch}
          </Neon>
        </h1>
        <p className={s.sub} data-intro data-rise>
          {copy.hero.sub}
        </p>
        <div className={s.ctas} data-intro data-rise>
          <ButtonLink href="/app">{copy.hero.primary} ↗</ButtonLink>
          <ButtonLink href="#hosts" variant="secondary">
            {copy.hero.secondary} ↓
          </ButtonLink>
        </div>
      </div>
      <div className={s.ticker} data-intro data-ticker>
        <Ticker />
      </div>
      <div className={s.cover} data-cover aria-hidden="true">
        ▶ PLAY
      </div>
    </section>
  );
}
