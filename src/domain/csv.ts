/**
 * A CSV file that Excel, Google Sheets and LibreOffice open correctly. Text that starts
 * like a formula gets an apostrophe in front: group names come from other people, and a
 * spreadsheet would run them.
 */
export function toCsv(rows: readonly (readonly string[])[]): string {
  const cell = (text: string) => {
    // A negative amount is no formula.
    const safe = /^\s*[=+\-@]/.test(text) && !/^-\d+(\.\d+)?$/.test(text) ? `'${text}` : text
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
  }
  // Without the mark at the start, Excel shows ₹ and names in Indian scripts as garbage.
  return `\uFEFF${rows.map((row) => `${row.map(cell).join(',')}\r\n`).join('')}`
}

/** The opposite: the cells of each line. Quoted cells can hold commas, quotes and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let isQuoted = false
  const endCell = () => { row.push(cell); cell = '' }
  const input = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < input.length; index++) {
    const character = input[index]!
    if (isQuoted) {
      if (character !== '"') cell += character
      else if (input[index + 1] === '"') cell += input[++index]!
      else isQuoted = false
    } else if (character === '"' && cell === '') {
      isQuoted = true
    } else if (character === ',') {
      endCell()
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && input[index + 1] === '\n') index++
      endCell()
      rows.push(row)
      row = []
    } else {
      cell += character
    }
  }
  if (cell !== '' || row.length > 0) {
    endCell()
    rows.push(row)
  }
  return rows
}
