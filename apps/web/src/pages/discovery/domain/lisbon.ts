const parts = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** An instant as Lisbon's clocks show it: «28/12/2026 17:00». */
export function lisbonDateTime(instant: Date) {
  const shown = Object.fromEntries(
    parts.formatToParts(instant).map((part) => [part.type, part.value]),
  );

  return `${shown.day}/${shown.month}/${shown.year} ${shown.hour}:${shown.minute}`;
}

/** A Lisbon calendar date, YYYY-MM-DD, as «01/12/2026». */
export function lisbonDay(isoDate: string) {
  const [year, month, day] = isoDate.split("-");

  return `${day}/${month}/${year}`;
}
