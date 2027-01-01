/** A short tap that is felt when something is done. iPhones do not offer this to web pages. */
export function vibrate(pattern: number | number[] = 12): void {
  // The browser complains when the page was not touched yet.
  if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(pattern)
}
