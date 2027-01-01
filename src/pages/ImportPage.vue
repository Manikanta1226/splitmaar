<script setup lang="ts">
import { mdiFileDelimited, mdiSwapHorizontal } from '@mdi/js'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { computed, ref, shallowRef, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'
import { toMessage } from '@/api/errors'
import { fetchDefaultCategories } from '@/api/expenses'
import { addGuest, createGroup, fetchGroup } from '@/api/groups'
import { sendBatch, toBatches, type ImportBatch } from '@/api/importing'
import type { CurrencyCode } from '@/api/profile'
import ChoiceChips from '@/components/ChoiceChips.vue'
import IconTile from '@/components/IconTile.vue'
import PageHeader from '@/components/PageHeader.vue'
import { useProfile } from '@/composables/useProfile'
import { isOffline } from '@/connection'
import { formatDate } from '@/domain/dates'
import { formatMoney } from '@/domain/money'
import { groupNameOf, importedBalances, peopleIn, readSplitwise, type ImportedCurrency, type SplitwiseFile } from '@/domain/splitwise'
import { balanceColor, CURRENCIES } from '@/labels'
import { reload } from '@/queryClient'
import { useSessionStore } from '@/stores/session'
import { useUiStore } from '@/stores/ui'

// Moves a group from Splitwise to here: its people, expenses and payments, from the file that Splitwise exports.

const router = useRouter()
const session = useSessionStore()
const ui = useUiStore()
const { profile } = useProfile()
const { data: categories } = useQuery({ queryKey: ['default-categories'], queryFn: fetchDefaultCategories, staleTime: Infinity })

// The file -------------------------------------------------------------------

const MAX_BYTES = 5_000_000
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
const file = shallowRef<SplitwiseFile>()
const fileError = ref('')
const name = ref('')
/** The number of the user among the people in the file. */
const me = ref('')

async function read(chosen: File) {
  fileError.value = ''
  file.value = undefined
  const found = chosen.size > MAX_BYTES ? null : readSplitwise(await chosen.text())
  if (!found) return void (fileError.value = 'This is not a file from Splitwise. It should end in .csv and have a column for each person.')
  if (!found.currencies.some(isPossible)) return void (fileError.value = `There is nothing in this file that can be added. A group can use ${CURRENCIES.join(', ')}.`)
  file.value = found
  name.value = groupNameOf(chosen.name) || 'From Splitwise'
  const mine = profile.value?.display_name.toLowerCase() ?? ''
  const same = found.people.findIndex((person) => person.toLowerCase() === mine)
  const first = found.people.findIndex((person) => person.toLowerCase().split(' ')[0] === mine.split(' ')[0])
  me.value = same !== -1 ? String(same) : first !== -1 ? String(first) : ''
}
function onFileChosen(event: Event) {
  const input = event.target as HTMLInputElement
  const chosen = input.files?.[0]
  input.value = '' // lets the same file be chosen again
  if (chosen) void read(chosen)
}

// What it becomes ------------------------------------------------------------

const isPossible = ({ currency }: ImportedCurrency) => (CURRENCIES as string[]).includes(currency)
const left = computed(() => file.value?.currencies.filter((row) => !isPossible(row)) ?? [])
const count = (number: number, one: string, more: string) => `${number.toLocaleString('en-IN')} ${number === 1 ? one : more}`

/** One group for each currency, because two currencies are never added up. */
const groups = computed(() => {
  if (!file.value) return []
  const { people, currencies } = file.value
  return currencies.filter(isPossible).map((records, index) => {
    const dates = [...records.expenses, ...records.payments].map((row) => row.date).sort()
    const balances = importedBalances(records, people.length)
    return {
      records,
      name: index === 0 ? name.value.trim() : `${name.value.trim().slice(0, 50)} (${records.currency})`,
      text: [
        records.expenses.length > 0 && count(records.expenses.length, 'expense', 'expenses'),
        records.payments.length > 0 && count(records.payments.length, 'payment', 'payments'),
      ].filter(Boolean).join(' and '),
      dates: `${formatDate(dates[0]!)} to ${formatDate(dates.at(-1)!)}`,
      people: [...peopleIn(records)].sort((a, b) => a - b).map((person) => ({ person, name: people[person]!, balance: balances[person]! })),
    }
  })
})
const balanceText = (balance: bigint, currency: string) =>
  balance === 0n ? 'Settled up' : balance > 0n ? `Is owed ${formatMoney(balance, currency)}` : `Owes ${formatMoney(-balance, currency)}`

// Adding it ------------------------------------------------------------------

/** Everything gets its id once, so after a lost connection the same import goes on where it stopped. */
interface Plan {
  groupId: string
  name: string
  currency: CurrencyCode
  guests: { person: number; id: string; name: string }[]
  records: ImportedCurrency
  batches?: ImportBatch[]
}
let plans: Plan[] | undefined
const isStarted = ref(false)
const done = ref(0)
const steps = ref(1)

const start = useMutation({
  mutationFn: async () => {
    const { people } = file.value!
    const mine = Number(me.value)
    plans ??= groups.value.map((group) => ({
      groupId: crypto.randomUUID(),
      name: group.name,
      currency: group.records.currency as CurrencyCode,
      guests: group.people.filter(({ person }) => person !== mine).map(({ person }) => ({ person, id: crypto.randomUUID(), name: people[person]!.slice(0, 50) })),
      records: group.records,
    }))
    isStarted.value = true
    done.value = 0
    steps.value = plans.reduce((sum, plan) => sum + 2 + plan.guests.length + Math.ceil((plan.records.expenses.length + plan.records.payments.length) / 500), 0)

    const icons = new Map((categories.value ?? await fetchDefaultCategories()).map((category) => [category.icon, category.id]))
    for (const plan of plans) {
      await createGroup(plan.groupId, { name: plan.name, type: 'other', currency: plan.currency })
      done.value++
      for (const guest of plan.guests) {
        await addGuest(guest.id, plan.groupId, guest.name)
        done.value++
      }
      const myId = (await fetchGroup(plan.groupId))!.group_members.find((member) => member.user_id === session.userId)!.id
      const memberIds = people.map((_, person) => plan.guests.find((guest) => guest.person === person)?.id ?? myId)
      plan.batches ??= toBatches(plan.records, memberIds, (icon) => icons.get(icon ?? 'tag') ?? icons.get('tag')!)
      done.value++
      for (const batch of plan.batches) {
        await sendBatch(plan.groupId, batch)
        done.value++
      }
    }
    return plans[0]!.groupId
  },
  onSuccess: async (groupId) => {
    const total = groups.value.reduce((sum, { records }) => sum + records.expenses.length + records.payments.length, 0)
    await reload(['groups'], ['friends'], ['personal', 'spending'], ['personal', 'days'])
    ui.showToast(`${count(total, 'entry', 'entries')} added. Now invite your friends in the settings of the group.`)
    ui.celebrate()
    await router.replace(plans!.length === 1 ? `/groups/${groupId}` : '/groups')
  },
})
</script>

<template>
  <div class="page narrow">
    <PageHeader title="Bring a group from Splitwise" parent="/groups" />
    <div class="stack">
      <section class="card pad">
        <div class="d-flex ga-4 align-center">
          <IconTile :icon="mdiSwapHorizontal" />
          <p>In Splitwise, open the group and choose “Export as spreadsheet”. Then choose that file here. It is read on this device.</p>
        </div>
        <v-btn
          class="mt-4" color="primary" :variant="file ? 'tonal' : 'flat'" size="large" block :prepend-icon="mdiFileDelimited" :disabled="isStarted"
          @click="fileInput?.click()">
          {{ file ? 'Choose another file' : 'Choose the file' }}
        </v-btn>
        <input ref="fileInput" type="file" accept=".csv,text/csv" hidden aria-label="Choose the file from Splitwise" @change="onFileChosen" />
        <v-alert v-if="fileError" type="error" class="mt-4" :text="fileError" />
      </section>

      <template v-if="file">
        <section class="card pad">
          <h2 class="mb-3">Which one is you?</h2>
          <fieldset :disabled="isStarted">
            <ChoiceChips v-model="me" label="Which one is you?" :items="file.people.map((person, index) => ({ value: String(index), title: person, person: { name: person } }))" />
          </fieldset>
          <v-text-field v-model="name" label="Name of the group" maxlength="50" autocomplete="off" hide-details :disabled="isStarted" class="mt-5" />
        </section>

        <section v-for="group in groups" :key="group.records.currency" class="card pad">
          <h2>{{ group.name || 'The group' }}</h2>
          <p class="muted">{{ group.text }}, {{ group.dates }}</p>
          <ul class="people">
            <li v-for="row in group.people" :key="row.person">
              <span>{{ row.name }}{{ String(row.person) === me ? ' (you)' : '' }}</span>
              <strong :class="balanceColor(row.balance) || 'muted'">{{ balanceText(row.balance, group.records.currency) }}</strong>
            </li>
          </ul>
          <p class="small muted mt-2">These balances should be the same as in Splitwise.</p>
        </section>

        <v-alert v-if="left.length > 0" type="warning">
          Left out: {{ left.map((row) => `${row.currency} (${count(row.expenses.length + row.payments.length, 'entry', 'entries')})`).join(', ') }}. A group can use {{ CURRENCIES.join(', ') }}.
        </v-alert>
        <v-alert v-if="file.skipped.length > 0" type="warning">
          {{ count(file.skipped.length, 'line', 'lines') }} could not be read and {{ file.skipped.length === 1 ? 'is' : 'are' }} left out: line
          {{ file.skipped.slice(0, 10).join(', ') }}{{ file.skipped.length > 10 ? ' and more' : '' }}.
        </v-alert>
        <v-alert v-if="start.error.value" type="error">
          {{ toMessage(start.error.value) }} Nothing is added twice when you go on.
        </v-alert>

        <div class="form-actions">
          <div v-if="start.isPending.value" class="card pad" role="status">
            <p class="mb-2">Adding the group. Please keep this page open.</p>
            <v-progress-linear :model-value="(done / steps) * 100" color="primary" height="8" aria-label="Adding the group" />
          </div>
          <v-btn
            v-else color="primary" variant="flat" size="large" block :disabled="!me || !name.trim() || isOffline" @click="start.mutate()">
            {{ start.error.value ? 'Go on' : me ? 'Add it to Splitmaar' : 'Choose which one is you' }}
          </v-btn>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.people {
  list-style: none;
  padding: 0;
  margin-top: 12px;
}

.people li {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 16px;
  padding: 8px 0;
  overflow-wrap: anywhere;
}

.people li + li {
  border-top: 1px solid var(--line);
}
</style>
