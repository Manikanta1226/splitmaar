import type { TypedSchema } from 'vee-validate'
import type { z } from 'zod'

/**
 * Lets vee-validate use a zod schema. The official adapter supports only zod 3,
 * which has a known security issue.
 */
export function formSchema<S extends z.ZodType<Record<string, unknown>, Record<string, unknown>>>(
  schema: S,
): TypedSchema<z.input<S>, z.output<S>> {
  return {
    __type: 'VVTypedSchema',
    async parse(values) {
      const result = await schema.safeParseAsync(values)
      if (result.success) return { value: result.data, errors: [] }

      const messages = new Map<string, string[]>()
      for (const issue of result.error.issues) {
        const path = issue.path.join('.')
        messages.set(path, [...(messages.get(path) ?? []), issue.message])
      }
      return { errors: [...messages].map(([path, errors]) => ({ path, errors })) }
    },
  }
}
