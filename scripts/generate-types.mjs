// Writes src/api/database.types.ts from the local database.
// Done in Node because ">" in Windows PowerShell can write the wrong encoding.
import { execSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const types = execSync('npx --no-install supabase gen types typescript --local --schema public', {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'inherit'],
})
writeFileSync('src/api/database.types.ts', types)
