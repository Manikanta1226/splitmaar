<script setup lang="ts">
import { mdiAccount, mdiAlertCircleOutline, mdiClipboardTextOutline, mdiLineScan } from '@mdi/js'
import { computed, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useFriends } from '@/composables/useFriends'
import { useGroups } from '@/composables/useGroups'
import { useProfile } from '@/composables/useProfile'
import { formatDay, localDate } from '@/domain/dates'
import { formatMoney } from '@/domain/money'
import { ME, placesFor, readQuickText, type QuickPlace } from '@/domain/quickAdd'
import type { Receipt } from '@/domain/receiptText'
import { GROUP_TYPES, paymentMethodTitle } from '@/labels'
import { readBill } from '@/platform/readBill'
import { usePrefillStore, type Prefill } from '@/stores/prefill'
import IconTile from './IconTile.vue'
import ListRow from './ListRow.vue'
import PhotoPicker from './PhotoPicker.vue'

// Starts an expense from one typed line, a message from the bank, or a photo of the bill, and
// asks where it belongs. The form then shows everything, and only the user saves it.
const props = defineProps<{ text?: string; photo?: Blob }>()
const emit = defineEmits<{ chosen: [] }>()

const route = useRoute()
const router = useRouter()
const prefill = usePrefillStore()
const { openGroups } = useGroups()
const { circles } = useFriends()
const { profile } = useProfile()

/** Null after the cross in the field. */
const text = ref<string | null>(props.text ?? '')
const people = computed(() => (circles.value ?? []).filter((circle) => !circle.isArchived).map((circle) => ({
  id: circle.groupId,
  name: circle.groupName,
  members: circle.members.filter((member) => !member.hasLeft).map((member) => ({ id: member.id, name: member.name, isMe: member.id === circle.myId })),
})))
const entry = computed(() => {
  if (!text.value?.trim()) return undefined
  const names = people.value.flatMap(({ members }) => members.filter((member) => !member.isMe).map((member) => member.name))
  return readQuickText(text.value, { today: localDate(), names, groups: people.value })
})

// A photo of the bill --------------------------------------------------------

const photoPicker = useTemplateRef('photoPicker')
const picture = shallowRef<Blob>()
const receipt = shallowRef<Receipt>()
/** Undefined while nothing is read. */
const progress = ref<number>()
const scanNote = ref('')
async function scan(file: Blob) {
  picture.value = file
  receipt.value = undefined
  scanNote.value = ''
  progress.value = 0
  try {
    receipt.value = await readBill(file, (percent) => (progress.value = percent))
    if (receipt.value.total === null) scanNote.value = 'The total could not be read. The photo is added to a group expense as its receipt, and you type the amount.'
  } catch {
    scanNote.value = 'This photo could not be read. It is still added to a group expense as its receipt.'
  } finally {
    progress.value = undefined
  }
}
if (props.photo) void scan(props.photo)

// What is known --------------------------------------------------------------

/** The typed line counts more than what was read from the photo. */
const known = computed<Prefill>(() => {
  const typed = entry.value?.notExpense ? undefined : entry.value
  const read = receipt.value
  return {
    amount: typed?.amount ?? read?.total,
    currency: typed?.currency,
    description: typed?.description || read?.shop || '',
    spentOn: typed && typed.date !== localDate() ? typed.date : (read?.date ?? typed?.date),
    method: typed?.method,
    items: read?.items,
    receipt: picture.value,
  }
})
const summary = computed(() => {
  const { description, spentOn, method } = known.value
  const items = known.value.items?.length ?? 0
  return [description, spentOn && formatDay(spentOn), method && paymentMethodTitle(method), items > 0 && `${items} items`].filter(Boolean).join(' · ')
})
const problem = computed(() => {
  if (entry.value?.notExpense === 'income') return 'This message is about money that you received, so there is nothing to add.'
  if (entry.value?.notExpense === 'secret') return 'This message has a code that only you should know. Nothing is taken from it.'
  return scanNote.value
})

// Where it belongs -----------------------------------------------------------

const isNamed = computed(() => Boolean(entry.value && (entry.value.people.length > 0 || entry.value.payer || entry.value.groupId)))
const places = computed(() => {
  const fits = entry.value ? new Map(placesFor(entry.value, people.value).map((place) => [place.groupId, place])) : undefined
  const groups = openGroups.value.flatMap((group) => {
    const place = fits?.get(group.id)
    return isNamed.value && !place ? [] : [{ ...group, place }]
  })
  return { groups, hasPersonal: !isNamed.value || groups.length === 0 }
})
const nameIn = (groupId: string, memberId: string) => {
  const member = people.value.find(({ id }) => id === groupId)?.members.find(({ id }) => id === memberId)
  return member?.isMe ? 'you' : (member?.name ?? '')
}
function placeText(group: { id: string; memberCount: number }, place?: QuickPlace) {
  const names = place?.included?.map((id) => nameIn(group.id, id))
  const split = names ? `Between ${names.join(', ')}` : `Split between ${group.memberCount} ${group.memberCount === 1 ? 'person' : 'people'}`
  return entry.value?.payer && entry.value.payer !== ME && place ? `${split}, paid by ${nameIn(group.id, place.payerId)}` : split
}

function go(path: string, place?: QuickPlace) {
  const hasSomething = Boolean(entry.value && !entry.value.notExpense) || picture.value !== undefined
  prefill.next = hasSomething ? { ...known.value, payerId: place?.payerId, included: place?.included ?? undefined } : undefined
  emit('chosen')
  // The page of its own has done its job. After saving, nobody wants to come back to it.
  void (route.path === '/add' ? router.replace(path) : router.push(path))
}
/** Enter goes to the first place of the list. */
function goFirst() {
  if (!entry.value || problem.value || progress.value !== undefined) return
  if (places.value.hasPersonal) return go('/personal/new')
  const [group] = places.value.groups
  if (group) go(`/groups/${group.id}/expenses/new`, group.place)
}

const field = useTemplateRef<{ focus: () => void }>('field')
const pasteNote = ref('')
async function paste() {
  pasteNote.value = ''
  try {
    const copied = await navigator.clipboard.readText()
    if (copied.trim()) text.value = copied
    else pasteNote.value = 'Nothing is copied yet. Copy the message first.'
  } catch {
    pasteNote.value = 'Paste the message into the field above yourself.'
    field.value?.focus()
  }
}
// On a phone the keyboard would cover the list, which is what most people want.
onMounted(() => { if (!window.matchMedia('(pointer: coarse)').matches) field.value?.focus() })
</script>

<template>
  <div>
    <form @submit.prevent="goFirst">
      <v-text-field
        ref="field" v-model="text" label="Type it in one line (optional)" placeholder="Dinner 1200 with Bala yesterday" autocomplete="off" enterkeyhint="go" maxlength="2000"
        persistent-placeholder clearable hide-details />
    </form>
    <div class="actions mt-3">
      <v-btn variant="tonal" color="primary" :prepend-icon="mdiClipboardTextOutline" @click="paste">Paste a message</v-btn>
      <v-btn variant="tonal" color="primary" :prepend-icon="mdiLineScan" :disabled="progress !== undefined" @click="photoPicker?.open()">Scan a bill</v-btn>
      <PhotoPicker ref="photoPicker" label="Choose a photo of a bill" @chosen="scan" />
    </div>

    <div role="status" class="mt-3">
      <p v-if="pasteNote" class="small muted">{{ pasteNote }}</p>
      <div v-if="progress !== undefined" class="known">
        <p class="small mb-2">Reading the bill on this device. The first time takes a little longer.</p>
        <v-progress-linear :model-value="progress" :indeterminate="progress === 0" color="primary" height="8" aria-label="Reading the bill" />
      </div>
      <p v-else-if="problem" class="known d-flex ga-2"><v-icon :icon="mdiAlertCircleOutline" size="22" />{{ problem }}</p>
      <div v-else-if="entry || receipt" class="known">
        <strong v-if="known.amount" class="money-large">{{ formatMoney(known.amount, known.currency ?? profile?.default_currency ?? 'INR') }}</strong>
        <span v-else class="small muted">Add the amount too, like “Dinner 1200”</span>
        <span v-if="summary" class="d-block">{{ summary }}</span>
      </div>
    </div>

    <h3 class="mt-4">Add it to</h3>
    <ul class="places">
      <li v-if="places.hasPersonal">
        <ListRow title="Personal" to="/personal/new" @click.prevent="go('/personal/new')">
          <template #start><IconTile :icon="mdiAccount" /></template>
          Only you see it
        </ListRow>
      </li>
      <li v-for="group in places.groups" :key="group.id">
        <ListRow :title="group.name" :to="`/groups/${group.id}/expenses/new`" @click.prevent="go(`/groups/${group.id}/expenses/new`, group.place)">
          <template #start><IconTile :icon="GROUP_TYPES[group.type].icon" :color="GROUP_TYPES[group.type].color" /></template>
          {{ placeText(group, group.place) }}
        </ListRow>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.known {
  padding: 12px 16px;
  border-radius: 16px;
  background: rgb(var(--v-theme-soft));
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.places {
  list-style: none;
  padding: 0;
  margin-inline: -12px;
}
</style>
