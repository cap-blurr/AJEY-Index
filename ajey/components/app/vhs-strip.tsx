"use client";
import { useEffect, useState } from "react";

/** Decorative VCR read-out above the terminal header: REC, the current view as a channel, and a UTC clock. */
export default function VhsStrip({ channel }: { channel: string }) {
  const [clock, setClock] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setClock(new Date().toISOString().slice(11, 19));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="vhs-strip" data-vhs aria-hidden="true">
      <span className="vhs-rec">
        <i /> REC
      </span>
      <span className="vhs-play">PLAY ▶</span>
      <span className="vhs-channel">CH 03 · {channel.toUpperCase()}</span>
      <span className="vhs-clock">SP {clock ?? "--:--:--"} UTC</span>
    </div>
  );
}
