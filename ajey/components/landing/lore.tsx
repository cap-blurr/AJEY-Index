"use client";
import type { StaticImageData } from "next/image";
import { useRef } from "react";
import wakesDjango from "@/public/landing/07a-lore-django-wakes.jpg";
import wakesPorky from "@/public/landing/07b-lore-porky-wakes.jpg";
import nightShift from "@/public/landing/08-lore-night-shift.jpg";
import madeIt from "@/public/landing/10-pool-daylight-original.jpg";
import { copy } from "@/lib/landing/copy";
import type { ImageName } from "@/lib/landing/images.gen";
import { gsap, MQ } from "./gsap";
import { pinRange, useSectionMotion } from "./motion";
import { Picture } from "./picture";
import { Chrome, Eyebrow, cssVars } from "./ui";
import s from "./lore.module.css";

// One entry per copy.lore.cards item, in the same order. A photo is min(46svh, 380px) tall on desktop,
// so its width is at most 380px times its ratio; on phones a pair shares the card and a single photo fills it.
const PHOTOS: { src: StaticImageData; set: ImageName; ratio: string; sizes: string }[][] = [
  [
    { src: wakesDjango, set: "07a-lore-django-wakes", ratio: "4 / 5", sizes: "(min-width: 900px) 304px, 45vw" },
    { src: wakesPorky, set: "07b-lore-porky-wakes", ratio: "4 / 5", sizes: "(min-width: 900px) 304px, 45vw" },
  ],
  [{ src: nightShift, set: "08-lore-night-shift", ratio: "4 / 3", sizes: "(min-width: 900px) 507px, 90vw" }],
  [{ src: madeIt, set: "10-pool-daylight-original", ratio: "16 / 9", sizes: "(min-width: 900px) 676px, 90vw" }],
];
const TILTS = [-3, 2.5, -2];

export default function Lore() {
  const root = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLOListElement>(null);
  // How far the row of cards has to pan: its full width minus the viewport.
  const distance = () => (track.current ? Math.max(0, track.current.scrollWidth - document.documentElement.clientWidth) : 0);

  useSectionMotion(
    root,
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      mm.add(MQ.desktop, () => {
        const pan = gsap.to(track.current, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: { ...pinRange(pin.current!), scrub: 1, invalidateOnRefresh: true },
        });
        q("[data-card]").forEach((card, i) => {
          gsap.fromTo(
            card,
            { rotation: TILTS[i] ?? 0 },
            { rotation: 0, ease: "none", scrollTrigger: { trigger: card, containerAnimation: pan, start: "left 85%", end: "center 55%", scrub: true } },
          );
        });
      });
      mm.add(MQ.mobile, () => {
        q("[data-card]").forEach((card) => {
          gsap.from(card, { autoAlpha: 0, y: 40, duration: 0.7, scrollTrigger: { trigger: card, start: "top 82%" } });
        });
      });
      return () => mm.revert();
    },
    () => {
      // The pan distance is the pin distance. Written to CSS up front (and again before every refresh),
      // so the wrapper reserves the scroll room long before the timeline that scrubs it exists.
      pin.current?.style.setProperty("--pin", `${window.matchMedia(MQ.desktop).matches ? distance() : 0}px`);
    },
  );

  return (
    <div ref={pin} className="pin">
      <section ref={root} id="lore" className={s.section} aria-labelledby="lore-title">
        <div className={s.head}>
          <Eyebrow>{copy.lore.eyebrow}</Eyebrow>
          <h2 id="lore-title">
            <Chrome className={s.title}>{copy.lore.title}</Chrome>
          </h2>
        </div>
        <div className={s.viewport}>
          <ol ref={track} className={s.track} data-track>
            {copy.lore.cards.map((card, i) => (
              <li key={card.caption} className={s.card} data-card style={cssVars({ "--tilt": `${TILTS[i] ?? 0}deg` })}>
                <figure className={s.polaroid}>
                  <div className={s.photos}>
                    {PHOTOS[i].map((photo, j) => (
                      <div key={j} className={s.photo} style={cssVars({ "--ratio": photo.ratio })}>
                        <Picture set={photo.set} src={photo.src} alt={card.alts[j] ?? ""} fill placeholder="blur" sizes={photo.sizes} className={s.img} />
                        <span className={s.stamp} aria-hidden="true">
                          {card.stamps[j] ?? card.stamps[0]}
                        </span>
                      </div>
                    ))}
                  </div>
                  <figcaption className={s.caption}>{card.caption}</figcaption>
                </figure>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
