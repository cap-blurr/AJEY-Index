"use client";
import Image, { type StaticImageData } from "next/image";
import { useRef } from "react";
import wakesDjango from "@/public/landing/07a-lore-django-wakes.jpg";
import wakesPorky from "@/public/landing/07b-lore-porky-wakes.jpg";
import nightShift from "@/public/landing/08-lore-night-shift.jpg";
import madeIt from "@/public/landing/10-pool-daylight-original.jpg";
import { copy } from "@/lib/landing/copy";
import { gsap, MQ, useGSAP } from "./gsap";
import { Chrome, Eyebrow, cssVars } from "./ui";
import s from "./lore.module.css";

// One entry per copy.lore.cards item, in the same order.
const PHOTOS: { src: StaticImageData; ratio: string }[][] = [
  [{ src: wakesDjango, ratio: "4 / 5" }, { src: wakesPorky, ratio: "4 / 5" }],
  [{ src: nightShift, ratio: "4 / 3" }],
  [{ src: madeIt, ratio: "16 / 9" }],
];
const TILTS = [-3, 2.5, -2];

export default function Lore() {
  const root = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      const q = gsap.utils.selector(root);
      const mm = gsap.matchMedia();
      mm.add(MQ.desktop, () => {
        const track = q("[data-track]")[0] as HTMLElement;
        // One long row only while the pan exists; without it the cards stay wrapped and reachable.
        track.classList.add(s.row);
        const distance = () => Math.max(0, track.scrollWidth - document.documentElement.clientWidth);
        const pan = gsap.to(track, {
          x: () => -distance(),
          ease: "none",
          scrollTrigger: { trigger: root.current, start: "top top", end: () => `+=${distance()}`, pin: true, scrub: 1, invalidateOnRefresh: true },
        });
        q("[data-card]").forEach((card, i) => {
          gsap.fromTo(
            card,
            { rotation: TILTS[i] ?? 0 },
            { rotation: 0, ease: "none", scrollTrigger: { trigger: card, containerAnimation: pan, start: "left 85%", end: "center 55%", scrub: true } },
          );
        });
        return () => track.classList.remove(s.row);
      });
      mm.add(MQ.mobile, () => {
        q("[data-card]").forEach((card) => {
          gsap.from(card, { autoAlpha: 0, y: 40, duration: 0.7, scrollTrigger: { trigger: card, start: "top 82%" } });
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section ref={root} id="lore" className={s.section} aria-labelledby="lore-title">
      <div className={s.head}>
        <Eyebrow>{copy.lore.eyebrow}</Eyebrow>
        <h2 id="lore-title">
          <Chrome className={s.title}>{copy.lore.title}</Chrome>
        </h2>
      </div>
      <div className={s.viewport}>
        <ol className={s.track} data-track>
          {copy.lore.cards.map((card, i) => (
            <li key={card.caption} className={s.card} data-card style={cssVars({ "--tilt": `${TILTS[i] ?? 0}deg` })}>
              <figure className={s.polaroid}>
                <div className={s.photos}>
                  {PHOTOS[i].map((photo, j) => (
                    <div key={j} className={s.photo} style={cssVars({ "--ratio": photo.ratio })}>
                      <Image src={photo.src} alt={card.alts[j] ?? ""} fill placeholder="blur" sizes="(min-width: 900px) 40vw, 90vw" className={s.img} />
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
  );
}
