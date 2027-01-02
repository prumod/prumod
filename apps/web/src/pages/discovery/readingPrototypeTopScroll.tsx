import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

export function TopScrolled({
  className,
  children,
}: {
  readonly className: string;
  readonly children: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const scroller = body.current;
    const content = scroller?.firstElementChild;

    if (!scroller || !content) return undefined;

    const observer = new ResizeObserver(() =>
      setWidth(scroller.scrollWidth > scroller.clientWidth ? scroller.scrollWidth : 0),
    );

    observer.observe(scroller);
    observer.observe(content);

    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div
        ref={bar}
        aria-hidden="true"
        tabIndex={-1}
        hidden={width === 0}
        data-top-scroll
        className="sticky top-0 z-30 overflow-x-auto overflow-y-hidden rounded-t-lg border-b border-line bg-panel2 [scrollbar-color:var(--color-muted)_var(--color-panel2)]"
        onScroll={(event) => {
          if (body.current) body.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
      >
        <div className="h-px" style={{ width }} />
      </div>
      <div
        ref={body}
        role="region"
        aria-label="Tabela de concursos"
        className={className}
        onScroll={(event) => {
          if (bar.current) bar.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
      >
        {children}
      </div>
    </>
  );
}
