"use client";
import { useRef } from "react";
import { copy, hosts } from "@/lib/landing/copy";
import { useLiveMarket } from "./live-market";
import { useSectionMotion } from "./motion";
import LogoChip from "./logo-chip";
import { Bubble, ButtonLink, Chrome, Eyebrow, Face, cx } from "./ui";
import s from "./how-it-works.module.css";

function SolMark({ id }: { id: string }) {
  return (
    <svg className={s.solSvg} viewBox="0 0 36 30" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="2" y1="2" x2="34" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00e5ff" />
          <stop offset="55%" stopColor="#19d27c" />
          <stop offset="100%" stopColor="#ff2e88" />
        </linearGradient>
      </defs>
      <path d="M6.4 21.8a1.2 1.2 0 0 1 .85-.35h26.15a.6.6 0 0 1 .42 1.02l-4.22 4.18a1.2 1.2 0 0 1-.85.35H2.6a.6.6 0 0 1-.42-1.02l4.22-4.18Z" fill={`url(#${id})`} />
      <path d="M6.4 3.35A1.2 1.2 0 0 1 7.25 3h26.15a.6.6 0 0 1 .42 1.02L29.6 8.2a1.2 1.2 0 0 1-.85.35H2.6a.6.6 0 0 1-.42-1.02L6.4 3.35Z" fill={`url(#${id})`} />
      <path d="M29.6 12.55a1.2 1.2 0 0 0-.85-.35H2.6a.6.6 0 0 0-.42 1.02l4.22 4.18a1.2 1.2 0 0 0 .85.35h26.15a.6.6 0 0 0 .42-1.02l-4.22-4.18Z" fill={`url(#${id})`} />
    </svg>
  );
}

function SolCoinVisual({ mode }: { mode: "in" | "out" }) {
  const isOut = mode === "out";
  return (
    <div className={s.diorama} aria-hidden="true">
      <div className={cx(s.solOrb, isOut ? s.solOrbOut : s.solOrbIn)}>
        <SolMark id={isOut ? "sol-grad-out" : "sol-grad-in"} />
      </div>
      <span className={cx(s.microTag, isOut ? s.microTagBull : s.microTagAqua)}>
        {isOut ? "◎ SOL ± RETURN" : "◎ ZAP SOL"}
      </span>
    </div>
  );
}

function BasketClusterVisual({ logos }: { logos: { symbol: string; icon: string | null }[] }) {
  const picks = logos.slice(0, 5);
  return (
    <div className={s.diorama} aria-hidden="true">
      <div className={s.basketCluster}>
        <div className={s.chipRow}>
          {picks.map((logo, i) => (
            <span key={`${logo.symbol}-${i}`} className={s.clusterChip}>
              <LogoChip symbol={logo.symbol} icon={logo.icon} size={32} />
            </span>
          ))}
        </div>
        <div className={s.basketCore}>
          <span className={s.basketTicker}>$CULT20</span>
          <span className={s.basketMeta}>1 BASKET TOKEN</span>
        </div>
      </div>
    </div>
  );
}

function PickMemesVisual({ logos }: { logos: { symbol: string; icon: string | null }[] }) {
  const picks = logos.length >= 9 ? logos.slice(5, 9) : logos.slice(0, 4);
  return (
    <div className={s.diorama} aria-hidden="true">
      <div className={s.pickTray}>
        <div className={s.pickChips}>
          {picks.map((logo, i) => (
            <span key={`${logo.symbol}-${i}`} className={s.pickChipWrap}>
              <LogoChip symbol={logo.symbol} icon={logo.icon} size={30} />
              <span className={s.pickCheck}>✓</span>
            </span>
          ))}
        </div>
        <span className={cx(s.microTag, s.microTagPink)}>YOUR $TICKER · 5–20 COINS</span>
      </div>
    </div>
  );
}

function ShareCardVisual() {
  return (
    <div className={s.diorama} aria-hidden="true">
      <div className={s.miniCard}>
        <div className={s.miniCardTop}>
          <span className={s.miniCardTicker}>$YOURS</span>
          <span className={s.miniCardGain}>+42% 24H</span>
        </div>
        <div className={s.miniCardRow}>
          <span className={s.miniSocialPill}>𝕏 Post</span>
          <span className={s.miniSocialPill}>🔗 Link</span>
          <span className={s.miniZapPill}>Zap SOL →</span>
        </div>
      </div>
    </div>
  );
}

function CreatorPayoutVisual() {
  return (
    <div className={s.diorama} aria-hidden="true">
      <div className={s.payoutBox}>
        <div className={s.payoutHead}>
          <span className={s.payoutPct}>60%</span>
          <span className={s.payoutBadge}>PAID IN SOL</span>
        </div>
        <div className={s.splitBar}>
          <span className={s.splitYou} />
          <span className={s.splitProto} />
        </div>
        <div className={s.splitLegend}>
          <span className={s.legendYou}>60% YOU</span>
          <span className={s.legendProto}>40% PROTOCOL</span>
        </div>
      </div>
    </div>
  );
}

function FlowConnector({ label, tone }: { label: string; tone: "aqua" | "bull" | "pink" | "sunset" }) {
  return (
    <div className={cx(s.connector, s[`tone_${tone}`])} aria-hidden="true">
      <span className={s.connectorLabel}>{label}</span>
      <svg className={s.connectorArrowH} viewBox="0 0 68 18" fill="none">
        <line x1="2" y1="9" x2="58" y2="9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="4 4" />
        <path d="M52 3.5 60 9l-8 5.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <svg className={s.connectorArrowV} viewBox="0 0 18 32" fill="none">
        <line x1="9" y1="2" x2="9" y2="24" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="3 3" />
        <path d="M4 20 9 27l5-7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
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
  const versusRef = useRef<HTMLElement>(null);
  const { investTrack, createTrack, versus } = copy.how;

  useSectionMotion(root, ({ gsap }) => {
    const q = gsap.utils.selector(root);
    gsap.from(q("[data-how-reveal]"), {
      autoAlpha: 0,
      y: 26,
      duration: 0.55,
      stagger: 0.12,
      ease: "power3.out",
      scrollTrigger: { trigger: root.current, start: "top 78%" },
    });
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
      <section ref={root} id="how" className={s.section} aria-labelledby="how-title">
        <div className={s.inner}>
          <div className={s.head} data-how-reveal>
            <Eyebrow>{copy.how.eyebrow}</Eyebrow>
            <h2 id="how-title">
              <Chrome className={s.title}>{copy.how.title}</Chrome>
            </h2>
            <p className={s.sub}>{copy.how.sub}</p>
          </div>

          <div className={s.tracks}>
            {/* Track 01 — Invest SOL in a ready-made meme basket */}
            <article className={cx(s.track, s.trackInvest)} data-how-reveal>
              <header className={s.trackHead}>
                <div className={s.trackIdentity}>
                  <span className={cx(s.trackNum, s.trackNumInvest)}>{investTrack.number}</span>
                  <h3 className={s.trackHeading}>{investTrack.heading}</h3>
                </div>
                <span className={cx(s.trackBadge, s.trackBadgeInvest)}>{investTrack.badge}</span>
              </header>

              <div className={s.pipeline}>
                <div className={s.node}>
                  <SolCoinVisual mode="in" />
                  <h4 className={s.nodeTitle}>{investTrack.steps[0].title}</h4>
                  <p className={s.nodeCaption}>{investTrack.steps[0].caption}</p>
                </div>

                <FlowConnector label={investTrack.arrows[0]} tone="aqua" />

                <div className={cx(s.node, s.nodeFocusInvest)}>
                  <BasketClusterVisual logos={feed.logos} />
                  <h4 className={s.nodeTitle}>{investTrack.steps[1].title}</h4>
                  <p className={s.nodeCaption}>{investTrack.steps[1].caption}</p>
                </div>

                <FlowConnector label={investTrack.arrows[1]} tone="bull" />

                <div className={s.node}>
                  <SolCoinVisual mode="out" />
                  <h4 className={s.nodeTitle}>{investTrack.steps[2].title}</h4>
                  <p className={s.nodeCaption}>{investTrack.steps[2].caption}</p>
                </div>
              </div>

              <footer className={s.trackFoot}>
                <p className={s.trackSummary}>{investTrack.summary}</p>
                <ButtonLink href={investTrack.href} variant="secondary" className={s.trackCtaInvest}>
                  {investTrack.cta} &rarr;
                </ButtonLink>
              </footer>
            </article>

            {/* Track 02 — Create your own basket & earn 60% of fees in SOL */}
            <article className={cx(s.track, s.trackCreate)} data-how-reveal>
              <header className={s.trackHead}>
                <div className={s.trackIdentity}>
                  <span className={cx(s.trackNum, s.trackNumCreate)}>{createTrack.number}</span>
                  <h3 className={s.trackHeading}>{createTrack.heading}</h3>
                </div>
                <span className={cx(s.trackBadge, s.trackBadgeCreate)}>{createTrack.badge}</span>
              </header>

              <div className={s.pipeline}>
                <div className={s.node}>
                  <PickMemesVisual logos={feed.logos} />
                  <h4 className={s.nodeTitle}>{createTrack.steps[0].title}</h4>
                  <p className={s.nodeCaption}>{createTrack.steps[0].caption}</p>
                </div>

                <FlowConnector label={createTrack.arrows[0]} tone="pink" />

                <div className={s.node}>
                  <ShareCardVisual />
                  <h4 className={s.nodeTitle}>{createTrack.steps[1].title}</h4>
                  <p className={s.nodeCaption}>{createTrack.steps[1].caption}</p>
                </div>

                <FlowConnector label={createTrack.arrows[1]} tone="sunset" />

                <div className={cx(s.node, s.nodeFocusCreate)}>
                  <CreatorPayoutVisual />
                  <h4 className={s.nodeTitle}>{createTrack.steps[2].title}</h4>
                  <p className={s.nodeCaption}>{createTrack.steps[2].caption}</p>
                </div>
              </div>

              <footer className={s.trackFoot}>
                <p className={s.trackSummary}>{createTrack.summary}</p>
                <ButtonLink href={createTrack.href} className={s.trackCtaCreate}>
                  {createTrack.cta} &rarr;
                </ButtonLink>
              </footer>
            </article>
          </div>

          <Bubble who="porky" className={s.closing} data-how-reveal>
            {copy.how.porky}
          </Bubble>
        </div>
      </section>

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
