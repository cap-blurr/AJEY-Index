"use client";
import { useRef } from "react";
import { copy } from "@/lib/landing/copy";
import { formatChange, formatPrice } from "@/lib/landing/market-feed";
import { useLiveMarket } from "./live-market";
import { gsap, MQ, ScrollTrigger } from "./gsap";
import { useSectionMotion } from "./motion";
import LogoChip from "./logo-chip";
import { Bubble, ButtonLink, Chrome, Eyebrow } from "./ui";
import s from "./proof.module.css";

export default function Proof() {
  const { feed, status } = useLiveMarket();
  const root = useRef<HTMLElement>(null);
  const half = Math.ceil(feed.logos.length / 2);
  const rows = [feed.logos.slice(0, half), feed.logos.slice(half)];

  useSectionMotion(root, () => {
    const q = gsap.utils.selector(root);
    const mm = gsap.matchMedia();
    const enter = (velocity: boolean) => {
      const count = q("[data-count]")[0] as HTMLElement | undefined;
      const target = Number(count?.dataset.value ?? 0);
      const counter = { v: 0 };
      gsap
        .timeline({ scrollTrigger: { trigger: root.current, start: "top 70%" } })
        .to(counter, {
          v: target,
          duration: 1.4,
          ease: "power2.out",
          onUpdate: () => {
            if (count) count.textContent = Math.round(counter.v).toLocaleString("en-US");
          },
        })
        .from(q("[data-top-row]"), { autoAlpha: 0, x: -24, stagger: 0.07, duration: 0.4 }, 0.3)
        .from(q("[data-bubble]"), { autoAlpha: 0, y: 16, duration: 0.35 }, ">-0.1");
      const loops = q("[data-marquee]").map((track, i) =>
        gsap.fromTo(track, { xPercent: i % 2 ? -50 : 0 }, { xPercent: i % 2 ? 0 : -50, duration: 45, ease: "none", repeat: -1, paused: true }),
      );
      const speed = { t: 1 };
      const apply = () => loops.forEach((loop) => loop.timeScale(speed.t));
      ScrollTrigger.create({
        trigger: root.current,
        start: "top bottom",
        end: "bottom top",
        // The marquees only move while the board is on screen; off screen they would cost a frame of style work for nothing.
        onToggle: (self) => loops.forEach((loop) => loop.paused(!self.isActive)),
        onUpdate: velocity
          ? (self) => {
              gsap.to(speed, {
                t: 1 + Math.min(Math.abs(self.getVelocity()) / 400, 5),
                duration: 0.2,
                overwrite: true,
                onUpdate: apply,
                onComplete: () => {
                  gsap.to(speed, { t: 1, duration: 0.9, overwrite: true, onUpdate: apply });
                },
              });
            }
          : undefined,
      });
    };
    mm.add(MQ.desktop, () => enter(true));
    mm.add(MQ.mobile, () => enter(false));
    return () => mm.revert();
  });

  return (
    <section ref={root} id="board" className={s.section} aria-labelledby="board-title">
      <div className={s.head}>
        <Eyebrow>{copy.board.eyebrow}</Eyebrow>
        <h2 id="board-title" className={s.title}>
          <span key={feed.aj500Count} className={s.count} data-count data-value={feed.aj500Count}>
            {feed.aj500Count.toLocaleString("en-US")}
          </span>
          <Chrome className={s.titleText}>{copy.board.title}</Chrome>
        </h2>
        {status === "unavailable" && <p className={s.status}>{copy.board.unavailable}</p>}
      </div>
      <div className={s.marquees} aria-hidden="true">
        {rows.map((row, r) => (
          <div key={r} className={s.marquee}>
            <div className={s.track} data-marquee>
              {[0, 1].map((dupe) => (
                <div key={dupe} className={s.group}>
                  {row.map((logo, i) => (
                    <span key={`${logo.symbol}-${i}`} className={s.logoItem}>
                      <LogoChip symbol={logo.symbol} icon={logo.icon} size={52} />
                      <span>{logo.symbol}</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={s.board}>
        <table className={s.table}>
          <caption className={s.caption}>{copy.board.topTitle}</caption>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Token</th>
              <th scope="col">Price</th>
              <th scope="col">24h</th>
              <th scope="col">Weight</th>
            </tr>
          </thead>
          <tbody>
            {feed.top.map((row, i) => {
              const change = formatChange(row.change24h);
              return (
                <tr key={`${row.symbol}-${i}`} data-top-row>
                  <td>{i + 1}</td>
                  <th scope="row">{row.symbol}</th>
                  <td>{formatPrice(row.price) ?? "—"}</td>
                  <td className={change ? s[change.direction] : undefined}>{change?.text ?? "—"}</td>
                  <td>{(row.weight * 100).toFixed(2)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className={s.side}>
          <Bubble who="porky" data-bubble>
            {copy.board.porky}
          </Bubble>
          <ButtonLink href="/app">{copy.board.cta} →</ButtonLink>
          <p className={s.fine}>{copy.board.fine}</p>
        </div>
      </div>
    </section>
  );
}
