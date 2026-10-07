/**
 * Motion modes. Every animated section implements desktop and mobile;
 * reduced keeps the server-rendered final state untouched.
 * Kept apart from gsap.ts so components can read them without pulling GSAP into the first bundle.
 */
export const MQ = {
  desktop: "(min-width: 900px) and (prefers-reduced-motion: no-preference)",
  mobile: "(max-width: 899px) and (prefers-reduced-motion: no-preference)",
  reduced: "(prefers-reduced-motion: reduce)",
} as const;
