/**
 * CSV parsing and template generation, shared by every import in the product.
 *
 * Written here rather than pulled in: the requirement is one well-understood
 * format — RFC 4180 plus the tolerances real spreadsheets need — and a
 * dependency would be a larger surface than the code it replaces.
 */

export interface ParsedCsv {
  readonly headers: string[]
  readonly rows: string[][]
  /**
   * Which line of the file the header row was found on, 1-based.
   *
   * 1 for every ordinary file. Higher only when the file opened with this
   * product's own export banner, which is skipped — the number is kept so the
   * import preview still names the line somebody has to go and fix in their
   * spreadsheet, rather than a line six rows above it.
   */
  readonly headerLine: number
}

/**
 * The first cell of the first line of a file this product exported.
 *
 * WHY A MARKER AND NOT A HEURISTIC. An export opens with a provenance banner —
 * who, what, which rows, how many, when — and the importer has to get past it,
 * or an agency cannot re-import its own fleet without hand-editing the file
 * first. The tempting shortcut is "skip any leading line that does not look
 * like a header", and it is the wrong one: it turns a genuinely broken file
 * into a silently half-read one, and makes "is this line data?" a guess that
 * every future reader makes differently.
 *
 * So the exporter writes an exact sentence and the importer matches that exact
 * sentence — first line, first cell, nothing else. A file that does not carry
 * it is parsed exactly as it always was. A file that carries it but has had its
 * banner mangled, so that no blank line separates the banner from the table, is
 * also parsed exactly as it always was, and is therefore refused with the same
 * errors as before. Recognising our own documented shape is not a licence to
 * tolerate a shape we do not recognise.
 *
 * THE VERSION IS PART OF THE MARKER. If the banner's shape ever changes in a
 * way a reader has to know about, the marker changes with it, and a file
 * written by the older exporter still says truthfully which shape it is.
 *
 * SPELLED IN FULL, never `v1`. The marker goes into every export this product
 * writes, so it must not carry a short token that collides with a record
 * identifier — `v1`, `c1`, a plate fragment. An export is searched, grepped and
 * asserted against as text, and a two-character version suffix turns every one
 * of those into a false positive.
 */
export const PEVVY_EXPORT_MARKER = 'Pevvy export format 1'

/**
 * Where the table starts: the line after the banner's blank separator.
 *
 * 0 — the file's own first line — for anything that is not one of our exports,
 * and for one of our exports whose banner no longer ends in a blank line.
 */
function findHeaderRow(rows: readonly (readonly string[])[]): number {
  const first = rows[0]
  if (!first || first[0]?.trim() !== PEVVY_EXPORT_MARKER) return 0

  for (let index = 1; index < rows.length; index += 1) {
    if (rows[index]!.every((cell) => cell.trim() === '')) {
      // A banner with nothing after it is not a table. Left where it is, so
      // such a file fails exactly the way any other file with no rows does.
      return index + 1 < rows.length ? index + 1 : 0
    }
  }

  return 0
}

/**
 * RFC 4180, plus what spreadsheets actually emit: CRLF or LF, a UTF-8
 * byte-order mark, and quoted fields containing commas, newlines and doubled
 * quotes.
 */
export function parseCsv(text: string): ParsedCsv {
  const input = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []

  let field = ''
  let row: string[] = []
  let inQuotes = false
  let index = 0

  const endField = () => {
    row.push(field)
    field = ''
  }
  const endRow = () => {
    endField()
    // Ignore the trailing blank line almost every file ends with.
    if (row.length > 1 || row[0] !== '') rows.push(row)
    row = []
  }

  while (index < input.length) {
    const char = input[index]!

    if (inQuotes) {
      if (char === '"') {
        if (input[index + 1] === '"') {
          field += '"'
          index += 2
          continue
        }
        inQuotes = false
        index += 1
        continue
      }
      field += char
      index += 1
      continue
    }

    if (char === '"' && field === '') {
      inQuotes = true
      index += 1
      continue
    }
    if (char === ',') {
      endField()
      index += 1
      continue
    }
    if (char === '\r') {
      index += 1
      continue
    }
    if (char === '\n') {
      endRow()
      index += 1
      continue
    }

    field += char
    index += 1
  }

  if (field !== '' || row.length > 0) endRow()

  const headerRow = findHeaderRow(rows)
  const headers = (rows[headerRow] ?? []).map((header) => header.trim())
  return { headers, rows: rows.slice(headerRow + 1), headerLine: headerRow + 1 }
}

export function escapeCsvValue(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

export function buildCsv(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const lines = [headers.map(escapeCsvValue).join(',')]
  for (const row of rows) lines.push(row.map(escapeCsvValue).join(','))
  return `${lines.join('\n')}\n`
}

/**
 * Accepts the date shapes spreadsheets export; returns ISO or null.
 *
 * Day-first is preferred when both readings are possible, because that is what
 * the majority of the world's spreadsheets produce.
 */
export function normaliseImportedDate(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed === '') return null

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed)
  if (iso) {
    return `${iso[1]}-${iso[2]!.padStart(2, '0')}-${iso[3]!.padStart(2, '0')}`
  }

  const slashed = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(trimmed)
  if (slashed) {
    const first = Number(slashed[1])
    const second = Number(slashed[2])
    const year = slashed[3]!

    const day = first > 12 ? first : second > 12 ? second : first
    const month = first > 12 ? second : second > 12 ? first : second
    if (month < 1 || month > 12 || day < 1 || day > 31) return null

    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }

  return null
}
