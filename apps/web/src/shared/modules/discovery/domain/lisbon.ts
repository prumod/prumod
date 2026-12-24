const parts = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function lisbonDateTime(instant: Date) {
  const shown = Object.fromEntries(
    parts.formatToParts(instant).map((part) => [part.type, part.value]),
  );

  return `${shown.day}/${shown.month}/${shown.year} ${shown.hour}:${shown.minute}`;
}

export function lisbonDate(instant: Date) {
  const shown = Object.fromEntries(
    parts.formatToParts(instant).map((part) => [part.type, part.value]),
  );

  return `${shown.year}-${shown.month}-${shown.day}`;
}
