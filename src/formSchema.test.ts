import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { formSchema } from './formSchema'

const schema = formSchema(
  z.object({ name: z.string({ error: 'Enter a name' }).trim().min(2, 'Too short').regex(/^a/, 'Must start with a') }),
)

describe('formSchema', () => {
  it('returns the cleaned value', async () => {
    expect(await schema.parse({ name: ' asha ' })).toEqual({ value: { name: 'asha' }, errors: [] })
  })

  it('groups every message under its field', async () => {
    expect(await schema.parse({ name: 'b' })).toEqual({ errors: [{ path: 'name', errors: ['Too short', 'Must start with a'] }] })
  })

  it('reports a missing field', async () => {
    expect(await schema.parse({} as { name: string })).toEqual({ errors: [{ path: 'name', errors: ['Enter a name'] }] })
  })
})
