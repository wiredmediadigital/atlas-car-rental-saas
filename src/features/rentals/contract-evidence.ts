import type { RentalContract } from '@/types/database'
import { renderContractPdf, type RecordedSignature } from './contract-pdf'
import { downloadDocument, sha256Hex } from './storage'

function unavailable(): never {
  throw new Error(
    'Agreement evidence is incomplete or does not match this version. Check the original record before proceeding.',
  )
}

function verifyVersion(c: RentalContract) {
  if (c.version !== c.snapshot.version || c.contract_number !== c.snapshot.contract_number)
    unavailable()
}

export async function issuedFile(c: RentalContract): Promise<Blob> {
  verifyVersion(c)
  const prefix = `${c.organization_id}/${c.rental_id}/contract-v${c.version}-`
  if (
    !c.pdf_path?.startsWith(prefix) ||
    !/^[a-f0-9]{12}\.pdf$/.test(c.pdf_path.slice(prefix.length))
  )
    unavailable()
  const file = await downloadDocument(c.pdf_path)
  if (file.size !== c.pdf_byte_size || (await sha256Hex(await file.arrayBuffer())) !== c.pdf_sha256)
    unavailable()
  return file
}

export async function recordedSignature(c: RentalContract): Promise<RecordedSignature> {
  verifyVersion(c)
  if (
    !c.signed_at ||
    !Number.isFinite(Date.parse(c.signed_at)) ||
    !c.renter_signature_name?.trim() ||
    c.agency_signature_path ||
    c.status === 'issued'
  )
    unavailable()
  let image: string | null = null
  if (c.renter_signature_path) {
    const path = c.renter_signature_path
    const prefix = `${c.organization_id}/${c.rental_id}/signature-`
    if (!path.startsWith(prefix)) unavailable()
    const key = path.slice(prefix.length)
    const parts = key.match(/^([a-f0-9-]{36})-([a-f0-9]{64})-[a-f0-9]{12}\.png$/)
    if (parts ? parts[1] !== c.id : !/^[a-f0-9]{12}\.png$/.test(key)) unavailable()
    const blob = await downloadDocument(path)
    const bytes = await blob.arrayBuffer()
    if (parts && (await sha256Hex(bytes)) !== parts[2]) unavailable()
    // React-PDF can drop an unreadable image silently. Decode before rendering.
    const bitmap = await createImageBitmap(blob)
    bitmap.close()
    if (blob.type !== 'image/png') unavailable()
    image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        // readAsDataURL yields a string. Anything else means the read did not
        // produce a data URL, and String()-ing it would hand react-pdf
        // "[object ArrayBuffer]" as an image source -- a silent blank where the
        // signature should be, which is the failure this whole file exists to
        // prevent.
        const result = reader.result
        if (typeof result === 'string') resolve(result)
        else reject(new Error('The signature image could not be read as a data URL.'))
      }
      reader.onerror = () =>
        reject(reader.error ?? new Error('The signature image could not be read.'))
      reader.readAsDataURL(blob)
    })
  }
  return {
    name: c.renter_signature_name,
    timestamp: new Date(c.signed_at).toISOString(),
    counterparty: c.agency_signature_name,
    image,
  }
}

export function hasSignature(c: RentalContract) {
  return Boolean(
    c.signed_at ||
    c.status === 'signed' ||
    c.renter_signature_name ||
    c.renter_signature_path ||
    c.agency_signature_name ||
    c.agency_signature_path,
  )
}

export async function signedCopy(c: RentalContract) {
  if (c.pdf_path) await issuedFile(c)
  return renderContractPdf(c.snapshot, await recordedSignature(c))
}
