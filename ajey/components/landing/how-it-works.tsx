"use client";
import { useRef } from "react";
import { copy, hosts } from "@/lib/landing/copy";
import { useLiveMarket } from "./live-market";
import { MQ } from "./mq";
import { pinRange, useSectionMotion } from "./motion";
import LogoChip from "./logo-chip";
import { Bubble, ButtonLink, Chrome, Eyebrow, Face, cssVars, cx } from "./ui";
import s from "./how-it-works.module.css";

const FAN = [-10, 0, 10];
type RowState = "kept" | "out" | "in";

/** Illustrative rebalance: two real top symbols stay, made-up coins leave and arrive. */
function rebalanceRows(kept: string[]): { symbol: string; state: RowState }[] {
  return [
    { symbol: kept[0] ?? "BONK", state: "kept" },
    { symbol: "$GHOST", state: "out" },
    { symbol: kept[1] ?? "WIF", state: "kept" },
    { symbol: "$FRESH", state: "in" },
    { symbol: "$RUGPULL", state: "out" },
    { symbol: "$NEXTUP", state: "in" },
  ];
}

function Arrow({ index }: { index: number }) {
  return (
    <svg className={s.arrow} viewBox="0 0 120 40" aria-hidden="true">
      <path data-arrow={index} d="M4 20 C 40 4, 80 4, 112 20 M100 10 L112 20 L100 30" />
    </svg>
  );
}

function MarkIcon({ kind }: { kind: "old" | "ajey" }) {
  if (kind === "old") {
    return (
      <svg className={cx(s.mark, s.markOld)} viewBox="0 0 16 16" aria-hidden="true">
        <path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" />
      </svg>
    );
  }
  return (
    <svg className={cx(s.mark, s.markAjey)} viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.2 8.4l3.1 3.1 6.5-6.8" />
    </svg>
  );
}

export default function HowItWorks() {
  const { feed } = useLiveMarket();
  const root = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const versusRef = useRef<HTMLElement>(null);
  const { pick, hold, rules, versus } = copy.how;
  const rows = rebalanceRows(feed.ticker.map((r) => r.symbol));

  useSectionMotion(root, ({ gsap }) => {
    const q = gsap.utils.selector(root);
    const mm = gsap.matchMedia();
    const step = (i: number, tl: gsap.core.Timeline, reveal = true) => {
      if (reveal) tl.from(q(`[data-step="${i}"]`), { autoAlpha: 0, y: 40, duration: 0.4 });
      if (i === 0) tl.from(q("[data-fan]"), { rotation: 0, x: 0, duration: 0.6, stagger: 0.05 }, "<0.15");
      if (i === 1)
        tl.from(q("[data-coin]"), { rotationY: -360, duration: 0.9, ease: "power2.out" }, "<0.1")
          .from(q("[data-orbit]"), { scale: 0, autoAlpha: 0, duration: 0.3, stagger: 0.05, ease: "back.out(2)" }, "<0.1")
          .from(q("[data-soon]"), { autoAlpha: 0, y: 12, duration: 0.3 });
      if (i === 2)
        tl.from(q("[data-strike]"), { scaleX: 0, duration: 0.3, stagger: 0.2 }, "<0.15")
          .from(q('[data-row="in"]'), { autoAlpha: 0, x: 30, duration: 0.3, stagger: 0.2 }, "<0.1");
      return tl;
    };
    mm.add(MQ.desktop, () => {
      const tl = gsap.timeline({ scrollTrigger: { ...pinRange(pin.current!), scrub: 0.6 } });
      // Step 1 is already showing when the pin starts (and where the nav link lands); its cards still fan out.
      step(0, tl, false);
      tl.from(q('[data-arrow="0"]'), { drawSVG: 0, duration: 0.4 });
      step(1, tl);
      tl.from(q('[data-arrow="1"]'), { drawSVG: 0, duration: 0.4 });
      step(2, tl);
      tl.from(q("[data-closing]"), { autoAlpha: 0, y: 16, duration: 0.3 });
    });
    mm.add(MQ.mobile, () => {
      [0, 1, 2].forEach((i) => step(i, gsap.timeline({ scrollTrigger: { trigger: q(`[data-step="${i}"]`)[0], start: "top 78%" } })));
      gsap.from(q("[data-closing]"), { autoAlpha: 0, y: 16, duration: 0.4, scrollTrigger: { trigger: q("[data-closing]")[0], start: "top 88%" } });
    });
    return () => mm.revert();
  });

  useSectionMotion(versusRef, ({ gsap }) => {
    const q = gsap.utils.selector(versusRef);
    gsap.from(q("[data-versus-reveal]"), {
      autoAlpha: 0,
      y: 22,
      duration: 0.55,
      stagger: 0.08,
      ease: "power3.out",
      scrollTrigger: { trigger: versusRef.current, start: "top 78%" },
    });
  });

  return (
    <>
      <div ref={pin} className="pin" style={cssVars({ "--pin": "250svh" })}>
        <section ref={root} id="how" className={s.section} aria-labelledby="how-title">
          <div className={s.head}>
            <Eyebrow>{copy.how.eyebrow}</Eyebrow>
            <h2 id="how-title">
              <Chrome className={s.title}>{copy.how.title}</Chrome>
            </h2>
          </div>
          <ol className={s.steps}>
            <li className={s.step} data-step="0">
              <div className={s.visual}>
                <div className={s.fan}>
                  {feed.indexes.slice(0, 3).map((index, i) => (
                    <div key={index.id} className={s.indexCard} data-fan style={cssVars({ "--r": `${FAN[i] ?? 0}deg`, "--dx": `${(i - 1) * 42}%` })}>
                      <b>{index.ticker}</b>
                      <span>{index.name}</span>
                      <small>{index.count} memes</small>
                    </div>
                  ))}
                </div>
              </div>
              <h3 className={s.stepTitle}>
                <span className={s.num}>1</span>
                {pick.title}
              </h3>
              <p className={s.stepText}>{pick.text}</p>
              <Arrow index={0} />
            </li>
            <li className={s.step} data-step="1">
              <div className={s.visual}>
                <div className={s.orbit}>
                  {feed.logos.slice(0, 8).map((logo, i) => (
                    <span key={`${logo.symbol}-${i}`} className={s.orbitSlot} style={cssVars({ "--a": `${i * 45}deg` })}>
                      <span className={s.orbitItem} data-orbit>
                        <LogoChip symbol={logo.symbol} icon={logo.icon} size={40} />
                      </span>
                    </span>
                  ))}
                  <div className={s.coin} data-coin>
                    <span>CULT20</span>
                  </div>
                </div>
              </div>
              <h3 className={s.stepTitle}>
                <span className={s.num}>2</span>
                {hold.title}
                <span className={s.liveBadge}>{hold.badge}</span>
              </h3>
              <p className={s.stepText}>{hold.text}</p>
              <Bubble who="porky" data-soon>
                {hold.porky}
              </Bubble>
              <Arrow index={1} />
            </li>
            <li className={s.step} data-step="2">
              <div className={s.visual}>
                <div>
                  <ul className={s.list}>
                    {rows.map((row, i) => (
                      <li key={`${row.symbol}-${i}`} className={cx(s.row, row.state !== "kept" && s[row.state])} data-row={row.state}>
                        <span>{row.symbol}</span>
                        {row.state === "out" && (
                          <>
                            <span className={s.strike} data-strike aria-hidden="true" />
                            <em>OUT</em>
                          </>
                        )}
                        {row.state === "in" && <em>NEW</em>}
                      </li>
                    ))}
                  </ul>
                  <p className={s.note}>{rules.note}</p>
                </div>
              </div>
              <h3 className={s.stepTitle}>
                <span className={s.num}>3</span>
                {rules.title}
              </h3>
              <p className={s.stepText}>{rules.text}</p>
            </li>
          </ol>
          <Bubble who="porky" className={s.closing} data-closing>
            {copy.how.porky}
          </Bubble>
        </section>
      </div>

      <section ref={versusRef} id="why-ajey" className={s.versus} aria-labelledby="versus-title">
        <div className={s.versusInner}>
          <div className={s.versusHead} data-versus-reveal>
            <h2 id="versus-title">
              <Chrome className={s.versusTitle}>{versus.title}</Chrome>
            </h2>
            <p className={s.versusSub}>{versus.sub}</p>
          </div>

          <div className={s.banter} data-versus-reveal>
            <article className={cx(s.speaker, s.speakerDjango)}>
              <div className={s.speakerHead}>
                <Face who="django" size={52} />
                <div>
                  <span className={s.speakerRole}>{hosts.django.role}</span>
                  <h3 className={s.speakerName}>{hosts.django.name}</h3>
                </div>
              </div>
              <p className={s.speakerQuote}>&ldquo;{versus.djangoPitch}&rdquo;</p>
            </article>

            <article className={cx(s.speaker, s.speakerPorky)}>
              <div className={s.speakerHead}>
                <Face who="porky" size={52} />
                <div>
                  <span className={s.speakerRole}>{hosts.porky.role}</span>
                  <h3 className={s.speakerName}>{hosts.porky.name}</h3>
                </div>
              </div>
              <p className={s.speakerQuote}>&ldquo;{versus.porkyReply}&rdquo;</p>
            </article>
          </div>

          <div className={s.ledgerWrap} data-versus-reveal>
            <table className={s.ledger}>
              <caption className="sr-only">Comparison between traditional single-coin memecoin trading and AjeyMarkets vaults</caption>
              <thead>
                <tr>
                  <th scope="col">Dimension</th>
                  <th scope="col" className={s.colOld}>{versus.oldLabel}</th>
                  <th scope="col" className={s.colAjey}>{versus.newLabel}</th>
                </tr>
              </thead>
              <tbody>
                {versus.rows.map((item) => (
                  <tr key={item.axis}>
                    <th scope="row" className={s.axisCell}>{item.axis}</th>
                    <td className={s.oldCell} data-label={versus.oldLabel}>
                      <span className={s.cellLine}>
                        <MarkIcon kind="old" />
                        <span>{item.old}</span>
                      </span>
                    </td>
                    <td className={s.ajeyCell} data-label={versus.newLabel}>
                      <span className={s.cellLine}>
                        <MarkIcon kind="ajey" />
                        <span>{item.ajey}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={s.versusFoot} data-versus-reveal>
            <ButtonLink href="/app">{versus.cta} &rarr;</ButtonLink>
            <p className={s.versusAttr}>{versus.attribution}</p>
          </div>
        </div>
      </section>
    </>
  );
}
