"use client";
import { useRef } from "react";
import djangoImg from "@/public/landing/03-django-portrait.jpg";
import porkyImg from "@/public/landing/04-porky-portrait.jpg";
import { copy, hosts, type Who } from "@/lib/landing/copy";
import { gsap, MQ } from "./gsap";
import { useSectionMotion } from "./motion";
import { Picture } from "./picture";
import { Chrome, Eyebrow, cssVars, cx } from "./ui";
import s from "./hosts.module.css";

const PORTRAITS = { django: { src: djangoImg, set: "03-django-portrait" }, porky: { src: porkyImg, set: "04-porky-portrait" } } as const;

function HostCard({ who }: { who: Who }) {
  const host = hosts[who];
  return (
    <article className={cx(s.card, s[who])} data-card={who} aria-labelledby={`host-${who}`}>
      <div className={s.tilt} data-tilt>
        <div className={s.inner}>
          <div className={s.portrait}>
            {/* The card is min(400px, 100%) wide, so the photo never exceeds 400px; below 432px it tracks the viewport. */}
            <Picture set={PORTRAITS[who].set} src={PORTRAITS[who].src} alt={host.imageAlt} fill placeholder="blur" sizes="(max-width: 432px) 92vw, 400px" className={s.photo} />
            <span className={s.role}>{host.role}</span>
          </div>
          <div className={s.body}>
            <h3 id={`host-${who}`} className={s.name}>
              {host.name}
            </h3>
            <dl className={s.stats}>
              {host.stats.map(([label, value]) => (
                <div key={label} className={s.stat}>
                  <dt>{label}</dt>
                  <dd>
                    <span className={s.bar} style={cssVars({ "--v": `${value}%` })} aria-hidden="true" />
                    <span>{value}</span>
                  </dd>
                </div>
              ))}
            </dl>
            <p className={s.bio}>{host.bio}</p>
            <p className={s.quote}>“{host.quote}”</p>
            {host.handle && (
              <a className={s.x} href={`https://x.com/${host.handle}`} target="_blank" rel="noopener noreferrer">
                @{host.handle} on X ↗
              </a>
            )}
          </div>
          <div className={s.foil} aria-hidden="true" />
        </div>
      </div>
    </article>
  );
}

export default function Hosts() {
  const root = useRef<HTMLElement>(null);
  useSectionMotion(root, () => {
    const q = gsap.utils.selector(root);
    const mm = gsap.matchMedia();
    mm.add(MQ.desktop, () => {
      const enter = { trigger: root.current, start: "top 65%" };
      gsap.from(q('[data-card="django"]'), { x: -140, rotation: -8, autoAlpha: 0, duration: 0.9, ease: "power3.out", scrollTrigger: enter });
      gsap.from(q('[data-card="porky"]'), { x: 140, rotation: 8, autoAlpha: 0, duration: 0.9, ease: "power3.out", scrollTrigger: enter });
      gsap.from(q("[data-vs]"), { scale: 0, autoAlpha: 0, duration: 0.5, delay: 0.5, ease: "back.out(3)", scrollTrigger: enter });
    });
    mm.add(MQ.mobile, () => {
      q("[data-card]").forEach((card) => {
        gsap.from(card, { y: 40, autoAlpha: 0, duration: 0.7, scrollTrigger: { trigger: card, start: "top 82%" } });
      });
    });
    mm.add(`${MQ.desktop} and (hover: hover) and (pointer: fine)`, () => {
      const cleanups = (q("[data-tilt]") as HTMLElement[]).map((el) => {
        gsap.set(el, { transformPerspective: 900 });
        const rotateX = gsap.quickTo(el, "rotationX", { duration: 0.4, ease: "power3" });
        const rotateY = gsap.quickTo(el, "rotationY", { duration: 0.4, ease: "power3" });
        const move = (e: PointerEvent) => {
          const r = el.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width;
          const py = (e.clientY - r.top) / r.height;
          rotateY((px - 0.5) * 20);
          rotateX((0.5 - py) * 20);
          el.style.setProperty("--mx", `${px * 100}%`);
          el.style.setProperty("--my", `${py * 100}%`);
        };
        const leave = () => {
          rotateX(0);
          rotateY(0);
        };
        el.addEventListener("pointermove", move);
        el.addEventListener("pointerleave", leave);
        return () => {
          el.removeEventListener("pointermove", move);
          el.removeEventListener("pointerleave", leave);
        };
      });
      return () => cleanups.forEach((cleanup) => cleanup());
    });
    return () => mm.revert();
  });

  return (
    <section ref={root} id="hosts" className={s.section} aria-labelledby="hosts-title">
      <div className={s.head}>
        <Eyebrow>{copy.hostsSection.eyebrow}</Eyebrow>
        <h2 id="hosts-title">
          <Chrome className={s.title}>{copy.hostsSection.title}</Chrome>
        </h2>
        <p className={s.sub}>{copy.hostsSection.sub}</p>
      </div>
      <div className={s.cards}>
        <HostCard who="django" />
        <span className={s.vs} data-vs aria-hidden="true">
          VS
        </span>
        <HostCard who="porky" />
      </div>
    </section>
  );
}
