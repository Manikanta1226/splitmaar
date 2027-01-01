/**
 * The page of this app that an address means. An address of ours starts with one of the given
 * texts, like "https://site.example/". Null for any other address.
 */
export function pathOfLink(address: string, starts: string[]): string | null {
  const start = starts.find((text) => address.startsWith(text))
  if (start === undefined) return null
  // Two slashes at the start would be another website.
  return `/${address.slice(start.length).replace(/^[/\\]+/, '')}`
}
