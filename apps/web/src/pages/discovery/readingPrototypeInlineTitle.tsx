import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

const tailLength = 6;

export function InlineTitle({
  title,
  mark,
  iconWidth = 11,
}: {
  readonly title: string;
  readonly mark: ReactNode;
  readonly iconWidth?: number;
}) {
  const probe = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  const start = title.slice(0, -tailLength);
  const end = title.slice(-tailLength);

  useEffect(() => {
    const measured = probe.current;

    if (!measured) return undefined;

    const observer = new ResizeObserver(() => {
      const line = Number.parseFloat(getComputedStyle(measured).lineHeight);

      setClipped(measured.offsetHeight > line * 2 + 1);
    });

    observer.observe(measured);

    return () => observer.disconnect();
  }, [mark]);

  return (
    <span className="relative flex min-w-0 grow items-end">
      <button
        title={title}
        className="m-0 line-clamp-2 min-w-0 rounded-none bg-transparent p-0 text-left font-semibold text-fg wrap-anywhere hover:text-accent"
      >
        {mark && !clipped ? (
          <>
            {start}
            <span className="whitespace-nowrap">
              {end}
              {mark}
            </span>
          </>
        ) : (
          title
        )}
      </button>
      {clipped ? mark : null}
      {mark ? (
        <span
          ref={probe}
          aria-hidden="true"
          className="pointer-events-none invisible absolute inset-x-0 top-0 font-semibold wrap-anywhere"
        >
          {start}
          <span className="whitespace-nowrap">
            {end}
            <span className="ml-1 inline-block" style={{ width: `${iconWidth}px` }} />
          </span>
        </span>
      ) : null}
    </span>
  );
}
