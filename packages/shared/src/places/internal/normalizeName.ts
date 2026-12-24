function base(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function distritoKey(name: string): string {
  return base(name);
}

export function concelhoKey(name: string): string {
  return base(name);
}

const freguesiaPrefix =
  /^(?:uniao (?:das|de) freguesias (?:de|do|da|das|dos)|freguesias? (?:de|do|da)) /;

function withoutPrefix(key: string): string {
  return key.replace(freguesiaPrefix, "");
}

export function freguesiaKeys(name: string, concelhoName: string): string[] {
  const written = withoutPrefix(base(name));
  const suffix = ` - ${base(concelhoName)}`;

  return written.endsWith(suffix) && written.length > suffix.length
    ? [written, written.slice(0, -suffix.length).trim()]
    : [written];
}
