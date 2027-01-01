<script setup lang="ts">
import { mdiDelete, mdiPencil } from '@mdi/js'
import { useMutation } from '@tanstack/vue-query'
import { useForm } from 'vee-validate'
import { computed, ref, watch } from 'vue'
import { z } from 'zod'
import { toMessage } from '@/api/errors'
import { addCategory, updateCategory, type Category } from '@/api/personal'
import { useCategories } from '@/composables/useCategories'
import { formSchema } from '@/formSchema'
import { CATEGORY_ICONS, categoryLook } from '@/labels'
import { reload } from '@/queryClient'
import { useSessionStore } from '@/stores/session'
import AppSheet from './AppSheet.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import IconTile from './IconTile.vue'

// The user's own categories: add, change and remove.
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ added: [id: string] }>()

const session = useSessionStore()
const { activeCategories } = useCategories()
const own = computed(() => activeCategories.value.filter((category) => category.owner_id))
const refresh = () => reload(['personal', 'categories'])

/** Being changed. Without one, the form adds a new category. */
const editing = ref<Category>()
let newId = crypto.randomUUID()

const { defineField, handleSubmit, resetForm } = useForm({
  validationSchema: formSchema(
    z.object({
      name: z
        .string()
        .trim()
        .min(1, 'Enter a name')
        .max(30, 'Use at most 30 characters')
        .refine(
          (name) => !activeCategories.value.some((other) => other.id !== editing.value?.id && other.name.toLowerCase() === name.toLowerCase()),
          'You already have a category with this name',
        ),
      icon: z.string(),
    }),
  ),
  initialValues: { name: '', icon: 'tag' },
})
const [name, nameProps] = defineField('name', {
  props: (state) => ({ 'error-messages': state.errors }),
  validateOnModelUpdate: false,
})
const [icon] = defineField('icon')

const error = ref('')
function startForm(category?: Category) {
  editing.value = category
  newId = crypto.randomUUID()
  error.value = ''
  resetForm({ values: { name: category?.name ?? '', icon: category?.icon ?? 'tag' } })
}
watch(open, () => startForm())

const save = useMutation({
  mutationFn: async (details: { name: string; icon: string }) => {
    if (editing.value) await updateCategory(editing.value.id, details)
    else await addCategory(newId, session.userId!, details)
    await refresh()
  },
  onMutate: () => (error.value = ''),
  onSuccess: () => {
    if (!editing.value) emit('added', newId)
    startForm()
  },
  onError: (cause) => (error.value = toMessage(cause)),
})
const submit = handleSubmit((values) => save.mutate(values))

const removing = ref<Category>()
const removeOpen = ref(false)
async function remove() {
  await updateCategory(removing.value!.id, { archived_at: new Date().toISOString() })
  await refresh()
  if (editing.value?.id === removing.value!.id) startForm()
}
</script>

<template>
  <AppSheet v-model="open" title="Your categories">
    <p v-if="own.length === 0" class="muted mb-4">Add your own next to the standard ones. Only you see them, and only for personal expenses.</p>
    <ul v-else class="own mb-4">
      <li v-for="category in own" :key="category.id" class="d-flex align-center ga-3 py-1">
        <IconTile :icon="categoryLook(category.icon).icon" :color="categoryLook(category.icon).color" :size="40" />
        <span class="flex-grow-1 name strong">{{ category.name }}</span>
        <v-btn :icon="mdiPencil" variant="text" size="small" :aria-label="`Change ${category.name}`" @click="startForm(category)" />
        <v-btn :icon="mdiDelete" variant="text" size="small" :aria-label="`Remove ${category.name}`" @click="((removing = category), (removeOpen = true))" />
      </li>
    </ul>

    <form novalidate @submit.prevent="submit">
      <h3 class="mb-3">{{ editing ? `Change “${editing.name}”` : 'New category' }}</h3>
      <v-alert v-if="error" type="error" class="mb-4" :text="error" />
      <v-text-field v-model="name" v-bind="nameProps" label="Name" placeholder="Pets" autocomplete="off" />
      <div class="icons mb-4" role="group" aria-label="Icon">
        <button
          v-for="(item, key) in CATEGORY_ICONS" :key="key" type="button" class="icon press" :class="{ chosen: icon === key }" :title="item.title"
          :aria-label="item.title" :aria-pressed="icon === key" @click="icon = String(key)">
          <IconTile :icon="item.icon" :color="item.color" :size="40" />
        </button>
      </div>
      <div class="actions">
        <v-btn type="submit" color="primary" variant="flat" :loading="save.isPending.value">{{ editing ? 'Save' : 'Add category' }}</v-btn>
        <v-btn v-if="editing" variant="text" @click="startForm()">Cancel</v-btn>
      </div>
    </form>
    <template #actions><v-btn variant="text" @click="open = false">Close</v-btn></template>
  </AppSheet>
  <ConfirmDialog
    v-model="removeOpen" :title="`Remove “${removing?.name}”?`" confirm-text="Remove" :action="remove"
    text="You cannot choose it any more. Expenses that already use it keep it." />
</template>

<style scoped>
.own {
  list-style: none;
  padding: 0;
}

.name {
  min-width: 0;
  overflow-wrap: anywhere;
}

.icons {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(52px, 1fr));
  gap: 4px;
}

.icon {
  display: grid;
  place-items: center;
  height: 52px;
  border-radius: 16px;
}

.icon.chosen {
  box-shadow: inset 0 0 0 2.5px rgb(var(--v-theme-primary));
}
</style>
