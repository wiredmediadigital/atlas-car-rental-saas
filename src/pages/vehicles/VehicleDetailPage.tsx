import {
  ArrowLeft,
  Archive as ArchiveIcon,
  Gauge,
  History,
  MoreHorizontal,
  Pencil,
  Trash2,
  Wrench,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import { ErrorState } from '@/components/feedback/ErrorState'
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Field,
  Input,
  PageHeader,
  Skeleton,
  useToast,
} from '@/components/ui'
import { VehicleCostPanel } from '@/features/expenses/components/VehicleCostPanel'
import { VehicleFinancingPanel } from '@/features/financing/components/VehicleFinancingPanel'
import { VehicleGpsPanel } from '@/features/gps/components/VehicleGpsPanel'
import { VehicleServicePanel } from '@/features/maintenance/components/VehicleServicePanel'
import { VehicleRentalHistoryPanel } from '@/features/rentals/components/VehicleRentalHistoryPanel'
import { VehicleCompliancePanel } from '@/features/vehicles/components/VehicleCompliancePanel'
import { VehicleDocuments } from '@/features/vehicles/components/VehicleDocuments'
import { VehicleForm, vehicleToFormInput } from '@/features/vehicles/components/VehicleForm'
import { VehicleIdentityCard } from '@/features/vehicles/components/VehicleIdentityCard'
import { VehicleMaintenanceContext } from '@/features/vehicles/components/VehicleMaintenanceContext'
import { VehiclePhotos } from '@/features/vehicles/components/VehiclePhotos'
import { VehicleRentalActivity } from '@/features/vehicles/components/VehicleRentalActivity'
import { VehicleEquipmentCard } from '@/features/vehicles/components/VehicleEquipmentCard'
import { VehicleSpecifications } from '@/features/vehicles/components/VehicleSpecifications'
import { VehicleSummaryMetrics } from '@/features/vehicles/components/VehicleSummaryMetrics'
import {
  VehicleTabPanel,
  VehicleTabs,
  isVehicleTab,
  type VehicleTab,
} from '@/features/vehicles/components/VehicleTabs'
import {
  useVehicleDisposals,
  useDeleteVehicle,
  useUpdateOdometer,
  useUpdateVehicle,
  useVehicle,
  useVehicleCategories,
  useVehicleImages,
  useVehiclePhotoUrls,
  useVehicleReadings,
  useVehicleUsage,
  useVehicleDepositPolicy,
} from '@/features/vehicles/queries'
import { type VehicleFormValues } from '@/features/vehicles/schemas'
import { useComplianceOptions, useDistanceUnit } from '@/features/workspace/useOrganizationSettings'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import { VehicleRetirement } from '@/features/vehicles/components/VehicleRetirement'
import { formatDateTime } from '@/lib/datetime/format'
import { toErrorMessage } from '@/lib/supabase/errors'

/**
 * Everything about one vehicle, in six sections rather than one column.
 *
 * What is always on screen is what a desk needs to decide anything: which car
 * this is, what state it is in, and the four operational numbers. Everything
 * else — contracts, maintenance, money, paperwork, references — is a tab, so
 * the page is the length of one task instead of the length of every task.
 *
 * The current tab lives in `?tab=`, so a section can be linked to. An unknown
 * or absent value falls back to Overview, which is what every existing deep
 * link to this page gets.
 *
 * Editing still happens in a dialog rather than on a separate page, so the
 * surrounding context does not disappear while a plate is corrected.
 */
export function VehicleDetailPage() {
  const { vehicleId } = useParams<{ vehicleId: string }>()
  const organization = useOrganization()
  /*
   * The agency's categories, for the vehicle form's Category field. The page
   * owns the fetch so the form can stay a pure component.
   */
  const categoriesQuery = useVehicleCategories()
  const compliance = useComplianceOptions()
  const distanceUnit = useDistanceUnit()
  const navigate = useNavigate()
  const toast = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const canEdit = usePermission('vehicles.update')
  /*
   * Retiring a vehicle is an administrator's decision and the database says so
   * -- `vehicle_dispose` requires `admin`. Taking a car off the road is
   * operational and reversible by the next person on shift; selling it is
   * neither, and the interface draws the line where the database does rather
   * than offering a button whose only outcome is a refusal.
   */
  const canRetire = usePermission('vehicles.retire')
  const canDelete = usePermission('vehicles.delete')
  const canViewExpenses = usePermission('expenses.view')
  /*
   * Reading contracts is its own permission, even though it is `staff` like
   * `vehicles.view`. The panel reads the rental board; asking the question the
   * database asks keeps the two in step if either ever moves.
   */
  const canViewRentals = usePermission('rentals.view')
  const canViewMaintenance = usePermission('maintenance.view')
  const canCreateMaintenance = usePermission('maintenance.create')
  const canRecordExpense = usePermission('expenses.create')
  const canViewFinancing = usePermission('financing.view')
  const canCreateFinancing = usePermission('financing.create')

  const [isEditing, setIsEditing] = useState(false)
  const [isArchiving, setIsArchiving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isOdometerOpen, setIsOdometerOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /*
   * The refusal from an edit, kept apart from `error` and unconverted.
   *
   * UAT-002: `error` is the page's banner, which is right for retiring,
   * restoring and deleting — actions with no form behind them. A refused EDIT
   * is about a box, and only the form knows which, so it gets the error
   * itself. See `VehicleForm`'s `submitError`.
   */
  const [saveError, setSaveError] = useState<unknown>(null)

  const vehicleQuery = useVehicle(vehicleId)
  /*
   * RD-2, corrected by RD-UAT-005-01. What this vehicle requires today AND
   * what it would require with no override of its own, resolved by the
   * database so the form can name the figure it would fall back to.
   *
   * It used to ask `useResolvedDeposit`, which answers only the first, and
   * the form labelled that answer "inherited" -- so a vehicle carrying a $750
   * override was told it would inherit $750.00 from itself.
   *
   * Beside the other queries, ABOVE every early return: hooks must run in
   * the same order on every render, and this one sat after a guard clause.
   */
  const depositPolicy = useVehicleDepositPolicy(vehicleId)
  const usageQuery = useVehicleUsage(vehicleId)
  const imagesQuery = useVehicleImages(vehicleId)
  /*
   * The authoritative last-recorded readings. The odometer comes from the
   * vehicle's own record; the percentage from the last recorded RETURN, never a
   * pickup, because a swap moves the rental's vehicle pointer and would
   * otherwise show one car's tank on another car's screen.
   */
  const readingsQuery = useVehicleReadings(vehicleId)
  const photoUrls = useVehiclePhotoUrls(imagesQuery.data ?? [])

  const update = useUpdateVehicle(vehicleId ?? '')
  const setOdometer = useUpdateOdometer(vehicleId ?? '')
  const disposals = useVehicleDisposals(vehicleId)
  const remove = useDeleteVehicle(vehicleId ?? '')

  const tabParam = searchParams.get('tab')
  const tab: VehicleTab = isVehicleTab(tabParam) ? tabParam : 'overview'
  const changeTab = (next: VehicleTab) => {
    setSearchParams(
      (params) => {
        const copy = new URLSearchParams(params)
        if (next === 'overview') copy.delete('tab')
        else copy.set('tab', next)
        return copy
      },
      { replace: true },
    )
  }

  if (vehicleQuery.isPending) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-20 w-full" />
          ))}
        </div>
      </div>
    )
  }

  if (vehicleQuery.isError || !vehicleQuery.data) {
    // An id from another agency and an id that never existed land here
    // identically — the interface must not confirm that a record exists
    // somewhere it cannot be seen.
    return (
      <div className="space-y-6">
        <BackLink />
        <Card className="mx-auto max-w-lg">
          <ErrorState
            title="This vehicle could not be found"
            error={vehicleQuery.error ?? new Error('Not found')}
          />
          <div className="flex justify-center pb-6">
            <Button variant="secondary" onClick={() => void navigate(paths.vehicles)}>
              Back to the fleet
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  const vehicle = vehicleQuery.data
  const usage = usageQuery.data
  const isArchived = vehicle.archived_at !== null
  const primaryPhoto = (imagesQuery.data ?? []).find((image) => image.is_primary)
  const primaryUrl = primaryPhoto ? photoUrls.get(primaryPhoto.id) : undefined
  const readings = readingsQuery.data ?? null

  const handleUpdate = (values: VehicleFormValues) => {
    setError(null)
    setSaveError(null)
    update.mutate(values, {
      onSuccess: () => {
        setIsEditing(false)
        setSaveError(null)
        toast.success('Vehicle updated')
      },
      onError: (cause) => setSaveError(cause),
    })
  }

  return (
    <div className="space-y-5">
      <BackLink />

      {error ? <Alert tone="critical">{error}</Alert> : null}

      <VehicleRetirement
        vehicleId={vehicle.vehicle_id}
        isArchived={isArchived}
        archivedAt={vehicle.archived_at}
        currency={vehicle.currency}
        locale={organization.locale}
        timeZone={compliance.timeZone}
        canRetire={canRetire}
        disposals={disposals.data ?? []}
        disposalsLoading={disposals.isPending}
        isRetiring={isArchiving}
        onRetiringChange={setIsArchiving}
      />

      <PageHeader
        eyebrow="Fleet"
        title={`${vehicle.make} ${vehicle.model}`}
        actions={
          canEdit || canViewMaintenance ? (
            <div className="flex items-center gap-2">
              {canViewMaintenance ? (
                <Button
                  variant="secondary"
                  leadingIcon={<Wrench />}
                  onClick={() => navigate(`${paths.maintenance}?vehicle=${vehicle.vehicle_id}`)}
                >
                  Maintenance
                </Button>
              ) : null}
              <Button
                className={canEdit ? undefined : 'hidden'}
                variant="secondary"
                leadingIcon={<Pencil />}
                onClick={() => setIsEditing(true)}
              >
                Edit
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger
                  className="border-line-strong bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink flex size-9 items-center justify-center rounded-md border shadow-raised transition-colors"
                  aria-label="More actions"
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </DropdownMenuTrigger>

                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setIsOdometerOpen(true)}>
                    <Gauge aria-hidden="true" />
                    Record odometer
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {!isArchived && canRetire ? (
                    <DropdownMenuItem onSelect={() => setIsArchiving(true)}>
                      <ArchiveIcon aria-hidden="true" />
                      Retire from fleet
                    </DropdownMenuItem>
                  ) : null}
                  {canDelete && usage?.can_delete ? (
                    <DropdownMenuItem tone="critical" onSelect={() => setIsDeleting(true)}>
                      <Trash2 aria-hidden="true" />
                      Delete permanently
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : null
        }
      />

      <VehicleIdentityCard
        vehicle={vehicle}
        imageUrl={primaryUrl}
        isArchived={isArchived}
        canManageRestrictions={canEdit}
        locale={organization.locale}
        timeZone={compliance.timeZone}
      />

      <VehicleSummaryMetrics
        readings={readings}
        fuelType={vehicle.fuel_type}
        distanceUnit={distanceUnit}
        dailyRateMinor={vehicle.daily_rate_minor}
        currency={vehicle.currency}
        rental={vehicle}
        locale={organization.locale}
        timeZone={compliance.timeZone}
      />

      <VehicleTabs
        tab={tab}
        onChange={changeTab}
        counts={{ rentals: usage?.rentals_count, documents: usage?.documents_count }}
      />

      <VehicleTabPanel tab="overview" current={tab}>
        {/* min-w-0 on both columns: a grid item defaults to min-width:auto, so a
            single wide descendant stretches the track past the viewport. */}
        <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-5">
            <VehicleSpecifications
              vehicle={vehicle}
              distanceUnit={distanceUnit}
              locale={organization.locale}
              timeZone={compliance.timeZone}
            />

            {/* What is fitted to the car, directly under what the car is:
                the same question asked twice, once about the chassis and once
                about the dashboard. No seventh tab was added for it — a strip
                of six already costs six arrow presses to walk. */}
            <VehicleEquipmentCard equipment={vehicle.vehicle_equipment} />

            {/* Where it is now, if a tracker is fitted. Directly beneath the
                recorded facts because the two odometers sit next to each other
                on purpose: one is what the device reports, the other is what a
                person wrote down, and tracking never overwrites the second. */}
            <VehicleGpsPanel
              vehicleId={vehicle.vehicle_id}
              locale={organization.locale}
              timeZone={compliance.timeZone}
            />
          </div>

          <div className="min-w-0 space-y-5">
            <Card>
              <VehicleCompliancePanel
                vehicle={vehicle}
                compliance={compliance}
                locale={organization.locale}
              />
            </Card>

            {canViewMaintenance ? (
              <VehicleServicePanel
                vehicleId={vehicle.vehicle_id}
                odometer={vehicle.odometer ?? null}
                legacyNextServiceOn={vehicle.next_service_on ?? null}
                distanceUnit={distanceUnit}
                locale={organization.locale}
                canSchedule={canCreateMaintenance && !isArchived}
                serviceOptions={compliance}
              />
            ) : null}
          </div>
        </div>
      </VehicleTabPanel>

      <VehicleTabPanel tab="rentals" current={tab}>
        {/* Two sections, in the order a desk asks about them: what the car is
            committed to, then everything it has ever been on. The second used
            to be a sentence saying how many contracts existed and where to go
            and look for them. */}
        <div className="space-y-5">
          <VehicleRentalActivity
            vehicle={vehicle}
            locale={organization.locale}
            timeZone={compliance.timeZone}
          />

          {canViewRentals ? (
            <VehicleRentalHistoryPanel
              vehicleId={vehicle.vehicle_id}
              locale={organization.locale}
              timeZone={compliance.timeZone}
              /* The tab's own count, so the two cannot disagree. Both are
                 `rentals.vehicle_id` under the same policies. */
              totalAccessible={usage?.rentals_count ?? null}
              currentRentalId={vehicle.current_rental_id}
              nextRentalId={vehicle.next_rental_id}
            />
          ) : (
            <Card>
              <CardBody>
                <p className="text-ink-muted text-[0.8125rem]">
                  You do not have permission to see this vehicle&rsquo;s contracts.
                </p>
              </CardBody>
            </Card>
          )}
        </div>
      </VehicleTabPanel>

      <VehicleTabPanel tab="maintenance" current={tab}>
        {canViewMaintenance ? (
          <VehicleMaintenanceContext
            vehicleId={vehicle.vehicle_id}
            maintenanceId={vehicle.maintenance_id ?? null}
            maintenanceReference={vehicle.maintenance_reference ?? null}
            maintenanceTitle={vehicle.maintenance_title ?? null}
            maintenanceOverdue={vehicle.maintenance_overdue ?? false}
            upcomingMaintenanceId={vehicle.upcoming_maintenance_id ?? null}
            upcomingMaintenanceReference={vehicle.upcoming_maintenance_reference ?? null}
            upcomingMaintenanceStart={vehicle.upcoming_maintenance_start ?? null}
            canSchedule={canCreateMaintenance && !isArchived}
            locale={organization.locale}
            timeZone={compliance.timeZone}
          />
        ) : (
          <Card>
            <CardBody>
              <p className="text-ink-muted text-[0.8125rem]">
                You do not have permission to see this vehicle&rsquo;s maintenance.
              </p>
            </CardBody>
          </Card>
        )}
      </VehicleTabPanel>

      <VehicleTabPanel tab="financials" current={tab}>
        <div className="space-y-5">
          {/* Economics first: what the car earns and costs to run is the
              operating question, and what is owed on it is a separate one.
              Merging them would produce a number that is neither. */}
          {canViewExpenses ? (
            <VehicleCostPanel
              vehicleId={vehicle.vehicle_id}
              locale={organization.locale}
              timeZone={compliance.timeZone}
              canRecord={canRecordExpense && !isArchived}
            />
          ) : null}

          {canViewFinancing ? (
            <VehicleFinancingPanel
              vehicleId={vehicle.vehicle_id}
              defaultCurrency={vehicle.currency}
              acquisitionMethod={vehicle.acquisition_method}
              acquiredOn={vehicle.acquired_on}
              acquisitionPriceMinor={vehicle.acquisition_price_minor}
              acquisitionCurrency={vehicle.acquisition_currency}
              acquisitionSupplier={vehicle.acquisition_supplier}
              acquisitionNotes={vehicle.acquisition_notes}
              locale={organization.locale}
              timeZone={compliance.timeZone}
              canCreate={canCreateFinancing && !isArchived}
              canEditAcquisition={canEdit}
              canViewOperating={canViewExpenses}
            />
          ) : null}

          {!canViewExpenses && !canViewFinancing ? (
            <Card>
              <CardBody>
                <p className="text-ink-muted text-[0.8125rem]">
                  You do not have permission to see this vehicle&rsquo;s financial records.
                </p>
              </CardBody>
            </Card>
          ) : null}
        </div>
      </VehicleTabPanel>

      <VehicleTabPanel tab="documents" current={tab}>
        <div className="space-y-5">
          <Card>
            <VehicleDocuments
              organizationId={organization.id}
              vehicleId={vehicle.vehicle_id}
              canEdit={canEdit && !isArchived}
              compliance={compliance}
              locale={organization.locale}
            />
          </Card>

          <Card>
            <VehiclePhotos vehicleId={vehicle.vehicle_id} canEdit={canEdit && !isArchived} />
          </Card>
        </div>
      </VehicleTabPanel>

      <VehicleTabPanel tab="history" current={tab}>
        <Card>
          {/* Titled for what it holds. See VEHICLE_TABS for why this stopped
              being called History while the `?tab=history` link kept working. */}
          <CardHeader
            title="Record summary"
            description="What this vehicle is referenced by, and when its record changed."
          />
          <CardBody className="space-y-4">
            {usage ? (
              <dl className="divide-line divide-y">
                <UsageRow label="Contracts" value={usage.rentals_count} />
                <UsageRow label="Expenses" value={usage.expenses_count} />
                <UsageRow label="Financing plans" value={usage.financing_count} />
                <UsageRow label="Documents" value={usage.documents_count} />
                <UsageRow label="Photos" value={usage.images_count} />
              </dl>
            ) : (
              <p className="text-ink-subtle text-[0.8125rem]">
                Reference counts are still loading.
              </p>
            )}

            <dl className="border-line grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-2">
              <div>
                <dt className="text-ink-subtle text-[0.6875rem] leading-4">Added</dt>
                <dd data-numeric="" className="text-ink text-[0.8125rem]">
                  {formatDateTime(new Date(vehicle.created_at), {
                    locale: organization.locale,
                    timeZone: compliance.timeZone,
                  })}
                </dd>
              </div>
              <div>
                <dt className="text-ink-subtle text-[0.6875rem] leading-4">Last changed</dt>
                <dd data-numeric="" className="text-ink text-[0.8125rem]">
                  {formatDateTime(new Date(vehicle.updated_at), {
                    locale: organization.locale,
                    timeZone: compliance.timeZone,
                  })}
                </dd>
              </div>
            </dl>

            {/* Said out loud rather than filled with a plausible-looking list.
                There is no per-vehicle audit trail behind this page: the fleet
                view carries two timestamps and a set of counts, and a timeline
                assembled from those would be fiction. */}
            <p className="border-line text-ink-subtle flex items-start gap-2 border-t pt-3 text-[0.75rem] leading-5">
              <History className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                There is no change-by-change audit trail for a vehicle. These are the records that
                reference it and the two timestamps its own row carries.
              </span>
            </p>
          </CardBody>
        </Card>
      </VehicleTabPanel>

      {/* Edit */}
      <Dialog open={isEditing} onOpenChange={setIsEditing}>
        <DialogContent
          title="Edit vehicle"
          description="Changes apply to the fleet immediately. Past contracts keep the figures they were signed with."
          size="xl"
        >
          <VehicleForm
            currency={vehicle.currency}
            defaultValues={vehicleToFormInput(vehicle)}
            categories={categoriesQuery.data ?? []}
            // Labels an archived category this vehicle still carries. Read
            // only: the save states the identifier, never the name.
            currentCategoryName={vehicle.category}
            /*
             * RD-2, section 6.4. What this vehicle would require if it set no
             * override of its own, so the field can name the figure it would
             * fall back to instead of describing inheritance in the abstract
             * -- or, worse, naming the override itself. Resolved by the
             * database, by the same function the confirmation trigger reads.
             */
            depositFallback={
              depositPolicy.data
                ? {
                    amountMinor: depositPolicy.data.fallbackMinor,
                    source: depositPolicy.data.fallbackSource,
                  }
                : null
            }
            submitLabel="Save changes"
            isSubmitting={update.isPending}
            submitError={saveError}
            onSubmit={handleUpdate}
            onCancel={() => setIsEditing(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Odometer */}
      <OdometerDialog
        open={isOdometerOpen}
        onOpenChange={setIsOdometerOpen}
        current={vehicle.odometer}
        unit={distanceUnit}
        isPending={setOdometer.isPending}
        onSubmit={(value) =>
          setOdometer.mutate(value, {
            onSuccess: () => {
              setIsOdometerOpen(false)
              toast.success('Odometer updated')
            },
            onError: (cause) => setError(toErrorMessage(cause)),
          })
        }
      />

      {/* Permanent delete — only offered when nothing financial refers to it */}
      <ConfirmDialog
        open={isDeleting}
        onOpenChange={setIsDeleting}
        title="Delete this vehicle permanently?"
        confirmLabel="Delete permanently"
        isPending={remove.isPending}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              toast.success('Vehicle deleted')
              void navigate(paths.vehicles, { replace: true })
            },
            onError: (cause) => {
              setIsDeleting(false)
              setError(toErrorMessage(cause))
            },
          })
        }
      >
        <p className="text-ink-muted text-[0.8125rem] leading-6">
          This vehicle has no contracts, expenses or financing against it, so nothing financial is
          lost. Its photos and documents are deleted with it. This cannot be undone — retire it
          instead if you might want the record later.
        </p>
      </ConfirmDialog>
    </div>
  )
}

function BackLink() {
  return (
    <Link
      to={paths.vehicles}
      className="text-ink-muted hover:text-ink inline-flex items-center gap-1.5 text-[0.8125rem]"
    >
      <ArrowLeft className="size-3.5" aria-hidden="true" />
      Fleet
    </Link>
  )
}

function UsageRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between py-2">
      <dt className="text-ink-muted text-[0.8125rem]">{label}</dt>
      <dd data-numeric="" className="text-ink text-[0.8125rem] font-medium">
        {value}
      </dd>
    </div>
  )
}

interface OdometerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  current: number
  unit: 'km' | 'mi'
  isPending: boolean
  onSubmit: (value: number) => void
}

function OdometerDialog({
  open,
  onOpenChange,
  current,
  unit,
  isPending,
  onSubmit,
}: OdometerDialogProps) {
  const [value, setValue] = useState(String(current))
  const [error, setError] = useState<string | undefined>(undefined)

  const submit = () => {
    if (!/^\d+$/.test(value.trim())) {
      setError('Enter the reading as a whole number.')
      return
    }
    const next = Number(value)
    if (next < current) {
      setError(`An odometer does not go backwards. The last reading was ${current} ${unit}.`)
      return
    }
    setError(undefined)
    onSubmit(next)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Record odometer reading"
        description="Taken at handover or return, whichever is most recent."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={isPending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit} isLoading={isPending}>
              Save reading
            </Button>
          </>
        }
      >
        <Field label="Odometer" error={error} required>
          <Input
            inputMode="numeric"
            numeric
            suffix={unit}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </Field>
      </DialogContent>
    </Dialog>
  )
}
