export interface TaxRegistrationSource {
  readonly display_name?: string | null
  readonly registration_identifier?: string | null
}

export interface DocumentTaxRegistration {
  readonly taxName: string
  readonly registrationNumber: string
}

/** Keep only the original, nonblank and distinct registrations frozen on a document. */
export function uniqueDocumentTaxRegistrations(
  components: readonly TaxRegistrationSource[],
): DocumentTaxRegistration[] {
  const registrations = new Map<string, DocumentTaxRegistration>()

  for (const component of components) {
    const registrationNumber = component.registration_identifier?.trim()
    if (!registrationNumber) continue

    const taxName = component.display_name?.trim() || 'Tax'
    const key = `${taxName}\u0000${registrationNumber}`
    if (!registrations.has(key)) registrations.set(key, { taxName, registrationNumber })
  }

  return [...registrations.values()]
}

/** Let long, unbroken registration tokens wrap in the narrow agency header. */
export function wrapLongPdfWord(word: string): string[] {
  const characters = Array.from(word)
  if (characters.length <= 24) return [word]

  const parts: string[] = []
  for (let index = 0; index < characters.length; index += 24) {
    parts.push(characters.slice(index, index + 24).join(''))
  }
  return parts
}
