export function normalizeFileName(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('ru-RU');
}

export function getNormalizedExtension(name: string) {
  const normalizedName = normalizeFileName(name);
  const lastDot = normalizedName.lastIndexOf('.');
  return lastDot > -1 ? normalizedName.slice(lastDot + 1) : '';
}

export function createContentIdentity(name: string, checksum: string) {
  return `${getNormalizedExtension(name)}:${checksum}`;
}
