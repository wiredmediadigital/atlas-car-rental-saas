import { CarFront, Download, Plus, SearchX, Upload } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { paths } from '@/app/routes/paths'
import { ErrorState } from '@/components/feedback/ErrorState'
import { Button, ButtonLink, Card, EmptyState, ListPagination, PageHeader } from '@/components/ui'
import { useCsvExport } from '@/features/exports/useCsvExport'
import {
  VEHICLE_SORTS,
  fetchVehiclesForExport,
  type ComplianceFilter,
  type VehicleSort,
} from '@/features/vehicles/api'
import { fetchServicePlans } from '@/features/maintenance/api'
import { exportVehicles, resolveExportServiceDates } from '@/features/vehicles/export'
import { FleetSummary } from '@/features/vehicles/components/FleetSummary'
import { FleetToolbar, type FleetFilters } from '@/features/vehicles/components/FleetToolbar'
import { equipmentLabel, isVehicleEquipment } from '@/features/vehicles/equipment'
import {
  bodyTypeLabel,
  drivetrainLabel,
  isBodyType,
  isDrivetrain,
} from '@/features/vehicles/specifications'
import { VehicleCardList } from '@/features/vehicles/components/VehicleCardList'
import {
  VehicleLimitCounter,
  VehicleLimitNotice,
} from '@/features/vehicles/components/VehicleLimit'
import { VehicleImportDialog } from '@/features/vehicles/components/VehicleImportDialog'
import { VehicleTable } from '@/features/vehicles/components/VehicleTable'
import {
  useFleetCounts,
  useVehicleLimit,
  useVehicleList,
  useVehicleCategories,
  useVehicleMakes,
  useVehicleThumbnails,
} from '@/features/vehicles/queries'
import { useComplianceOptions, useDistanceUnit } from '@/features/workspace/useOrganizationSettings'
import { useOrganization, usePermission } from '@/features/workspace/workspace-context'
import type { VehicleStatus } from '@/types/database'

const STATUS_VALUES: readonly VehicleStatus[] = [
  'available',
  'rented',
  'reserved',
  'maintenance',
  'unavailable',
]

function isVehicleStatus(value: string): value is VehicleStatus {
  return (STATUS_VALUES as readonly string[]).includes(value)
}

function isVehicleSort(value: string): value is VehicleSort {
  return value in VEHICLE_SORTS
}

/**
 * Fleet list.
 *
 * Filters live in the URL rather than in component state, so a filtered view can
 * be bookmarked, reloaded and sent to a colleague — which is what people do with
 * "every car whose insurance has expired".
 */
export function VehiclesPage() {
  const organization = useOrganization()
  const canCreate = usePermission('vehicles.create')
  const compliance = useComplianceOptions()
  const distanceUnit = useDistanceUnit()
  const [searchParams, setSearchParams] = useSearchParams()
  const [isImportOpen, setIsImportOpen] = useState(false)

  const filters: FleetFilters = useMemo(() => {
    const sort = searchParams.get('sort') ?? 'newest'
    const compliance = searchParams.get('compliance') ?? 'any'

    /*
     * The specification filters come out of the URL the way everything else
     * here does, and each one is VALIDATED on the way out rather than cast. A
     * hand-edited `?body=spaceship` must leave the page filtering on nothing,
     * not send a value the enum column will refuse and turn a bookmark into an
     * error screen.
     */
    const body = searchParams.get('body')
    const drive = searchParams.get('drive')
    const seats = Number(searchParams.get('seats'))
    const doors = Number(searchParams.get('doors'))

    return {
      search: searchParams.get('q') ?? '',
      sort: isVehicleSort(sort) ? sort : 'newest',
      makes: searchParams.getAll('make'),
      modelYear: searchParams.get('year') ? Number(searchParams.get('year')) : null,
      compliance: ['any', 'expired', 'unrecorded'].includes(compliance)
        ? (compliance as ComplianceFilter)
        : 'any',
      // Not validated against a list: an agency renames its own categories,
      // and a stale bookmark filtering on a name nobody uses any more shows
      // an empty list, which is the truthful answer rather than an error.
      category: searchParams.get('category'),
      bodyType: isBodyType(body) ? body : null,
      drivetrain: isDrivetrain(drive) ? drive : null,
      minSeats: Number.isInteger(seats) && seats > 0 ? seats : null,
      minDoors: Number.isInteger(doors) && doors > 0 ? doors : null,
      equipment: searchParams.getAll('equip').filter(isVehicleEquipment),
      includeArchived: searchParams.get('archived') === '1',
    }
  }, [searchParams])

  const statuses = useMemo(
    () => searchParams.getAll('status').filter(isVehicleStatus),
    [searchParams],
  )

  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1)

  const updateParams = useCallback(
    (mutate: (params: URLSearchParams) => void, { resetPage = true } = {}) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          mutate(next)
          if (resetPage) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const handleFilterChange = useCallback(
    (patch: Partial<FleetFilters>) => {
      updateParams((params) => {
        if (patch.search !== undefined) {
          if (patch.search === '') params.delete('q')
          else params.set('q', patch.search)
        }
        if (patch.sort !== undefined) {
          if (patch.sort === 'newest') params.delete('sort')
          else params.set('sort', patch.sort)
        }
        if (patch.makes !== undefined) {
          params.delete('make')
          for (const make of patch.makes) params.append('make', make)
        }
        if (patch.modelYear !== undefined) {
          if (patch.modelYear === null) params.delete('year')
          else params.set('year', String(patch.modelYear))
        }
        if (patch.compliance !== undefined) {
          if (patch.compliance === 'any') params.delete('compliance')
          else params.set('compliance', patch.compliance)
        }
        if (patch.category !== undefined) {
          if (patch.category === null) params.delete('category')
          else params.set('category', patch.category)
        }
        if (patch.bodyType !== undefined) {
          if (patch.bodyType === null) params.delete('body')
          else params.set('body', patch.bodyType)
        }
        if (patch.drivetrain !== undefined) {
          if (patch.drivetrain === null) params.delete('drive')
          else params.set('drive', patch.drivetrain)
        }
        if (patch.minSeats !== undefined) {
          if (patch.minSeats === null) params.delete('seats')
          else params.set('seats', String(patch.minSeats))
        }
        if (patch.minDoors !== undefined) {
          if (patch.minDoors === null) params.delete('doors')
          else params.set('doors', String(patch.minDoors))
        }
        if (patch.equipment !== undefined) {
          params.delete('equip')
          for (const feature of patch.equipment) params.append('equip', feature)
        }
        if (patch.includeArchived !== undefined) {
          if (patch.includeArchived) params.set('archived', '1')
          else params.delete('archived')
        }
      })
    },
    [updateParams],
  )

  const toggleStatus = useCallback(
    (status: VehicleStatus) => {
      updateParams((params) => {
        params.delete('status')
        params.append('status', status)
      })
    },
    [updateParams],
  )

  const clearStatuses = useCallback(() => {
    updateParams((params) => params.delete('status'))
  }, [updateParams])

  const clearAll = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true })
  }, [setSearchParams])

  const countsQuery = useFleetCounts()
  const limitQuery = useVehicleLimit()
  const makesQuery = useVehicleMakes()
  /*
   * The agency's active categories, for the filter. Archived ones are left
   * out: filtering by a class nobody can assign any more belongs in a report,
   * not on the counter screen.
   */
  const categoriesQuery = useVehicleCategories()

  /*
   * One definition of "which vehicles", shared by the list on screen and the
   * export, so a file cannot disagree with the page it came from.
   */
  const currentFilter = useMemo(
    () => ({
      search: filters.search,
      statuses,
      makes: filters.makes,
      modelYear: filters.modelYear,
      compliance: filters.compliance,
      category: filters.category,
      bodyType: filters.bodyType,
      drivetrain: filters.drivetrain,
      minSeats: filters.minSeats,
      minDoors: filters.minDoors,
      equipment: filters.equipment,
      includeArchived: filters.includeArchived,
      sort: filters.sort,
    }),
    [filters, statuses],
  )

  const listQuery = useVehicleList({ ...currentFilter, page })

  const filterLabel = useMemo(() => {
    const parts: string[] = []
    if (filters.search) parts.push(`matching "${filters.search}"`)
    if (statuses.length > 0) parts.push(statuses.join(', '))
    if (filters.makes.length > 0) parts.push(filters.makes.join(', '))
    if (filters.modelYear !== null) parts.push(String(filters.modelYear))
    if (filters.compliance !== 'any') parts.push(`compliance ${filters.compliance}`)
    if (filters.bodyType !== null) parts.push(bodyTypeLabel(filters.bodyType) ?? filters.bodyType)
    if (filters.drivetrain !== null) {
      parts.push(drivetrainLabel(filters.drivetrain) ?? filters.drivetrain)
    }
    if (filters.minSeats !== null) parts.push(`${filters.minSeats}+ seats`)
    if (filters.minDoors !== null) parts.push(`${filters.minDoors}+ doors`)
    if (filters.equipment.length > 0) {
      parts.push(filters.equipment.map((feature) => equipmentLabel(feature) ?? feature).join(' + '))
    }
    parts.push(filters.includeArchived ? 'including archived' : 'excluding archived')
    return `Fleet ${parts.join(', ')}`
  }, [filters, statuses])

  const { exportNow, isExporting } = useCsvExport({
    /*
     * The fleet AND its service plans, because the `Next service` column is
     * read from Maintenance now rather than from the frozen legacy column.
     *
     * Fetched together and in parallel: the plans are a second round trip, and
     * sequencing them behind the fleet would add their latency to an export the
     * person is already waiting on. `fetchServicePlans` pages past PostgREST's
     * 1,000-row ceiling, so a large fleet does not quietly lose the plans of
     * everything after the first page and report those vehicles as unplanned.
     */
    fetchRows: useCallback(async () => {
      const [collected, plans] = await Promise.all([
        fetchVehiclesForExport({ ...currentFilter, organizationId: organization.id }),
        fetchServicePlans(organization.id),
      ])
      return { ...collected, rows: resolveExportServiceDates(collected.rows, plans, compliance) }
    }, [currentFilter, organization.id, compliance]),
    build: exportVehicles,
    filterLabel,
    noun: 'vehicles',
  })

  const vehicles = useMemo(() => listQuery.data?.rows ?? [], [listQuery.data])
  const thumbnails = useVehicleThumbnails(
    useMemo(() => vehicles.map((vehicle) => vehicle.vehicle_id), [vehicles]),
  )

  const availableYears = useMemo(() => {
    const current = new Date().getUTCFullYear()
    return Array.from({ length: 30 }, (_, index) => current + 1 - index)
  }, [])

  const activeFilterCount =
    (filters.makes.length > 0 ? 1 : 0) +
    (filters.modelYear !== null ? 1 : 0) +
    (filters.compliance !== 'any' ? 1 : 0) +
    (filters.category !== null ? 1 : 0) +
    (filters.bodyType !== null ? 1 : 0) +
    (filters.drivetrain !== null ? 1 : 0) +
    (filters.minSeats !== null ? 1 : 0) +
    (filters.minDoors !== null ? 1 : 0) +
    /*
     * Every ticked feature counts for one. Lumping them into a single "1" for
     * "equipment" would show a badge reading 1 over a filter that is excluding
     * most of the fleet on five separate grounds.
     */
    filters.equipment.length +
    (filters.includeArchived ? 1 : 0) +
    (statuses.length > 0 ? 1 : 0)

  const hasAnyVehicles = (countsQuery.data?.total ?? 0) > 0 || (countsQuery.data?.archived ?? 0) > 0
  const isFiltered = activeFilterCount > 0 || filters.search.length > 0
  const total = listQuery.data?.total ?? 0
  const pageCount = listQuery.data?.pageCount ?? 1

  /*
   * Export is outside the `canCreate` branch on purpose. A restricted agency
   * has vehicles.create withdrawn, and nesting the export inside that check
   * would withdraw it on precisely the day the wind-down promises it.
   */
  /*
   * At the ceiling the database refuses every new vehicle, so neither adding nor
   * importing is offered; the notice below the header says why. Export stays.
   */
  const limit = limitQuery.data
  const isAtLimit = limit !== undefined && limit.limit !== null && limit.count >= limit.limit

  const addAction = (
    <div className="flex items-center gap-2">
      <Button
        variant="secondary"
        leadingIcon={<Download />}
        onClick={() => void exportNow()}
        isLoading={isExporting}
        disabled={isExporting || !(hasAnyVehicles || isFiltered)}
      >
        Export
      </Button>
      {canCreate && !isAtLimit ? (
        <>
          <Button
            variant="secondary"
            leadingIcon={<Upload />}
            onClick={() => setIsImportOpen(true)}
          >
            Import
          </Button>
          <ButtonLink variant="primary" leadingIcon={<Plus />} to={paths.vehicleNew}>
            Add vehicle
          </ButtonLink>
        </>
      ) : null}
    </div>
  )

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vehicles"
        titleAddon={<VehicleLimitCounter />}
        eyebrow="Fleet"
        description={`Every vehicle ${organization.name} operates, and what each one is doing right now.`}
        actions={addAction}
      />

      <VehicleLimitNotice />

      {/* Six zeros describe nothing. The strip appears with the first vehicle. */}
      {countsQuery.isPending || hasAnyVehicles || isFiltered ? (
        <FleetSummary
          counts={countsQuery.data}
          isLoading={countsQuery.isPending}
          activeStatuses={statuses}
          onToggleStatus={toggleStatus}
          onClear={clearStatuses}
        />
      ) : null}

      {countsQuery.isError ? (
        <Card>
          <ErrorState error={countsQuery.error} onRetry={() => void countsQuery.refetch()} />
        </Card>
      ) : null}

      {/* The toolbar is pointless before there is anything to search. */}
      {hasAnyVehicles || isFiltered ? (
        <FleetToolbar
          filters={filters}
          onChange={handleFilterChange}
          availableMakes={makesQuery.data ?? []}
          availableYears={availableYears}
          categories={categoriesQuery.data ?? []}
          activeFilterCount={activeFilterCount}
          onClearAll={clearAll}
        />
      ) : null}

      <Card className="overflow-hidden">
        {listQuery.isError ? (
          <ErrorState error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : listQuery.isPending ? (
          <>
            <VehicleTable
              vehicles={[]}
              thumbnails={thumbnails}
              compliance={compliance}
              locale={organization.locale}
              distanceUnit={distanceUnit}
              isLoading
            />
            <VehicleCardList
              vehicles={[]}
              thumbnails={thumbnails}
              compliance={compliance}
              locale={organization.locale}
              distanceUnit={distanceUnit}
              isLoading
            />
          </>
        ) : vehicles.length === 0 ? (
          isFiltered ? (
            <EmptyState
              icon={SearchX}
              title="No vehicles match these filters"
              description="Try a different search term, or clear the filters to see the whole fleet."
              action={
                <Button variant="secondary" size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={CarFront}
              title="Add your first vehicle"
              description="Once a vehicle is in the fleet you can track its mileage, rate, compliance dates and availability, and put it on a contract."
              action={
                canCreate ? (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <ButtonLink variant="primary" to={paths.vehicleNew}>
                      Add vehicle
                    </ButtonLink>
                    <Button variant="secondary" onClick={() => setIsImportOpen(true)}>
                      Import from a spreadsheet
                    </Button>
                  </div>
                ) : (
                  <p className="text-ink-subtle text-[0.8125rem]">
                    Ask a manager or administrator to add vehicles to this fleet.
                  </p>
                )
              }
            />
          )
        ) : (
          <>
            <VehicleTable
              vehicles={vehicles}
              thumbnails={thumbnails}
              compliance={compliance}
              locale={organization.locale}
              distanceUnit={distanceUnit}
            />
            <VehicleCardList
              vehicles={vehicles}
              thumbnails={thumbnails}
              compliance={compliance}
              locale={organization.locale}
              distanceUnit={distanceUnit}
            />
          </>
        )}

        <ListPagination
          page={page}
          pageCount={pageCount}
          total={total}
          noun="vehicle"
          onPageChange={(next) =>
            updateParams((params) => params.set('page', String(next)), { resetPage: false })
          }
        />
      </Card>

      <VehicleImportDialog open={isImportOpen} onOpenChange={setIsImportOpen} />
    </div>
  )
}
