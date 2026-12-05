import { copy } from "@/lib/landing/copy";
import { HeroPlayerScript } from "./hero-player-script";
import { Picture } from "./picture";
import Ticker from "./ticker";
import { ButtonLink, Chrome, NameTag, Neon, RetroGrid, chromeSplit, cssVars, cx } from "./ui";
import s from "./hero.module.css";

// Name-tag anchors in % of the photo. Django's tag grows right from his hat; Porky's grows left from his cap.
const TAGS = [
  { who: "django", x: 15, y: 25, shift: "0%" },
  { who: "porky", x: 87, y: 28, shift: "-100%" },
] as const;

/** One inline span per character, spaces left as text: the markup SplitText used to build in the browser. */
function SplitLine({ text }: { text: string }) {
  return (
    <span aria-hidden="true" data-split-text>
      {[...text].map((char, i) =>
        char === " " ? (
          " "
        ) : (
          <span key={i} className={chromeSplit.char} data-char>
            {char}
          </span>
        ),
      )}
    </span>
  );
}

/**
 * The intro is played by hero-player.ts, inlined at the end of the section so it runs before the first
 * paint. On desktop the section sits in a pin (hero.module.css) whose scroll distance is the intro's playhead.
 */
export default function Hero() {
  return (
    <div className={s.pin} style={cssVars({ "--pin": "70svh" })}>
      <section id="top" className={s.hero} aria-labelledby="hero-title">
        <div className={s.stage}>
          <div className={s.scroll} data-scroll>
            <div className={s.zoom} data-zoom>
              <Picture set="00-hero-golden-hour" alt={copy.hero.imageAlt} fill priority placeholder="blur" sizes="(max-aspect-ratio: 5/4) 134vw, 115vw" className={s.photo} />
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
            <Chrome className={cx(s.top, chromeSplit.split)} data-intro data-split>
              <span className="sr-only">{copy.hero.title}</span>
              <SplitLine text={copy.hero.title} />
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
        <HeroPlayerScript />
      </section>
    </div>
  );
}
