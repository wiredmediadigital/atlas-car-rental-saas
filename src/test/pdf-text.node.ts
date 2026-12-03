import { inflateSync } from 'node:zlib'

/**
 * Pulls the readable text out of a PDF.
 *
 * @react-pdf compresses its content streams and writes text as hex strings,
 * so a naive search of the raw bytes finds nothing — it finds the operator
 * soup instead, which is worse than finding nothing because it looks like a
 * failed assertion about content rather than a broken reader. Every
 * FlateDecode stream is inflated and the text-showing operands decoded,
 * roughly what a PDF reader does, so an assertion here is about what a person
 * would actually see on the page.
 *
 * Shared by the contract and invoice document tests: two copies of a PDF
 * parser is two things to get subtly different.
 */
export function decodeHexString(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '')
  let out = ''
  for (let index = 0; index + 1 < clean.length; index += 2) {
    out += String.fromCharCode(Number.parseInt(clean.slice(index, index + 2), 16))
  }
  return out
}

function decodeLiteralString(value: string): string {
  return value.replace(/\\([()\\])/g, '$1')
}

function showOperations(block: string): string {
  const pieces: Array<{ index: number; text: string }> = []

  for (const show of block.matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)) {
    pieces.push({ index: show.index, text: decodeLiteralString(show[1]!) })
  }
  for (const show of block.matchAll(/<([0-9a-fA-F\s]*)>\s*Tj/g)) {
    pieces.push({ index: show.index, text: decodeHexString(show[1]!) })
  }
  // Kerned runs: [ <54> -160 <45> … ] TJ, which is what @react-pdf emits.
  for (const array of block.matchAll(/\[((?:[^\][]|\\.)*)\]\s*TJ/g)) {
    let run = ''
    for (const piece of array[1]!.matchAll(/\(((?:\\.|[^\\)])*)\)|<([0-9a-fA-F\s]*)>/g)) {
      run += piece[1] === undefined ? decodeHexString(piece[2]!) : decodeLiteralString(piece[1])
    }
    pieces.push({ index: array.index, text: run })
  }

  return pieces
    .sort((a, b) => a.index - b.index)
    .map((piece) => piece.text)
    .join('')
}

export function extractText(pdf: Buffer): string {
  const parts: string[] = []
  const raw = pdf.toString('latin1')
  const streamPattern = /stream\r?\n/g

  let match: RegExpExecArray | null
  while ((match = streamPattern.exec(raw)) !== null) {
    const start = match.index + match[0].length
    const end = raw.indexOf('endstream', start)
    if (end === -1) continue

    let inflated: Buffer
    try {
      inflated = inflateSync(pdf.subarray(start, end))
    } catch {
      continue
    }

    // Runs inside one BT…ET are one piece of text on the page; kerning splits
    // them into several operators, so they are joined without a separator.
    const content = inflated.toString('latin1')
    for (const block of content.matchAll(/BT\b([\s\S]*?)\bET\b/g)) {
      const text = showOperations(block[1]!)
      if (text.trim() !== '') parts.push(text)
    }
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

/**
 * The same text with every space removed.
 *
 * @react-pdf emits one text object per word with its own translation matrix, so
 * where a word sits on the page is recoverable but where one word ends and the
 * next begins is not. For values written without spaces — a plate, a VIN, a
 * contract number — comparing the spaceless form is the accurate check.
 */
export function compact(text: string): string {
  return text.replace(/\s+/g, '')
}
