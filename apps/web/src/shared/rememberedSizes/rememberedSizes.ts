import { z } from "zod";

// The heights that the loaded page had last time on this device, so that the placeholders of the next load
// take the same space. They are only for display: a missing, blocked or stale value costs a jump, never a wrong page.
const STORAGE_KEY = "prumod-sizes";

const Stored = z.object({
  /** The window width the heights were measured at; at another width the text wraps differently. */
  width: z.number(),
  groups: z.record(z.string(), z.record(z.string(), z.number())),
});

type Sizes = Readonly<Record<string, number>>;

const propertyOf = (name: string) => `--size-${name}`;

/**
 * Runs inline in <head>, before first paint: it sets each remembered height as a CSS property on <html>.
 * The server cannot know them, so its markup only names the properties (`rememberedHeight`).
 */
export const rememberedSizesScript = `(()=>{try{const s=JSON.parse(localStorage.getItem("${STORAGE_KEY}"));if(s.width!==innerWidth)return;const r=document.documentElement.style;for(const[k,g]of Object.entries(s.groups)){r.setProperty("--known-"+k,"visible");r.setProperty("--unknown-"+k,"hidden");for(const[n,h]of Object.entries(g))if(Number.isFinite(h))r.setProperty("--size-"+n,h+"px")}}catch{}})()`;

/** The height that `name` had when it was last loaded, or `fallback` (a CSS length) when there is none. */
export function rememberedHeight(name: string, fallback = "auto") {
  return `var(${propertyOf(name)}, ${fallback})`;
}

/**
 * The CSS visibility of a placeholder whose layout depends on data that only `group` remembers: hidden
 * on a device that has not loaded that part yet, because a wrong guess would move when the data arrives.
 */
export function visibleIfRemembered(group: string) {
  // SAFETY: the property only ever holds «visible» or «hidden», set below and by the script above.
  return `var(--known-${group}, hidden)` as "visible" | "hidden";
}

/** The opposite of `visibleIfRemembered`, for what stands in the placeholder's stead. */
export function hiddenIfRemembered(group: string) {
  // SAFETY: the property only ever holds «visible» or «hidden», set below and by the script above.
  return `var(--unknown-${group}, visible)` as "visible" | "hidden";
}

/** Whether this device remembers `group`'s heights at the window's current width. */
export function isRemembered(group: string) {
  return stored()[group] !== undefined;
}

/** The heights of the elements marked `data-size-name` inside `container`, and of itself if marked. */
export function sizesIn(container: HTMLElement): Sizes {
  const marked = [container, ...container.querySelectorAll<HTMLElement>("[data-size-name]")];

  return Object.fromEntries(
    marked.flatMap((element) => {
      const name = element.dataset["sizeName"];

      return name === undefined ? [] : [[name, element.getBoundingClientRect().height]];
    }),
  );
}

function stored() {
  try {
    const parsed = Stored.safeParse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));

    return parsed.success && parsed.data.width === window.innerWidth ? parsed.data.groups : {};
  } catch {
    return {};
  }
}

function store(groups: Readonly<Record<string, Sizes>>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ width: window.innerWidth, groups }));
  } catch {
    // Blocked or full storage: the next load uses the placeholders' own heights.
  }
}

/** The next load shows nothing in place of `group`, as on a device that never loaded it. */
export function forgetSizes(group: string) {
  store(Object.fromEntries(Object.entries(stored()).filter(([name]) => name !== group)));
}

/** Keeps the heights of one part of the page for the next load. They replace that part's earlier ones. */
export function rememberSizes(group: string, sizes: Sizes) {
  const groups = stored();
  const root = document.documentElement.style;

  for (const name of Object.keys(groups[group] ?? {})) root.removeProperty(propertyOf(name));

  root.setProperty(`--known-${group}`, "visible");
  root.setProperty(`--unknown-${group}`, "hidden");

  for (const [name, height] of Object.entries(sizes))
    root.setProperty(propertyOf(name), `${height}px`);

  store({ ...groups, [group]: sizes });
}
