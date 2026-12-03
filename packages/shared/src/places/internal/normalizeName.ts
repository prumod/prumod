/** Lowercase, without accents, with single spaces: the form in which two spellings of a name compare equal. */
function base(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function distritoKey(name: string): string {
  return base(name);
}

export function concelhoKey(name: string): string {
  return base(name);
}

// «União das freguesias de», «União de freguesias do», «Freguesia de» and their variants, as
// CAOP2025 and the anúncios write them (decided in prumod/prumod#146).
const freguesiaPrefix =
  /^(?:uniao (?:das|de) freguesias (?:de|do|da|das|dos)|freguesias? (?:de|do|da)) /;

function withoutPrefix(key: string): string {
  return key.replace(freguesiaPrefix, "");
}

/**
 * The keys under which a freguesia name can match, best first. The key of the name as written
 * comes first, because CAOP itself names some freguesias «A - B»; when the name ends with
 * « - <concelho>», as an anúncio can write it, a second key drops that suffix.
 */
export function freguesiaKeys(name: string, concelhoName: string): string[] {
  const written = withoutPrefix(base(name));
  const suffix = ` - ${base(concelhoName)}`;

  return written.endsWith(suffix) && written.length > suffix.length
    ? [written, written.slice(0, -suffix.length).trim()]
    : [written];
}
