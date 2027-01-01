interface Env {
  ASSETS: { fetch: typeof fetch }
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
}

// Cloudflare serves the files of the app by itself. This small program does the rest.
export default {
  /** For an address without a file. Old browsers do not say that they open a page, so Cloudflare asks here. */
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const isFile = new URL(request.url).pathname.split('/').at(-1)!.includes('.')
    return isFile ? new Response('Not found', { status: 404 }) : env.ASSETS.fetch(request)
  },

  /** Supabase pauses a free project that nobody uses for a week. This tiny query lowers the chance of that. */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/ping`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'content-type': 'application/json' },
      body: '{}',
    })
    // Shows as a failed run in the Cloudflare dashboard.
    if (!response.ok) throw new Error(`Supabase answered with ${response.status}`)
    console.log('The database answered')
  },
}
