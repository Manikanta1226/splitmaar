/** Compares versions like "1.10.2" or "v1.10.2". False when one of them cannot be read. */
export function isNewer(version: string, than: string): boolean {
  const [a, b] = [version, than].map((text) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text)?.slice(1).map(Number))
  if (!a || !b) return false
  const index = a.findIndex((number, position) => number !== b[position])
  return index >= 0 && a[index]! > b[index]!
}
