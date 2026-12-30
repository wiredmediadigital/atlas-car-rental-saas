import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArchiveRestore, Pencil, Plus, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'

import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Dialog,
  DialogContent,
  Field,
  Input,
  Spinner,
  Textarea,
  useToast,
} from '@/components/ui'
import { useOrganization } from '@/features/workspace/workspace-context'
import { toErrorMessage } from '@/lib/supabase/errors'
import type { VehicleCategoryListRow } from '@/types/database'

import {
  SUGGESTED_VEHICLE_CATEGORIES,
  archiveVehicleCategory,
  createVehicleCategory,
  fetchVehicleCategories,
  restoreVehicleCategory,
  updateVehicleCategory,
} from '../categories'

/**
 * The agency's own commercial vehicle classes.
 *
 * WHAT THIS SCREEN IS CAREFUL ABOUT.
 *
 * It states, in the card's own description, that a category carries no
 * pricing. That is not decoration: an agency that believes assigning "Luxury"
 * raises a daily rate will assign it to a car and then wonder why the quote
 * did not move. Vehicle-level pricing is authoritative, and the screen says so
 * before anybody clicks anything.
 *
 * The suggested classes are OFFERED, not seeded. An agency that wants "City
 * car" and "Weekend toy" should not have to delete ten classes it never asked
 * for; and an agency that already has categories is never shown suggestions
 * that would duplicate them.
 *
 * Archiving is refused while vehicles still carry a class, and the refusal
 * from the database says how many — so the button is offered, the refusal is
 * shown as written, and nobody is left guessing at the size of the job.
 */
export interface VehicleCategoriesSectionProps {
  readonly canEdit: boolean
}

interface DraftState {
  readonly id: string | null
  readonly name: string
  readonly code: string
  readonly description: string
  readonly displayOrder: string
}

const EMPTY_DRAFT: DraftState = { id: null, name: '', code: '', description: '', displayOrder: '' }

export function VehicleCategoriesSection({ canEdit }: VehicleCategoriesSectionProps) {
  const organization = useOrganization()
  const client = useQueryClient()
  const toast = useToast()

  const [showArchived, setShowArchived] = useState(false)
  const [draft, setDraft] = useState<DraftState | null>(null)
  const [error, setError] = useState<string | null>(null)

  const categoriesQuery = useQuery({
    queryKey: ['vehicle-categories', organization.id, showArchived],
    queryFn: () => fetchVehicleCategories(organization.id, showArchived),
  })

  const invalidate = () =>
    client.invalidateQueries({ queryKey: ['vehicle-categories', organization.id] })

  const save = useMutation({
    mutationFn: async (state: DraftState) => {
      const order = state.displayOrder.trim() === '' ? null : Number(state.displayOrder)
      const common = {
        name: state.name.trim(),
        code: state.code.trim() === '' ? null : state.code.trim(),
        description: state.description.trim() === '' ? null : state.description.trim(),
        displayOrder: order === null || Number.isNaN(order) ? null : order,
      }
      return state.id === null
        ? createVehicleCategory({ organizationId: organization.id, ...common })
        : updateVehicleCategory({ categoryId: state.id, ...common })
    },
    onSuccess: async (_row, state) => {
      setDraft(null)
      setError(null)
      await invalidate()
      toast.success(state.id === null ? 'Category added.' : 'Category saved.')
    },
    onError: (cause) => setError(toErrorMessage(cause)),
  })

  const archive = useMutation({
    mutationFn: (categoryId: string) => archiveVehicleCategory(categoryId),
    onSuccess: async () => {
      setError(null)
      await invalidate()
      toast.success('Category archived.')
    },
    // The database's refusal names how many vehicles still carry it, so it is
    // shown as written rather than replaced with a shorter sentence.
    onError: (cause) => setError(toErrorMessage(cause)),
  })

  const restore = useMutation({
    mutationFn: (categoryId: string) => restoreVehicleCategory(categoryId),
    onSuccess: async () => {
      setError(null)
      await invalidate()
      toast.success('Category restored.')
    },
    onError: (cause) => setError(toErrorMessage(cause)),
  })

  const addSuggested = useMutation({
    mutationFn: async (names: readonly string[]) => {
      let order = (categoriesQuery.data ?? []).reduce((max, c) => Math.max(max, c.display_order), 0)
      for (const name of names) {
        const suggestion = SUGGESTED_VEHICLE_CATEGORIES.find((s) => s.name === name)
        if (suggestion === undefined) continue
        order += 10
        await createVehicleCategory({
          organizationId: organization.id,
          name: suggestion.name,
          code: suggestion.code,
          description: suggestion.description,
          displayOrder: order,
        })
      }
    },
    onSuccess: async () => {
      setError(null)
      await invalidate()
      toast.success('Suggested categories added.')
    },
    onError: (cause) => setError(toErrorMessage(cause)),
  })

  const categories = categoriesQuery.data ?? []

  /*
   * Only the suggestions this agency does not already have, matched the way
   * the database matches them — case-insensitively — so pressing the button
   * cannot produce a refusal about a duplicate.
   */
  const missingSuggestions = useMemo(() => {
    const have = new Set(categories.map((c) => c.name.trim().toLowerCase()))
    return SUGGESTED_VEHICLE_CATEGORIES.filter((s) => !have.has(s.name.toLowerCase()))
  }, [categories])

  const busy = save.isPending || archive.isPending || restore.isPending || addSuggested.isPending

  return (
    <Card>
      <CardHeader
        title="Vehicle categories"
        description="Your own commercial classes — Economy, SUV, Passenger Van. A category is what a vehicle is sold as; its body type, fuel, transmission and seats stay on the vehicle. Categories carry no pricing: a vehicle's own rates, allowances and deposit are what a hire is quoted from, and assigning a category never changes them."
        actions={
          canEdit ? (
            <Button
              size="sm"
              variant="secondary"
              leadingIcon={<Plus />}
              disabled={busy}
              onClick={() => {
                setError(null)
                setDraft(EMPTY_DRAFT)
              }}
            >
              Add a category
            </Button>
          ) : null
        }
      />
      <CardBody className="space-y-4">
        {error ? (
          <Alert tone="critical" title="That could not be done">
            {error}
          </Alert>
        ) : null}

        {categoriesQuery.isPending ? (
          <p className="text-ink-muted inline-flex items-center gap-2 text-[0.8125rem]">
            <Spinner />
            Reading your categories…
          </p>
        ) : null}

        {categoriesQuery.error ? (
          <Alert tone="critical" title="The categories could not be read">
            {toErrorMessage(categoriesQuery.error)}
          </Alert>
        ) : null}

        {!categoriesQuery.isPending && categories.length === 0 ? (
          <p className="text-ink-subtle text-[0.8125rem]">
            No categories yet. Every vehicle is Uncategorized, which is a perfectly good state —
            nothing is broken and no hire is affected. Add the classes you sell by, when you want
            them.
          </p>
        ) : null}

        {categories.length > 0 ? (
          <ul className="divide-line divide-y">
            {categories.map((category) => (
              <CategoryRow
                key={category.id}
                category={category}
                canEdit={canEdit}
                busy={busy}
                onEdit={() => {
                  setError(null)
                  setDraft({
                    id: category.id,
                    name: category.name,
                    code: category.code ?? '',
                    description: category.description ?? '',
                    displayOrder: String(category.display_order),
                  })
                }}
                onArchive={() => archive.mutate(category.id)}
                onRestore={() => restore.mutate(category.id)}
              />
            ))}
          </ul>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="ghost" onClick={() => setShowArchived((value) => !value)}>
            {showArchived ? 'Hide archived' : 'Show archived'}
          </Button>

          {canEdit && missingSuggestions.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => addSuggested.mutate(missingSuggestions.map((s) => s.name))}
            >
              Add the {missingSuggestions.length} suggested{' '}
              {missingSuggestions.length === 1 ? 'class' : 'classes'}
            </Button>
          ) : null}
        </div>

        {canEdit && missingSuggestions.length > 0 ? (
          <p className="text-ink-subtle text-[0.75rem]">
            Suggested: {missingSuggestions.map((s) => s.name).join(', ')}. These are a starting
            point and nothing is added until you ask for it — rename, reorder or remove any of them
            afterwards.
          </p>
        ) : null}
      </CardBody>

      {draft !== null ? (
        <Dialog open onOpenChange={(open) => (open ? undefined : setDraft(null))}>
          <DialogContent
            title={draft.id === null ? 'Add a category' : 'Edit category'}
            description="A commercial class. It carries no pricing: a vehicle's own rates, allowances and deposit are what a hire is quoted from."
          >
            <div className="space-y-4">
              <Field label="Name" required>
                <Input
                  value={draft.name}
                  autoFocus
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </Field>
              <Field label="Code" hint="Optional. A short code for your rate sheet, such as ECO.">
                <Input
                  value={draft.code}
                  onChange={(event) => setDraft({ ...draft, code: event.target.value })}
                />
              </Field>
              <Field label="Description" hint="Optional. What belongs in this class.">
                <Textarea
                  rows={3}
                  value={draft.description}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                />
              </Field>
              <Field label="Display order" hint="Lower numbers come first. Ties sort by name.">
                <Input
                  value={draft.displayOrder}
                  inputMode="numeric"
                  onChange={(event) => setDraft({ ...draft, displayOrder: event.target.value })}
                />
              </Field>

              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setDraft(null)} disabled={save.isPending}>
                  Cancel
                </Button>
                <Button
                  onClick={() => save.mutate(draft)}
                  disabled={save.isPending || draft.name.trim() === ''}
                >
                  {draft.id === null ? 'Add category' : 'Save'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </Card>
  )
}

/**
 * Why Archive is unavailable, or null when it is available.
 *
 * RC-UAT-005. Worded to match `public.vehicle_category_archive`, which is the
 * authority: the two must not disagree, or a reader is told to move five
 * vehicles by the screen and six by the refusal. Retired vehicles are counted
 * separately because a retired vehicle cannot usefully be reassigned.
 */
function occupiedReason(category: {
  vehicle_count: number
  active_vehicle_count: number
}): string | null {
  const active = category.active_vehicle_count
  const retired = category.vehicle_count - active
  if (active + retired === 0) return null

  if (active > 0) {
    const vehicles = active === 1 ? '1 vehicle' : `${active} vehicles`
    const tail =
      retired === 0
        ? ''
        : retired === 1
          ? ' One retired vehicle also carries it.'
          : ` ${retired} retired vehicles also carry it.`
    return `Reassign the ${vehicles} in this category before archiving it.${tail}`
  }

  return retired === 1
    ? 'A retired vehicle still carries this category, so it cannot be archived yet.'
    : `${retired} retired vehicles still carry this category, so it cannot be archived yet.`
}

function CategoryRow({
  category,
  canEdit,
  busy,
  onEdit,
  onArchive,
  onRestore,
}: {
  category: VehicleCategoryListRow
  canEdit: boolean
  busy: boolean
  onEdit: () => void
  onArchive: () => void
  onRestore: () => void
}) {
  const archived = category.archived_at !== null
  return (
    <li className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-ink text-[0.8125rem] font-medium">{category.name}</span>
          {category.code ? <Badge tone="neutral">{category.code}</Badge> : null}
          {archived ? <Badge tone="neutral">Archived</Badge> : null}
        </div>
        {category.description ? (
          <p className="text-ink-muted mt-0.5 text-[0.75rem]">{category.description}</p>
        ) : null}
        <p className="text-ink-subtle mt-0.5 text-[0.6875rem]">
          {category.active_vehicle_count === 0
            ? 'No vehicles'
            : `${category.active_vehicle_count} vehicle${category.active_vehicle_count === 1 ? '' : 's'}`}
          {category.vehicle_count !== category.active_vehicle_count
            ? ` · ${category.vehicle_count - category.active_vehicle_count} archived`
            : ''}
        </p>
      </div>

      {canEdit ? (
        <div className="flex items-center gap-1">
          {archived ? (
            <Button
              size="sm"
              variant="ghost"
              leadingIcon={<Undo2 />}
              disabled={busy}
              onClick={onRestore}
            >
              Restore
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="ghost"
                leadingIcon={<Pencil />}
                disabled={busy}
                onClick={onEdit}
              >
                Edit
              </Button>
              {/*
                RC-UAT-005. The action is disabled while the category is
                occupied, and SAYS WHY rather than only looking dead: a
                disabled control with no explanation is a dead end.

                This is a courtesy, not the boundary.
                `public.vehicle_category_archive` refuses an occupied
                category whatever the screen offers, and counts retired
                vehicles too -- which is why the count here is
                `vehicle_count` and not `active_vehicle_count`.
              */}
              <Button
                size="sm"
                variant="ghost"
                leadingIcon={<ArchiveRestore />}
                disabled={busy || category.vehicle_count > 0}
                title={occupiedReason(category) ?? undefined}
                aria-describedby={
                  occupiedReason(category) === null ? undefined : `category-occupied-${category.id}`
                }
                onClick={onArchive}
              >
                Archive
              </Button>
              {occupiedReason(category) === null ? null : (
                <span id={`category-occupied-${category.id}`} className="sr-only">
                  {occupiedReason(category)}
                </span>
              )}
            </>
          )}
        </div>
      ) : null}
    </li>
  )
}
