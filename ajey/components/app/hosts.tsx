import type { ReactNode } from "react";
import { Bubble, Face } from "@/components/landing/ui";
import { hosts } from "@/lib/landing/copy";
import { stateLine, type HostLine, type HostState as State } from "@/lib/app/hosts";

/** One line from Django or Porky in the landing's speech bubble. */
export function HostBubble({ line, className }: { line: HostLine; className?: string }) {
  return (
    <Bubble who={line.who} className={className} data-host={line.who}>
      {line.text}
    </Bubble>
  );
}

/** A host-led empty, loading or error state. `title` and `children` carry the real facts; the host adds the voice. */
export function HostState({
  state,
  title,
  children,
}: {
  state: State;
  title?: string;
  children?: ReactNode;
}) {
  const { who, text } = stateLine(state);
  return (
    <div
      className={`host-state ${who}`}
      data-host-state={state}
      role={state === "error" ? "alert" : "status"}
    >
      <Face who={who} size={84} />
      <div>
        <span className="host-state-name">
          {hosts[who].short} · {hosts[who].role}
        </span>
        {title && <h3>{title}</h3>}
        <p className="host-state-line">“{text}”</p>
        {children}
      </div>
    </div>
  );
}
