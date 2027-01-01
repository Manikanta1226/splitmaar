import { SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core'
import { isNative } from './native'

/**
 * Light signs on something dark, and dark ones on something light. In a browser, the theme-color in App.vue does this.
 * With an older WebView the page does not reach under the bars. They then have the colour of the phone's own theme.
 */
export function setBarColors(isTopDark: boolean, isBottomDark: boolean): void {
  if (!isNative) return
  const reachesTop = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-top')) > 0
  const styleFor = (isDark: boolean) => (!reachesTop ? SystemBarsStyle.Default : isDark ? SystemBarsStyle.Dark : SystemBarsStyle.Light)
  void SystemBars.setStyle({ style: styleFor(isTopDark), bar: SystemBarType.StatusBar })
  void SystemBars.setStyle({ style: styleFor(isBottomDark), bar: SystemBarType.NavigationBar })
}
