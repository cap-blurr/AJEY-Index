/** Length of the pretend VHS tape the whole page plays through: 00:07:42. */
export const TAPE_SECONDS = 462;

export function tapeTime(progress: number, total = TAPE_SECONDS): string {
  const clamped = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 0;
  const seconds = Math.round(clamped * total);
  const parts = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  return parts.map((n) => String(n).padStart(2, "0")).join(":");
}
