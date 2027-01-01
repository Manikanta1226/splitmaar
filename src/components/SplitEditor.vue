<script setup lang="ts">
import { mdiAlertCircle, mdiClose, mdiPlus } from '@mdi/js'
import { computed } from 'vue'
import { withMethod, type DraftResult, type SplitDraft, type SplitMethod } from '@/domain/expenseDraft'
import { formatMoney, parseMoney, sum } from '@/domain/money'
import { SPLIT_METHODS } from '@/labels'
import ChoiceChips from './ChoiceChips.vue'
import MemberAvatar from './MemberAvatar.vue'
import PeopleChips from './PeopleChips.vue'

export interface Person {
  id: string
  /** "You" for the user. */
  name: string
  fullName: string
  avatar?: string | null
}

// Who paid, and how the bill is divided. The parent works out the result.
const draft = defineModel<SplitDraft>({ required: true })
const props = defineProps<{ members: Person[]; total: bigint | null; currency: string; result: DraftResult }>()

const newId = () => crypto.randomUUID()
const method = computed({
  get: () => draft.value.method,
  set: (value: SplitMethod) => (draft.value = withMethod(draft.value, value, newId)),
})
const people = computed(() => props.members.map(({ id, name, fullName, avatar }) => ({ value: id, title: name, person: { name: fullName, avatar } })))

const money = (amount: bigint) => formatMoney(amount, props.currency)
const symbol = computed(() => money(0n).replace(/[\d.,\s]/g, ''))
const shareOf = (memberId: string) => money(props.result.preview.get(memberId) ?? 0n)

/** The part of the bill that is on no item: tax, tip and service charge. */
const extra = computed(() => {
  if (props.total === null) return 0n
  return props.total - sum(draft.value.items.map((item) => parseMoney(item.amount) ?? 0n))
})

const addItem = () => draft.value.items.push({ id: newId(), name: '', amount: '', memberIds: [] })
</script>

<template>
  <fieldset class="card pad">
    <legend class="legend heading-2">Paid by</legend>
    <ChoiceChips v-if="!draft.severalPayers" v-model="draft.payerId" label="Who paid" :items="people" />
    <template v-else>
      <div v-for="member in members" :key="member.id" class="person">
        <MemberAvatar :name="member.fullName" :avatar="member.avatar" :size="36" />
        <span class="name">{{ member.name }}</span>
        <v-text-field
          v-model="draft.paid[member.id]" :aria-label="`Paid by ${member.name}`" :prefix="symbol" placeholder="0" inputmode="decimal" autocomplete="off"
          density="compact" single-line hide-details class="value" />
      </div>
    </template>
    <v-checkbox v-model="draft.severalPayers" label="Several people paid" color="primary" density="compact" hide-details class="ml-n2" />
    <div role="status" class="problem">
      <template v-if="result.payerProblem"><v-icon :icon="mdiAlertCircle" size="20" /> {{ result.payerProblem }}</template>
    </div>
  </fieldset>

  <fieldset class="card pad">
    <legend class="legend heading-2">Split</legend>
    <ChoiceChips v-model="method" label="How to split" :items="SPLIT_METHODS" tiles class="mb-2" />

    <template v-if="draft.method === 'itemised'">
      <div v-for="(item, index) in draft.items" :key="item.id" class="item">
        <div class="d-flex ga-2 align-center mb-3">
          <v-text-field v-model="item.name" :label="`Item ${index + 1}`" density="comfortable" maxlength="100" hide-details />
          <v-text-field v-model="item.amount" label="Price" :prefix="symbol" inputmode="decimal" autocomplete="off" density="comfortable" hide-details class="price" />
          <v-btn :icon="mdiClose" variant="text" density="comfortable" :aria-label="`Remove item ${index + 1}`" @click="draft.items.splice(index, 1)" />
        </div>
        <PeopleChips v-model="item.memberIds" :label="`Who had item ${index + 1}`" :people="members" />
      </div>
      <v-btn variant="tonal" color="primary" :prepend-icon="mdiPlus" class="my-2" @click="addItem">Add item</v-btn>
      <p v-if="extra > 0n && !result.splitProblem" class="small muted mb-2">Tax, tip and other charges: {{ money(extra) }}, shared in proportion to the items.</p>
    </template>

    <template v-for="member in members" :key="member.id">
      <label v-if="draft.method === 'equal'" class="person pick focus-ring">
        <MemberAvatar :name="member.fullName" :avatar="member.avatar" :size="36" />
        <span :id="`name-${member.id}`" class="name">{{ member.name }}</span>
        <span class="share money" :data-testid="`share-${member.name}`">{{ shareOf(member.id) }}</span>
        <input v-model="draft.included" type="checkbox" :value="member.id" :aria-labelledby="`name-${member.id}`" class="check" />
      </label>
      <div v-else class="person">
        <MemberAvatar :name="member.fullName" :avatar="member.avatar" :size="36" />
        <span class="name">{{ member.name }}</span>
        <span class="share money" :data-testid="`share-${member.name}`">{{ shareOf(member.id) }}</span>
        <v-text-field
          v-if="draft.method === 'exact'" v-model="draft.exact[member.id]" :aria-label="member.name" :prefix="symbol" placeholder="0"
          inputmode="decimal" autocomplete="off" density="compact" single-line hide-details class="value" />
        <v-text-field
          v-else-if="draft.method === 'percentage'" v-model="draft.percentages[member.id]" :aria-label="member.name" suffix="%" placeholder="0"
          inputmode="decimal" autocomplete="off" density="compact" single-line hide-details class="value short" />
        <v-text-field
          v-else-if="draft.method === 'shares'" v-model="draft.shares[member.id]" :aria-label="member.name" suffix="×" placeholder="0"
          inputmode="numeric" autocomplete="off" density="compact" single-line hide-details class="value short" />
      </div>
    </template>

    <div role="status" class="problem mt-2">
      <template v-if="result.splitProblem"><v-icon :icon="mdiAlertCircle" size="20" /> {{ result.splitProblem }}</template>
    </div>
    <slot />
  </fieldset>
</template>

<style scoped>
/* A legend cannot be laid out like other text. Floating makes it part of the card. */
.legend {
  float: left;
  width: 100%;
  margin-bottom: 10px;
}

.legend + * {
  clear: both;
}

.person {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  margin-inline: -8px;
  padding: 4px 8px;
  border-radius: 14px;
}

.pick {
  cursor: pointer;
}

.pick:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.name {
  flex: 1 1 0;
  min-width: 0;
  font-weight: 600;
  line-height: 1.3;
  overflow-wrap: anywhere;
}

.share {
  font-weight: 600;
}

:root .value {
  flex: 0 0 132px;
}

:root .value.short {
  flex-basis: 92px;
}

.check {
  flex: none;
  width: 24px;
  height: 24px;
  accent-color: rgb(var(--v-theme-primary));
  cursor: pointer;
}

.item {
  padding: 12px 0 16px;
  border-bottom: 1px solid var(--line);
}

.price {
  max-width: 130px;
}
</style>
