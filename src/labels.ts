import {
  mdiAccountGroup, mdiAccountMinus, mdiAccountPlus, mdiAirplane, mdiBabyCarriage, mdiBagSuitcase, mdiCar, mdiCart, mdiCash, mdiCashCheck, mdiCellphone, mdiChartArc,
  mdiCoffee, mdiCommentText, mdiDelete, mdiDumbbell, mdiEqual, mdiFlash, mdiFood, mdiGasStation, mdiGift, mdiHandWave, mdiHeart, mdiHome, mdiMovie, mdiPaw, mdiPencil,
  mdiPercent, mdiReceiptText, mdiReceiptTextOutline, mdiRepeat, mdiRestore, mdiSchool, mdiShopping, mdiTag,
} from '@mdi/js'
import type { GroupType } from '@/api/groups'
import type { Frequency, PaymentMethod } from '@/api/personal'
import type { CurrencyCode } from '@/api/profile'
import type { SettlementMethod } from '@/api/settlements'
import type { SplitMethod } from '@/domain/expenseDraft'
import { formatMoney } from '@/domain/money'

export const CURRENCIES: CurrencyCode[] = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD']

export const GROUP_TYPES: Record<GroupType, { title: string; icon: string; color: string }> = {
  trip: { title: 'Trip', icon: mdiBagSuitcase, color: '#0E7490' },
  home: { title: 'Home', icon: mdiHome, color: '#6D28D9' },
  couple: { title: 'Couple', icon: mdiHeart, color: '#BE185D' },
  other: { title: 'Other', icon: mdiAccountGroup, color: '#1D4ED8' },
}

export const SPLIT_METHODS: { value: SplitMethod; title: string; done: string; icon: string }[] = [
  { value: 'equal', title: 'Equally', done: 'Split equally', icon: mdiEqual },
  { value: 'exact', title: 'Amounts', done: 'Split by exact amounts', icon: mdiCash },
  { value: 'percentage', title: 'Percent', done: 'Split by percentage', icon: mdiPercent },
  { value: 'shares', title: 'Shares', done: 'Split by shares', icon: mdiChartArc },
  { value: 'itemised', title: 'Items', done: 'Split by items on the bill', icon: mdiReceiptTextOutline },
]

export const SETTLEMENT_METHODS: { value: SettlementMethod; title: string }[] = [
  { value: 'upi', title: 'UPI' },
  { value: 'cash', title: 'Cash' },
  { value: 'bank', title: 'Bank transfer' },
  { value: 'other', title: 'Other' },
]

export const PAYMENT_METHODS: { value: PaymentMethod; title: string }[] = [
  { value: 'upi', title: 'UPI' },
  { value: 'cash', title: 'Cash' },
  { value: 'card', title: 'Card' },
  { value: 'bank', title: 'Bank transfer' },
  { value: 'other', title: 'Other' },
]
export const paymentMethodTitle = (value: PaymentMethod | null): string => PAYMENT_METHODS.find((method) => method.value === value)?.title ?? ''

export const FREQUENCIES: Record<Frequency, string> = { weekly: 'Every week', monthly: 'Every month' }

/** What is left of a budget, in words. */
export function budgetText(spent: bigint, limit: bigint, currency: string): string {
  if (spent === limit) return 'nothing left'
  return spent < limit ? `${formatMoney(limit - spent, currency)} left` : `${formatMoney(spent - limit, currency)} over`
}

/** Always says the direction in words, because colour alone does not reach everyone. */
export function myBalanceText(balance: bigint, currency: string): string {
  if (balance === 0n) return 'You are settled up'
  return balance < 0n ? `You owe ${formatMoney(-balance, currency)}` : `You are owed ${formatMoney(balance, currency)}`
}

/** Vuetify text colours for owing and being owed. They only add to the words. */
export const balanceColor = (balance: bigint): string => (balance === 0n ? '' : balance < 0n ? 'text-error' : 'text-success')

export interface CategoryLook {
  title: string
  icon: string
  color: string
}

/** The database stores the names on the left. */
export const CATEGORY_ICONS: Record<string, CategoryLook> = {
  tag: { title: 'Tag', icon: mdiTag, color: '#546E7A' },
  food: { title: 'Food', icon: mdiFood, color: '#E65100' },
  coffee: { title: 'Coffee', icon: mdiCoffee, color: '#8D5524' },
  cart: { title: 'Cart', icon: mdiCart, color: '#2E7D32' },
  shopping: { title: 'Shopping bag', icon: mdiShopping, color: '#C2185B' },
  car: { title: 'Car', icon: mdiCar, color: '#1565C0' },
  'gas-station': { title: 'Fuel', icon: mdiGasStation, color: '#37608C' },
  airplane: { title: 'Plane', icon: mdiAirplane, color: '#00838F' },
  home: { title: 'House', icon: mdiHome, color: '#7B1FA2' },
  flash: { title: 'Power', icon: mdiFlash, color: '#F2A100' },
  cellphone: { title: 'Phone', icon: mdiCellphone, color: '#5E35B1' },
  movie: { title: 'Film', icon: mdiMovie, color: '#5A37C8' },
  heart: { title: 'Heart', icon: mdiHeart, color: '#D32F2F' },
  dumbbell: { title: 'Gym', icon: mdiDumbbell, color: '#00796B' },
  school: { title: 'School', icon: mdiSchool, color: '#303F9F' },
  gift: { title: 'Gift', icon: mdiGift, color: '#D84315' },
  paw: { title: 'Paw', icon: mdiPaw, color: '#8E6E00' },
  baby: { title: 'Pram', icon: mdiBabyCarriage, color: '#C2467B' },
}
export const categoryLook = (name: string | undefined): CategoryLook => CATEGORY_ICONS[name ?? ''] ?? CATEGORY_ICONS.tag!

/** The picture of an entry in the activity feed and in the notifications. */
export function activityLook(action: string): { icon: string; color: string } {
  switch (action) {
    case 'expense_added':
    case 'expenses_imported': return { icon: mdiReceiptText, color: '#3F51D9' }
    case 'expense_restored':
    case 'settlement_restored': return { icon: mdiRestore, color: '#0A7547' }
    case 'repeat_started':
    case 'repeat_stopped': return { icon: mdiRepeat, color: '#0E7490' }
    case 'reminder_sent': return { icon: mdiHandWave, color: '#B45309' }
    case 'expense_edited': return { icon: mdiPencil, color: '#0E7490' }
    case 'expense_deleted':
    case 'settlement_deleted': return { icon: mdiDelete, color: '#BC3014' }
    case 'settlement_added': return { icon: mdiCashCheck, color: '#0A7547' }
    case 'comment_added': return { icon: mdiCommentText, color: '#B45309' }
    case 'member_joined':
    case 'guest_added':
    case 'guest_claimed': return { icon: mdiAccountPlus, color: '#6D28D9' }
    case 'member_left':
    case 'member_removed': return { icon: mdiAccountMinus, color: '#575D7E' }
    default: return { icon: mdiAccountGroup, color: '#575D7E' }
  }
}
