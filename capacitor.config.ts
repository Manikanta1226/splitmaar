import type { CapacitorConfig } from '@capacitor/cli'

// The Android app: the same web app, with its files inside the APK. "android/" is the project around it.
const config: CapacitorConfig = {
  // Never change this after the first release: Android would treat it as another app.
  appId: 'app.splitmaar.expenses',
  appName: 'Splitmaar',
  webDir: 'dist',
  loggingBehavior: 'debug',
  plugins: {
    // The page itself keeps clear of the status bar, see --safe-top in styles.css.
    SystemBars: { initialViewportFitValueHint: 'cover' },
  },
}

export default config
