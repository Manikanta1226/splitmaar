<script setup lang="ts">
import { mdiChevronDown } from '@mdi/js'
import { computed, ref } from 'vue'
import { categoryLook } from '@/labels'
import AppSheet from './AppSheet.vue'
import IconTile from './IconTile.vue'

defineOptions({ inheritAttrs: false })

// The chosen category as a field. Pressing it shows all of them at once, with their pictures.
const chosen = defineModel<string>({ required: true })
const props = defineProps<{ categories: { id: string; name: string; icon: string }[]; editable?: boolean }>()
const emit = defineEmits<{ picked: []; edit: [] }>()

const open = ref(false)
const current = computed(() => props.categories.find(({ id }) => id === chosen.value))
function pick(id: string) {
  chosen.value = id
  open.value = false
  emit('picked')
}
</script>

<template>
  <button v-bind="$attrs" type="button" class="field-button" aria-haspopup="dialog" @click="open = true">
    <IconTile :icon="categoryLook(current?.icon).icon" :color="categoryLook(current?.icon).color" :size="36" />
    <span class="texts">
      <span class="muted caption">Category</span>
      <span class="name">{{ current?.name }}</span>
    </span>
    <v-icon :icon="mdiChevronDown" class="muted" />
  </button>
  <AppSheet v-model="open" title="Category">
    <div class="grid">
      <button
        v-for="category in categories" :key="category.id" type="button" class="option press" :class="{ chosen: category.id === chosen }"
        :aria-pressed="category.id === chosen" @click="pick(category.id)">
        <IconTile :icon="categoryLook(category.icon).icon" :color="categoryLook(category.icon).color" :size="48" />
        <span class="small">{{ category.name }}</span>
      </button>
    </div>
    <template #actions>
      <v-btn v-if="editable" variant="text" color="primary" @click="($emit('edit'), (open = false))">Edit list</v-btn>
      <v-spacer />
      <v-btn variant="text" @click="open = false">Close</v-btn>
    </template>
  </AppSheet>
</template>

<style scoped>
.texts {
  flex: 1;
  min-width: 0;
  display: grid;
  line-height: 1.25;
}

.caption {
  font-size: 0.75rem;
}

.name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
  gap: 6px;
}

.option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 10px 4px;
  border-radius: 18px;
  text-align: center;
  line-height: 1.2;
}

.option span:last-child {
  max-width: 100%;
  overflow-wrap: anywhere;
}

.option:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.option.chosen {
  background: rgba(var(--v-theme-primary), 0.12);
  color: rgb(var(--v-theme-primary));
  font-weight: 700;
}
</style>
