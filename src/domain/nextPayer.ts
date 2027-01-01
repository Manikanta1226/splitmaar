import { compareIds } from './money'

/** Whose turn it is to pay: whoever owes the group the most. Undefined while everyone is even. */
export function nextPayer(memberIds: readonly string[], balances: ReadonlyMap<string, bigint>): string | undefined {
  const [first] = memberIds
    .map((id) => ({ id, balance: balances.get(id) ?? 0n }))
    .sort((a, b) => (a.balance === b.balance ? compareIds(a.id, b.id) : a.balance < b.balance ? -1 : 1))
  return first && first.balance < 0n ? first.id : undefined
}
