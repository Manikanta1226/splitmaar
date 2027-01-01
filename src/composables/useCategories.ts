import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import { fetchCategories } from '@/api/personal'
import { categoryLook } from '@/labels'

/** The standard categories and the user's own. Everything personal has a key that starts with 'personal'. */
export function useCategories() {
  const categoriesQuery = useQuery({ queryKey: ['personal', 'categories'], queryFn: fetchCategories })
  const categories = categoriesQuery.data
  const byId = computed(() => new Map(categories.value?.map((category) => [category.id, category])))
  return {
    categoriesQuery,
    categories,
    /** The ones that can be chosen. */
    activeCategories: computed(() => categories.value?.filter((category) => !category.archived_at) ?? []),
    nameOfCategory: (id: string) => byId.value.get(id)?.name ?? '',
    lookOfCategory: (id: string) => categoryLook(byId.value.get(id)?.icon),
  }
}
