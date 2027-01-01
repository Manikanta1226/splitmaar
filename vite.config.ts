import { createReadStream, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import type { Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import vuetify from 'vite-plugin-vuetify'
import { defineConfig } from 'vitest/config'

/**
 * Reads the text on a photo of a bill, see src/platform/readBill.ts. We serve these files ourselves,
 * so that nobody else learns who scans what. A browser loads one of the three cores.
 */
const OCR_FILES: Record<string, string> = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-simd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
  'tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'eng.traineddata': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
}
/** A new version gets its own cache, because the parts of two versions do not work together. */
const ocrVersion = (JSON.parse(readFileSync(fileURLToPath(new URL('./node_modules/tesseract.js/package.json', import.meta.url)), 'utf8')) as { version: string }).version
const ocrPath = (name: string) => fileURLToPath(new URL(`./node_modules/${OCR_FILES[name]}`, import.meta.url))
const ocrFiles = (): Plugin => ({
  name: 'ocr-files',
  configureServer(server) {
    server.middlewares.use('/ocr', (request, response, next) => {
      const name = request.url?.slice(1) ?? ''
      if (!Object.hasOwn(OCR_FILES, name)) return next()
      response.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript' : 'application/octet-stream')
      createReadStream(ocrPath(name)).pipe(response)
    })
  },
  generateBundle() {
    for (const name of Object.keys(OCR_FILES)) this.emitFile({ type: 'asset', fileName: `ocr/${name}`, source: readFileSync(ocrPath(name)) })
  },
})

/**
 * What the page may load, and from where. If a foreign script ever got into the page, it could not run or
 * send anything away. This is a part of the page and not a header, so that it counts in the Android app too.
 */
const contentRules = (supabase: string) => Object.entries({
  'default-src': "'self'",
  'script-src': "'self' 'wasm-unsafe-eval'",
  // Vuetify writes the colours of the theme into the page.
  'style-src': "'self' 'unsafe-inline'",
  // Google: the picture of an account that signed in with it.
  'img-src': `'self' data: blob: ${supabase} https://*.googleusercontent.com`,
  'connect-src': `'self' ${supabase} ${supabase.replace(/^http/, 'ws')} https://api.frankfurter.dev https://api.github.com`,
  'object-src': "'none'",
  'base-uri': "'self'",
  'form-action': "'self'",
}).map(([name, value]) => `${name} ${value}`).join('; ')

const site = (): Plugin => {
  let env: Record<string, string>
  return {
    name: 'site',
    apply: 'build',
    configResolved(config) { env = config.env },
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: contentRules(new URL(env.VITE_SUPABASE_URL!).origin) }, injectTo: 'head-prepend' },
    ],
    generateBundle() {
      // Cloudflare Pages answers every unknown address with the app. A file that is gone must be "404" instead, or the page would
      // keep the app's HTML in the place of a script. The nearest 404.html counts, and there must be none at the top.
      for (const folder of ['assets', 'ocr', '.well-known']) this.emitFile({ type: 'asset', fileName: `${folder}/404.html`, source: 'Not found' })
      // Android asks the website whether the app may open its invite links.
      const fingerprint = env.VITE_ANDROID_CERT_SHA256
      if (!fingerprint) return
      const target = { namespace: 'android_app', package_name: 'app.splitmaar.expenses', sha256_cert_fingerprints: [fingerprint] }
      this.emitFile({ type: 'asset', fileName: '.well-known/assetlinks.json', source: JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'], target }]) })
    },
  }
}

const shortcutIcon = [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }]

export default defineConfig({
  plugins: [
    vue(),
    ocrFiles(),
    site(),
    vuetify({ autoImport: true }),
    VitePWA({
      // The usual name, sw.js, is for browsers that still have an old version. See public/sw.js.
      filename: 'service-worker.js',
      // For open pages, see UpdateNotice.vue.
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: 'Splitmaar',
        short_name: 'Splitmaar',
        description: 'Track your expenses and split bills with friends.',
        start_url: '/',
        display: 'standalone',
        background_color: '#1B2168',
        theme_color: '#1B2168',
        shortcuts: [
          { name: 'Add expense', url: '/add', icons: shortcutIcon },
          { name: 'Groups', url: '/groups', icons: shortcutIcon },
          { name: 'Friends', url: '/friends', icons: shortcutIcon },
        ],
        // Splitmaar in Android's share menu, for a payment message or a photo of a bill. Handled by public/share-target.js.
        share_target: {
          action: '/add',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'photo', accept: ['image/*'] }] },
        },
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Only the app itself. The user's data is kept by src/deviceCache.ts.
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // 7 MB that most people never need. Kept after the first use.
        globIgnores: ['ocr/**', 'sw.js', 'newest-page.js', 'share-target.js', '**/404.html'],
        runtimeCaching: [{ urlPattern: ({ url }) => url.pathname.startsWith('/ocr/'), handler: 'CacheFirst', options: { cacheName: `ocr-${ocrVersion}` } }],
        importScripts: ['newest-page.js', 'share-target.js'],
        // Would open the copy on the device even when the server has a newer version. See public/newest-page.js.
        navigateFallback: null,
        // A newer copy is used as soon as it is complete.
        skipWaiting: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // The small font with ₹ and € would become a part of the stylesheet, and contentRules refuses that.
  build: { assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined) },
  server: { port: 5173, strictPort: true },
  // Vuetify components are found one by one as pages open. Pre-bundling each new one reloads the page and clears forms.
  optimizeDeps: { include: ['tesseract.js'], exclude: ['vuetify'] },
  test: { include: ['src/**/*.test.ts'] },
})
