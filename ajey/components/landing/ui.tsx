import type { AnchorHTMLAttributes, CSSProperties, HTMLAttributes } from "react";
import faceDjango from "@/public/landing/face-django.jpg";
import facePorky from "@/public/landing/face-porky.jpg";
import { hosts, type Who } from "@/lib/landing/copy";
import { Picture } from "./picture";
import s from "./ui.module.css";

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export function cssVars(vars: Record<`--${string}`, string | number>): CSSProperties {
  return vars as unknown as CSSProperties;
}

/** Classes SplitText needs so each split character keeps the chrome fill. */
export const chromeSplit = { split: s.isSplit, char: s.char };

export function Chrome({ className, children, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.chrome, className)} {...rest}>{children}</span>;
}

export function Neon({ className, children, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.neon, className)} {...rest}>{children}</span>;
}

export function Eyebrow({ className, children, ...rest }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cx(s.eyebrow, className)} {...rest}>{children}</span>;
}

type ButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; variant?: "primary" | "secondary" };

/** Plain anchor on purpose: "/" and "/app" use different root layouts, so navigation is a full load. */
export function ButtonLink({ variant = "primary", className, children, ...rest }: ButtonLinkProps) {
  return (
    <a className={cx(s.btn, variant === "primary" ? s.primary : s.secondary, className)} {...rest}>
      {children}
    </a>
  );
}

// Each face is a 281px square cut from the host's portrait (scripts/build-images.mjs): the framing
// the old scale(4) avatar showed, at a fraction of the bytes.
const FACES = {
  django: { src: faceDjango, set: "face-django" },
  porky: { src: facePorky, set: "face-porky" },
} as const;

export function Face({ who, size = 44 }: { who: Who; size?: number }) {
  const face = FACES[who];
  return (
    <span className={s.face} style={{ width: size, height: size }}>
      <Picture set={face.set} src={face.src} alt="" fill sizes={`${size}px`} className={s.faceImg} />
    </span>
  );
}

export function Bubble({ who, className, children, ...rest }: { who: Who } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx(s.bubble, s[who], className)} {...rest}>
      <Face who={who} />
      <p>
        <b>{hosts[who].short}:</b> “{children}”
      </p>
    </div>
  );
}

export function NameTag({ who, className, ...rest }: { who: Who } & HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cx(s.tag, className)} {...rest}>
      <i className={who === "django" ? s.bull : s.bear}>{hosts[who].tag}</i>
      {hosts[who].name}
    </span>
  );
}

export function SunsetDivider() {
  return <div className={s.divider} aria-hidden="true" />;
}

export function RetroGrid({ className }: { className?: string }) {
  return <div className={cx(s.grid, className)} aria-hidden="true" />;
}
