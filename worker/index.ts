interface Env {
  SUPABASE_URL: string
  SUPABASE_PUBLISHABLE_KEY: string
}

export default {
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
