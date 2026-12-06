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

function PlayIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M3.5 2.4a.75.75 0 0 1 1.14-.64l8.8 5.6a.75.75 0 0 1 0 1.28l-8.8 5.6A.75.75 0 0 1 3.5 13.6V2.4Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="3" y="2.5" width="3.5" height="11" rx="0.8" />
      <rect x="9.5" y="2.5" width="3.5" height="11" rx="0.8" />
    </svg>
  );
}

function ArrowUpRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 11.5 11.5 4.5" />
      <path d="M5.5 4.5h6v6" />
    </svg>
  );
}

function ArrowDownIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 3.25v9.5" />
      <path d="M4 8.75 8 12.75l4-4" />
    </svg>
  );
}

function ScrollWheelIcon() {
  return (
    <svg width="18" height="28" viewBox="0 0 18 28" fill="none" aria-hidden="true">
      <rect x="1.25" y="1.25" width="15.5" height="25.5" rx="7.75" stroke="currentColor" strokeWidth="1.75" />
      <rect x="7.5" y="6" width="3" height="6" rx="1.5" fill="var(--aqua)" className={s.wheelDot} />
    </svg>
  );
}

function ChevronIcon({ className }: { className: string }) {
  return (
    <svg width="22" height="16" viewBox="0 0 22 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="m4 4 7 7 7-7" />
    </svg>
  );
}

function SpeakerOffIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8.5 3.25 5 6H2.75v4H5l3.5 2.75V3.25Z" />
      <path d="m11.25 6.25 3 3.5M14.25 6.25l-3 3.5" />
    </svg>
  );
}

function ReplayIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 8a5 5 0 1 0 1.46-3.54L3 6" />
      <path d="M3 2.5V6h3.5" />
    </svg>
  );
}

/**
 * The intro and hero video + synced podcast subtitles are driven by hero-player.ts, inlined at the end of
 * the section so everything runs before React hydrates. On desktop the section sits in a 70svh scroll pin;
 * clicking Play tape or scrolling opens the tape and autoplays the muted podcast video from 0:00 with captions.
 */
export default function Hero() {
  return (
    <div className={s.pin} style={cssVars({ "--pin": "70svh" })}>
      <section id="top" className={s.hero} aria-labelledby="hero-title">
        <div className={s.stage}>
          <div className={s.scroll} data-scroll>
            <div className={s.zoom} data-zoom>
              <Picture set="00-hero-golden-hour" alt={copy.hero.imageAlt} fill priority placeholder="blur" sizes="(max-aspect-ratio: 5/4) 134vw, 115vw" className={s.photo} />
              <video
                className={s.video}
                data-hero-video
                src="/landing/hero-podcast.mp4"
                muted
                loop
                playsInline
                preload="auto"
                aria-label="Django and Porky recording the AjeyMarkets podcast by a Miami sunset pool"
              >
                <track kind="captions" src="/landing/hero-podcast.en.vtt" srcLang="en" label="English" />
              </video>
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

        {/* Audio / replay controls for the muted-autoplay podcast clip */}
        <div className={s.videoControls} data-video-hud data-video-controls>
          <button type="button" className={s.muteBtn} data-hero-mute aria-pressed="false">
            <span className={s.muteState} data-mute-off>
              <SpeakerOffIcon />
              <span>{copy.hero.unmute}</span>
            </span>
            <span className={s.muteState} data-mute-on>
              <span className={s.eqBars} aria-hidden="true">
                <span className={s.eqBar} />
                <span className={s.eqBar} />
                <span className={s.eqBar} />
              </span>
              <span>{copy.hero.soundOn}</span>
            </span>
          </button>
          <button type="button" className={s.restartBtn} data-hero-restart aria-label={copy.hero.restartVideo} title={copy.hero.restartVideo}>
            <ReplayIcon />
          </button>
        </div>

        {/* Synced Bull/Bear podcast subtitles */}
        <div className={s.captionsSlot} data-video-hud data-captions-exit>
          <div className={s.captions} data-captions data-cue-active="false" data-speaker="django" aria-live="off">
            <span className={s.speakerBadge} data-caption-who>
              DJANGO
            </span>
            <span className={s.captionText} data-caption-text>
              Bro, remember that dog coin I aped last week?
            </span>
          </div>
        </div>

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
            <ButtonLink href="/app">
              {copy.hero.primary}
              <ArrowUpRightIcon />
            </ButtonLink>
            <ButtonLink href="#hosts" variant="secondary">
              {copy.hero.secondary}
              <ArrowDownIcon />
            </ButtonLink>
          </div>
        </div>
        <div className={s.ticker} data-intro data-ticker>
          <Ticker />
        </div>
        <div className={s.cover} data-cover>
          <div className={s.coverOsd} aria-hidden="true">
            <span className={s.osdState} data-osd-pause>
              <PauseIcon />
              <span>PAUSE</span>
            </span>
            <span className={s.osdState} data-osd-play>
              <PlayIcon />
              <span>PLAY</span>
            </span>
            <span className={s.osdMeta}>SP · 00:00:00</span>
          </div>
          <div className={s.coverCenter}>
            <div className={s.coverHeading} role="heading" aria-level={1}>
              <Chrome className={s.coverTop}>{copy.hero.title}</Chrome>
              <Neon className={s.coverPunch}>{copy.hero.punch}</Neon>
            </div>
            <p className={s.coverSub}>{copy.hero.coverSub}</p>
            <div className={s.coverActions}>
              <button type="button" className={s.playButton} data-play-tape>
                <PlayIcon />
                <span>{copy.hero.playTape}</span>
              </button>
              <ButtonLink href="/app" variant="secondary" className={s.coverSecondary}>
                {copy.nav.cta}
                <ArrowUpRightIcon />
              </ButtonLink>
            </div>
            <button type="button" className={s.scrollCta} data-play-tape aria-label="Scroll down to play tape">
              <span className={s.scrollPill}>
                <span className={s.scrollWheel}>
                  <ScrollWheelIcon />
                </span>
                <span className={s.scrollLabel}>{copy.hero.scrollCta}</span>
              </span>
              <span className={s.chevronStack} aria-hidden="true">
                <ChevronIcon className={s.chevTop} />
                <ChevronIcon className={s.chevBottom} />
              </span>
            </button>
          </div>
        </div>
        <HeroPlayerScript />
      </section>
    </div>
  );
}
