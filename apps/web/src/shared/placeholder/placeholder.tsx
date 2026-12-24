import type { ReactNode } from "react";

/**
 * What the page shows while `children`'s data loads: the same elements as the loaded page, so they
 * take the same space, out of reach of the keyboard, the pointer and screen readers. Those hear `label`.
 * The fieldset also disables the controls, so nothing can be typed into a field that is about to go.
 */
export function Placeholder({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <p role="status" className="sr-only">
        {label}
      </p>
      <fieldset disabled inert aria-hidden="true" className="m-0 min-w-0 border-0 p-0">
        {children}
      </fieldset>
    </>
  );
}

/** Shows the values inside as grey bars, and the labels as they are. The text still gives the size. */
export const barsForValues =
  "[&_dd]:w-fit [&_dd]:rounded [&_dd]:bg-line [&_dd]:text-transparent [&_td]:text-transparent [&_td_*]:text-transparent [&_output]:text-transparent";
