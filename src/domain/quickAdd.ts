import { addDays, isRealDate, monthNumber } from './dates'
import { MAX_AMOUNT } from './money'
import { readPaymentText } from './paymentText'

// Reads one typed line, such as "Dinner 1200 with Bala yesterday", or a pasted message from a
// bank or a UPI app. It only fills in the form: the user always sees the result before saving.

export type QuickMethod = 'upi' | 'card' | 'cash' | 'bank'

export interface QuickEntry {
  amount: bigint | null
  /** Only when a symbol or a code was typed. */
  currency: string | null
  description: string
  date: string
  groupId: string | null
  /** Names as given in the context. "me" is the user. Empty means nobody was named. */
  people: string[]
  payer: string | null
  method: QuickMethod | null
  /** For a message about money that came in, or a password: there is nothing to add. */
  notExpense: 'income' | 'secret' | null
}

export interface QuickContext {
  today: string
  /** The names of everyone the user shares a group with. */
  names: readonly string[]
  groups: readonly { id: string; name: string }[]
}

export const ME = 'me'

const CURRENCY_SIGNS: Record<string, string> = { '₹': 'INR', rs: 'INR', inr: 'INR', rupees: 'INR', '$': 'USD', usd: 'USD', '€': 'EUR', eur: 'EUR', '£': 'GBP', gbp: 'GBP', aed: 'AED', sgd: 'SGD' }

export function readQuickText(input: string, context: QuickContext): QuickEntry {
  const payment = readPaymentText(input, context.today)
  if (payment) return { currency: null, groupId: null, people: [], payer: null, ...payment }

  const text = new Line(input)
  const date = takeDate(text, context.today) ?? context.today
  const payer = takePayer(text, context.names)
  const people = takePeople(text, context.names)
  const groupId = takeGroup(text, context.groups)
  const method = takeMethod(text)
  const { amount, currency } = takeAmount(text)
  return { amount, currency, description: text.description(), date, groupId, people, payer, method, notExpense: null }
}

/** The part that is not understood yet. Whatever is left at the end is the description. */
class Line {
  rest: string
  constructor(text: string) {
    this.rest = ` ${text.replace(/\s+/g, ' ').trim()} `
  }

  /** Finds a piece and cuts it out. */
  take(pattern: RegExp): RegExpExecArray | null {
    const match = pattern.exec(this.rest)
    if (match) this.rest = `${this.rest.slice(0, match.index)} ${this.rest.slice(match.index + match[0].length)}`
    return match
  }

  description(): string {
    const words = this.rest.replace(/\s+/g, ' ').trim()
      .replace(/^(?:(?:i|we|paid|spent|bought|gave|got|had|for|on|at|the|a|an|of)\s+)+/i, '')
      .replace(/(?:^|\s+)(?:for|on|at|in|with|by|to|from|and|via|using|of|paid|spent|rs\.?|[-–,:;.&+@#/]+)(?=\s*$)/gi, '')
      .replace(/^[-–,:;.\s]+|[-–,:;\s]+$/g, '')
    return words.charAt(0).toUpperCase() + words.slice(1, 200)
  }
}

const escape = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')
const WORD_END = '(?![\\p{L}\\p{N}])'
const WORD_START = '(?<![\\p{L}\\p{N}])'

// Dates ----------------------------------------------------------------------

const MONTHS = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

function takeDate(text: Line, today: string): string | null {
  const daysAgo = [
    { days: 2, pattern: /\s(?:on )?(?:the )?day before yesterday\b|\sparson?\b/i },
    { days: 1, pattern: /\syesterday\b|\skal\b|\slast night\b/i },
    { days: 0, pattern: /\stoday\b|\saaj\b|\stonight\b|\sthis (?:morning|afternoon|evening)\b/i },
  ].find(({ pattern }) => text.take(pattern))
  if (daysAgo) return addDays(today, -daysAgo.days)

  const ago = text.take(/\s(\d{1,2}) days? ago\b/i)
  if (ago) return addDays(today, -Number(ago[1]))

  const [year] = today.split('-').map(Number) as [number]
  /** Without a year it is the latest one that is not in the future. */
  const build = (day: string, month: number, itsYear?: string) => {
    const full = (value: number) => `${value}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`
    const date = itsYear ? full(itsYear.length === 2 ? 2000 + Number(itsYear) : Number(itsYear)) : full(year) > today ? full(year - 1) : full(year)
    return isRealDate(date) ? date : null
  }
  const attempts: [RegExp, (match: RegExpExecArray) => string | null][] = [
    [new RegExp(`\\s(?:on )?(\\d{1,2})(?:st|nd|rd|th)? (${MONTHS})\\b(?:,? (20\\d\\d)\\b)?`, 'i'), (m) => build(m[1]!, monthNumber(m[2]!), m[3])],
    [new RegExp(`\\s(?:on )?(${MONTHS}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? (20\\d\\d)\\b)?`, 'i'), (m) => build(m[2]!, monthNumber(m[1]!), m[3])],
    // With a year, or after "on". Otherwise "1/2 kg paneer" would be the first of February.
    [/\s(?:on )?(\d{1,2})[/.-](\d{1,2})[/.-](20\d\d|\d\d)\b/i, (m) => build(m[1]!, Number(m[2]), m[3])],
    [/\son (\d{1,2})[/-](\d{1,2})\b/i, (m) => build(m[1]!, Number(m[2]))],
  ]
  for (const [pattern, read] of attempts) {
    const match = pattern.exec(text.rest)
    const date = match && read(match)
    if (date) {
      text.take(pattern)
      return date
    }
  }

  const weekday = text.take(/\s(?:on |last |on last )(sun|mon|tue|wed|thu|fri|sat)(?:s|r|rs|nes|ur)?(?:day)?\b/i)
  if (weekday) {
    const wanted = WEEKDAYS.indexOf(weekday[1]!.toLowerCase())
    for (let days = 1; days <= 7; days++) {
      const date = addDays(today, -days)
      const [y, m, d] = date.split('-').map(Number) as [number, number, number]
      if (new Date(y, m - 1, d).getDay() === wanted) return date
    }
  }
  return null
}

// People ---------------------------------------------------------------------

/** Full names first, then first names that only one person has. Longer ones win, so "Asha Rao" is not read as "Asha". */
function namePatterns(names: readonly string[]): { spoken: string; name: string }[] {
  const unique = [...new Set(names.map((name) => name.trim()))].filter(Boolean)
  const first = (name: string) => name.split(' ')[0]!.toLowerCase()
  const shorts = unique.filter((name) => name.includes(' ') && first(name).length > 1 && unique.filter((other) => first(other) === first(name)).length === 1)
  return [
    ...unique.map((name) => ({ spoken: name.toLowerCase(), name })),
    ...shorts.map((name) => ({ spoken: first(name), name })),
  ].sort((a, b) => b.spoken.length - a.spoken.length)
}

function takePayer(text: Line, names: readonly string[]): string | null {
  const known = namePatterns(names)
  if (known.length > 0) {
    const anyone = known.map(({ spoken }) => escape(spoken)).join('|')
    const match =
      text.take(new RegExp(`${WORD_START}(${anyone})(?: has| ne)? (?:paid|pays|spent)${WORD_END}(?: for${WORD_END})?`, 'iu')) ??
      text.take(new RegExp(`${WORD_START}paid by (${anyone})${WORD_END}`, 'iu'))
    if (match) return known.find(({ spoken }) => spoken === match[1]!.toLowerCase())!.name
  }
  return text.take(/\s(?:i(?: have|'ve)?|maine) paid\b(?: for\b)?|\spaid by me\b/i) ? ME : null
}

/** "with Bala and Chitra" is the user and those two. "for Bala" is only Bala. */
function takePeople(text: Line, names: readonly string[]): string[] {
  const known = namePatterns(names)
  const people: string[] = []
  if (known.length > 0) {
    const one = `(?:${known.map(({ spoken }) => escape(spoken)).join('|')}|me)${WORD_END}`
    const match = text.take(new RegExp(`${WORD_START}(with|w/|for|between) ?(${one}(?:(?: ?, ?(?:and )?| and | ?& ?| ?\\+ ?)${one})*)`, 'iu'))
    if (match) {
      for (const spoken of match[2]!.toLowerCase().split(/ ?, ?(?:and )?| and | ?& ?| ?\+ ?/)) {
        const name = spoken === ME ? ME : known.find((row) => row.spoken === spoken)?.name
        if (name && !people.includes(name)) people.push(name)
      }
      if (/^w/i.test(match[1]!) && !people.includes(ME)) people.unshift(ME)
    }
  }
  return people
}

function takeGroup(text: Line, groups: readonly { id: string; name: string }[]): string | null {
  const longestFirst = [...groups].filter(({ name }) => name.trim().length > 1).sort((a, b) => b.name.length - a.name.length)
  for (const { id, name } of longestFirst) {
    if (text.take(new RegExp(`(?:\\s(?:in|for|to|at|on))?(?: the)? #?${WORD_START}${escape(name.trim().replace(/\s+/g, ' '))}${WORD_END}(?: group${WORD_END})?`, 'iu'))) return id
  }
  return null
}

// How and how much -----------------------------------------------------------

function takeMethod(text: Line): QuickMethod | null {
  // "Gift card" and "bank fees" are things people buy, so a card or a bank needs a word before it.
  if (text.take(/\s(?:(?:by|via|using|in|with) )?(?:upi|gpay|google ?pay|phone ?pe|paytm|bhim)\b/i)) return 'upi'
  if (text.take(/\s(?:by|via|using|with|on) (?:my )?(?:credit |debit )?card\b/i)) return 'card'
  if (text.take(/\s(?:by|via|using) (?:bank(?: transfer)?|neft|imps)\b/i)) return 'bank'
  if (text.take(/\s(?:(?:by|in|with) )?cash\b/i)) return 'cash'
  return null
}

const UNITS: Record<string, bigint> = { k: 1_000n, thousand: 1_000n, l: 100_000n, lac: 100_000n, lakh: 100_000n, lakhs: 100_000n }

/** An amount next to a currency wins, and otherwise the largest number: "3 coffees 450" is 450. */
function takeAmount(text: Line): { amount: bigint | null; currency: string | null } {
  const number = String.raw`(\d+(?:,\d{2,3})*(?:\.\d{1,2})?)(?: ?(k|thousand|lakhs?|lac|l)\b)?`
  const before = new RegExp(String.raw`(?<![\p{L}\p{N}])(₹|\$|€|£|rs\.?|inr|usd|eur|gbp|aed|sgd) ?${number}(?:/-)?(?![\p{L}\p{N}])`, 'iu')
  const after = new RegExp(String.raw`(?<![\p{L}\p{N}.])${number}(?:/-| ?(₹|\$|€|£|rs\b\.?|rupees\b|inr\b|usd\b|eur\b|gbp\b|aed\b|sgd\b))`, 'iu')

  const value = (digits: string, unit?: string): bigint | null => {
    const [whole = '0', part = ''] = digits.replaceAll(',', '').split('.')
    const paise = (BigInt(whole) * 100n + BigInt(part.padEnd(2, '0'))) * (unit ? UNITS[unit.toLowerCase()]! : 1n)
    return paise > 0n && paise <= MAX_AMOUNT ? paise : null
  }
  const code = (sign?: string) => (sign ? (CURRENCY_SIGNS[sign.toLowerCase().replace('.', '')] ?? null) : null)

  const first = before.exec(text.rest)
  if (first && value(first[2]!, first[3]) !== null) {
    text.take(before)
    return { amount: value(first[2]!, first[3]), currency: code(first[1]) }
  }
  const second = after.exec(text.rest)
  if (second && value(second[1]!, second[2]) !== null) {
    text.take(after)
    return { amount: value(second[1]!, second[2]), currency: second[0].endsWith('/-') ? 'INR' : code(second[3]) }
  }

  const plain = [...text.rest.matchAll(new RegExp(String.raw`(?<![\p{L}\p{N}.])${number}(?![\p{L}\p{N}%]|\.\d)`, 'giu'))]
    .flatMap((match) => {
      const amount = value(match[1]!, match[2])
      return amount === null ? [] : [{ match, amount }]
    })
  if (plain.length === 0) return { amount: null, currency: null }
  const best = plain.reduce((most, row) => (row.amount >= most.amount ? row : most))
  text.rest = `${text.rest.slice(0, best.match.index)} ${text.rest.slice(best.match.index + best.match[0].length)}`
  return { amount: best.amount, currency: null }
}

// Where it belongs -----------------------------------------------------------

export interface QuickMember {
  id: string
  name: string
  isMe: boolean
}

export interface QuickPlace {
  groupId: string
  /** Null means everyone. */
  included: string[] | null
  payerId: string
}

/** The groups in which everyone who was named can be found, in the order that was given. */
export function placesFor(entry: QuickEntry, groups: readonly { id: string; members: readonly QuickMember[] }[]): QuickPlace[] {
  return groups.flatMap(({ id, members }) => {
    if (entry.groupId !== null && entry.groupId !== id) return []
    const find = (name: string) => members.find((member) => (name === ME ? member.isMe : !member.isMe && member.name.trim() === name))?.id
    const me = find(ME)
    const payerId = entry.payer ? find(entry.payer) : me
    const included = entry.people.map(find)
    if (!payerId || included.includes(undefined)) return []
    return [{ groupId: id, included: included.length > 0 ? (included as string[]) : null, payerId }]
  })
}
