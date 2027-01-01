/** The number on the icon of the installed app. Browsers without it, or where the user said no, simply show none. */
export function showBadge(count: number): void {
  const change = count > 0 ? navigator.setAppBadge?.(count) : navigator.clearAppBadge?.()
  change?.catch(() => undefined)
}
