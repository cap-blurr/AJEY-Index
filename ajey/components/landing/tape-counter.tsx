"use client";
import { useEffect, useRef } from "react";
import { tapeTime } from "@/lib/landing/tape";
import s from "./tape-counter.module.css";

export default function TapeCounter() {
  const time = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? window.scrollY / max : 0;
      if (time.current) time.current.textContent = tapeTime(progress);
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, Math.max(0, progress))})`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div className={s.tape} aria-hidden="true">
      <span className={s.play}>▶</span>
      <span ref={time}>00:00:00</span>
      <span className={s.track}>
        <span ref={bar} className={s.bar} />
      </span>
    </div>
  );
}
