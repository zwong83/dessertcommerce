"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { Icon } from "./icons";

export function StageProgress({ label, steps, current, onBack, locked }: {
  label: string;
  steps: readonly string[];
  current: number;
  onBack?: (step: number) => void;
  locked?: boolean;
}) {
  const progress = useRef<HTMLOListElement>(null);
  const previous = useRef(current);
  useEffect(() => {
    if (previous.current === current) return;
    previous.current = current;
    progress.current?.focus({ preventScroll: true });
    progress.current?.scrollIntoView({ block: "start" });
  }, [current]);

  return <ol ref={progress} tabIndex={-1} className="stage-progress" aria-label={label}
    aria-description={`Step ${current} of ${steps.length}, ${steps[current - 1]}`}
    style={{ "--stages": steps.length, "--completion": (current - 1) / (steps.length - 1) } as CSSProperties}>
    {steps.map((name, index) => {
      const step = index + 1;
      const done = step < current;
      const content = <><span aria-hidden="true">{done ? <Icon name="check" size={18} /> : step}</span>{name}</>;
      return <li key={name} aria-current={current === step ? "step" : undefined} data-complete={done}>
        {done && onBack
          ? <button type="button" disabled={locked} onClick={() => onBack(step)}>{content}</button>
          : <div>{content}</div>}
      </li>;
    })}
  </ol>;
}
