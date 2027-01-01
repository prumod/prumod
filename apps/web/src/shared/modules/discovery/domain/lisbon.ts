const dateTimeParts = new Intl.DateTimeFormat("pt-PT", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const isoDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Lisbon",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function lisbonDateTime(instant: Date) {
  let day = "";
  let month = "";
  let year = "";
  let hour = "";
  let minute = "";

  for (const part of dateTimeParts.formatToParts(instant)) {
    switch (part.type) {
      case "day":
        day = part.value;
        break;
      case "month":
        month = part.value;
        break;
      case "year":
        year = part.value;
        break;
      case "hour":
        hour = part.value;
        break;
      case "minute":
        minute = part.value;
        break;
    }
  }

  return `${day}/${month}/${year} ${hour}:${minute}`;
}

export function lisbonDate(instant: Date) {
  return isoDate.format(instant);
}
