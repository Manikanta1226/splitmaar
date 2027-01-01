export interface TripCard {
  title: string
  dates: string
  total: string
  facts: string[]
  /** The largest categories, at most four. */
  categories: { name: string; amount: string; percent: number }[]
}

const WIDTH = 1080
const HEIGHT = 1350
const EDGE = 84
const FONT = '"Anek Latin", system-ui, sans-serif'

/** A picture for the group chat: what the trip cost, without saying who owes what. */
export async function drawTripCard({ title, dates, total, facts, categories }: TripCard): Promise<Blob> {
  // Without this, the first picture could be drawn before the font has loaded. ₹ is in a file of its own.
  await Promise.all([document.fonts.load(`700 40px ${FONT}`, 'A'), document.fonts.load(`700 40px ${FONT}`, '₹')]).catch(() => undefined)
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT })
  const context = canvas.getContext('2d')!

  /** One line that gets smaller letters instead of being cut off. */
  function line(text: string, x: number, y: number, size: number, options: { weight?: number; color?: string; room?: number; align?: CanvasTextAlign } = {}) {
    const { weight = 600, color = '#FFFFFF', room = WIDTH - 2 * EDGE, align = 'left' } = options
    let used = size
    do context.font = `${weight} ${used}px ${FONT}`
    while (context.measureText(text).width > room && (used -= 2) > 20)
    context.fillStyle = color
    context.textAlign = align
    context.fillText(text, x, y, room)
  }

  context.fillStyle = '#1B2168'
  context.fillRect(0, 0, WIDTH, HEIGHT)
  // The logo: one bill, split.
  context.globalAlpha = 0.08
  context.fillStyle = '#FFFFFF'
  for (const [x, y, from] of [[830, 210, Math.PI / 2], [872, 250, -Math.PI / 2]] as const) {
    context.beginPath()
    context.arc(x, y, 330, from, from + Math.PI)
    context.fill()
  }
  context.globalAlpha = 1

  line(title, EDGE, 190, 84, { weight: 750 })
  line(dates, EDGE, 256, 38, { color: '#C5CBFA' })
  line('We spent', EDGE, 420, 42, { color: '#C5CBFA' })
  line(total, EDGE, 548, 138, { weight: 750 })
  line(facts.join('  ·  '), EDGE, 620, 38, { color: '#C5CBFA' })

  categories.slice(0, 4).forEach(({ name, amount, percent }, index) => {
    const y = 760 + index * 116
    line(name, EDGE, y, 42, { weight: 650, room: 520 })
    line(amount, WIDTH - EDGE, y, 42, { weight: 650, room: 380, align: 'right' })
    const full = WIDTH - 2 * EDGE
    for (const [width, color] of [[full, 'rgba(255, 255, 255, 0.18)'], [Math.max((full * percent) / 100, 20), '#FFB31F']] as const) {
      context.fillStyle = color
      context.beginPath()
      context.roundRect(EDGE, y + 22, width, 20, 10)
      context.fill()
    }
  })

  line('Splitmaar', EDGE, HEIGHT - 74, 40, { weight: 750 })
  line('One bill, split.', WIDTH - EDGE, HEIGHT - 74, 34, { color: '#C5CBFA', align: 'right' })
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No picture'))), 'image/png'))
}
