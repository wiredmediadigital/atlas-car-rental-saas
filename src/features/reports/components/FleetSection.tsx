import { CarFront } from 'lucide-react'
import { useMemo } from 'react'

import { Card, CardBody, CardHeader, EmptyState, Select } from '@/components/ui'
import { formatMoney } from '@/lib/money/money'
import type {
  ReportFleetAvailabilityRow,
  ReportFleetByCategoryRow,
  ReportFleetRow,
  ReportUtilisationRow,
  ReportVehicleDisposalRow,
} from '@/types/database'

import { FLEET_SORTS, type FleetSort, formatBps, formatDays } from '../domain'
import type { ReportGranularity } from '../period'

import { FleetAvailabilityCardList, FleetAvailabilityTable } from './FleetAvailabilityTable'
import { FleetByCategoryCardList, FleetByCategoryTable } from './FleetByCategoryTable'
import { FleetPerformanceCardList, FleetPerformanceTable } from './FleetPerformanceTable'
import { VehicleDisposalsTable } from './VehicleDisposalsTable'
import { RankedBars } from './RankedBars'
import { ReportMetric } from './ReportMetric'
import { UtilisationChart } from './UtilisationChart'

/**
 * Which cars earn, which cars cost, and which sit still.
 *
 * Financial rankings run inside ONE currency. A fleet with euro and dirham
 * contracts cannot be ordered by "revenue" across both without an exchange rate
 * this product does not have, so the currency filter above governs the table and
 * the ranking together.
 *
 * Utilisation at the TOP of this section is CALENDAR AVAILABILITY: days
 * committed to hires against days the vehicle existed in the window, bounded by
 * acquisition and archiving.
 *
 * Availability and downtime, below, is the same measurement net of the time a
 * vehicle actually spent in the workshop — which `maintenance_records` has
 * always known, through `actual_start` and `actual_completion`. Off-road time
 * is still not subtracted anywhere, and that is still because no history of it
 * exists: `vehicles.off_road_at` records when a vehicle went off the road and
 * nothing records when it came back. The captions say so on screen rather than
 * in a comment nobody reads.
 */

export interface FleetSectionProps {
  rows: readonly ReportFleetRow[]
  utilisation: readonly ReportUtilisationRow[]
  currency: string | null
  locale: string
  timeZone: string
  granularity: ReportGranularity
  sort: FleetSort
  onSortChange: (sort: FleetSort) => void
  isLoading: boolean
  utilisationLoading: boolean
  availability: readonly ReportFleetAvailabilityRow[]
  availabilityLoading: boolean
  byCategory: readonly ReportFleetByCategoryRow[]
  byCategoryLoading: boolean
  disposals: readonly ReportVehicleDisposalRow[]
  disposalsLoading: boolean
}

export function FleetSection({
  rows,
  utilisation,
  currency,
  locale,
  timeZone,
  granularity,
  sort,
  onSortChange,
  isLoading,
  utilisationLoading,
  availability,
  availabilityLoading,
  byCategory,
  byCategoryLoading,
  disposals,
  disposalsLoading,
}: FleetSectionProps) {
  const scoped = useMemo(
    () => (currency ? rows.filter((row) => row.currency === currency) : rows),
    [rows, currency],
  )

  const sorted = useMemo(() => {
    const copy = [...scoped]
    switch (sort) {
      case 'revenue':
        return copy.sort((a, b) => b.rental_revenue_minor - a.rental_revenue_minor)
      case 'contribution':
        return copy.sort((a, b) => b.operating_contribution_minor - a.operating_contribution_minor)
      case 'cost':
        return copy.sort((a, b) => b.direct_expense_minor - a.direct_expense_minor)
      case 'hires':
        return copy.sort((a, b) => b.hires_started - a.hires_started)
      case 'utilisation':
        // A vehicle that was not in service has no utilisation, and belongs at
        // the bottom of a "highest" ranking rather than at the top of it.
        return copy.sort((a, b) => (b.utilisation_bps ?? -1) - (a.utilisation_bps ?? -1))
      case 'idle':
        return copy.sort((a, b) => (a.utilisation_bps ?? 100_001) - (b.utilisation_bps ?? 100_001))
    }
  }, [scoped, sort])

  /*
   * Occupancy, hires and the idle count belong to the VEHICLE, not to a
   * currency: the read model repeats them on every row a vehicle has, one per
   * currency it traded in. Deriving them from the currency-filtered set made a
   * car whose only payment was in euros disappear from a dirham report — the
   * tile read "0% utilised" while the chart directly beneath it, which has no
   * currency at all, read 48%.
   *
   * A vehicle that did not exist during the window (sold years ago) is excluded
   * from the fleet-level view: it is not an idle car on the lot, and letting it
   * into "least used" filled that card with vehicles the agency no longer owns.
   */
  const perVehicle = useMemo(() => {
    const seen = new Map<string, ReportFleetRow>()
    for (const row of rows) if (!seen.has(row.vehicle_id)) seen.set(row.vehicle_id, row)
    return [...seen.values()]
  }, [rows])

  /*
   * Vehicles that existed during the window. A car sold two years ago has no
   * time in this period, so it is neither idle nor least-used — letting it into
   * either would fill both with vehicles the agency no longer owns. It stays in
   * the totals above, because whatever it earned it earned.
   */
  const inService = useMemo(
    () => perVehicle.filter((row) => Number(row.in_service_days) > 0),
    [perVehicle],
  )

  const totals = useMemo(() => {
    let revenue = 0
    let cost = 0
    let contribution = 0
    for (const row of scoped) {
      revenue += Number(row.rental_revenue_minor)
      cost += Number(row.direct_expense_minor)
      contribution += Number(row.operating_contribution_minor)
    }

    let rented = 0
    let available = 0
    let hires = 0
    for (const row of perVehicle) {
      rented += Number(row.rented_days)
      available += Number(row.in_service_days)
      hires += Number(row.hires_started)
    }

    return {
      revenue,
      cost,
      contribution,
      hires,
      // Clamped, as the SQL clamps every utilisation it emits. Occupancy is
      // bounded by a hire's agreed period while availability is bounded by
      // archiving, so a car sold mid-hire can otherwise exceed its own
      // in-service time.
      utilisationBps:
        available > 0 ? Math.min(10_000, Math.round((rented / available) * 10_000)) : null,
      idle: inService.filter((row) => Number(row.rented_days) === 0).length,
    }
  }, [scoped, perVehicle, inService])

  const financed = scoped.some((row) => row.financing_cash_minor > 0)

  if (!isLoading && rows.length === 0) {
    return (
      <Card>
        <CardBody>
          <EmptyState
            icon={CarFront}
            title="No vehicles in the fleet yet"
            description="Add the cars you rent out and this becomes a per-vehicle picture of what each one earns and costs."
          />
        </CardBody>
      </Card>
    )
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <ReportMetric
          label="Fleet utilisation"
          value={formatBps(totals.utilisationBps, locale)}
          caption="Days on hire against days the fleet existed."
          isLoading={isLoading}
          emphasis="strong"
        />
        <ReportMetric
          label="Hires started"
          value={String(totals.hires)}
          caption={`Hires that began in this period. ${totals.idle} vehicle${totals.idle === 1 ? '' : 's'} had no hire in it.`}
          isLoading={isLoading}
        />
        {/*
          RD-UAT-006, owner UAT 2027-01-01. THIS IS CASH, AND IT IS A SUBSET.
          It was labelled "Fleet revenue", which reads as charges raised, and
          it is neither that nor the whole of the cash: it is rental-charge
          payments, net of refunds, that can be attributed to a vehicle
          through a contract. Money taken onto or refunded from a customer's
          account belongs to no contract and so to no vehicle, which is why
          this figure and the Business tab's differ by exactly that amount.
          December 2026 read $16,978.29 here and $15,746.29 there; the
          difference was $1,342.00 refunded from customer accounts less
          $110.00 taken onto them, none of it attributable to a car.
        */}
        <ReportMetric
          label="Fleet cash received"
          value={currency ? formatMoney(totals.revenue, currency, { locale }) : '—'}
          caption="Rental payments attributable to a vehicle through a contract, net of refunds. Money on a customer's account belongs to no vehicle and is not here; the Business tab counts it."
          isLoading={isLoading}
        />
        <ReportMetric
          label="Operating contribution"
          value={currency ? formatMoney(totals.contribution, currency, { locale }) : '—'}
          caption="Fleet cash received less direct costs. Excludes agency overhead."
          isLoading={isLoading}
          emphasis="strong"
        />
      </div>

      <Card>
        <CardHeader
          title="Utilisation over the period"
          description="Vehicle-days committed to hires against vehicle-days the fleet existed. Calendar availability: the table below takes workshop time out of the denominator, one vehicle at a time."
        />
        <CardBody className="p-0">
          <UtilisationChart
            series={utilisation}
            locale={locale}
            timeZone={timeZone}
            granularity={granularity}
            isLoading={utilisationLoading}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Vehicle performance"
          description={
            currency
              ? `Ranked within ${currency}. Contribution excludes agency overhead, financing and depreciation.`
              : 'Contribution excludes agency overhead, financing and depreciation.'
          }
          actions={
            <Select
              aria-label="Rank vehicles by"
              className="h-8 w-52 text-[0.8125rem]"
              value={sort}
              onChange={(event) => onSortChange(event.target.value as FleetSort)}
              options={Object.entries(FLEET_SORTS).map(([value, meta]) => ({
                value,
                label: meta.label,
              }))}
            />
          }
        />
        <CardBody className="p-0">
          <FleetPerformanceTable
            rows={sorted}
            locale={locale}
            isLoading={isLoading}
            showFinancing={financed}
          />
          <FleetPerformanceCardList rows={sorted} locale={locale} isLoading={isLoading} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="What each vehicle cost, and what it could earn"
          description="The acquisition price beside the time the vehicle was actually able to earn. Workshop time comes from maintenance that really started; time merely scheduled is not counted, and off-road time is not included because no history of it is kept."
        />
        <CardBody className="p-0">
          <FleetAvailabilityTable
            rows={availability}
            locale={locale}
            isLoading={availabilityLoading}
          />
          <FleetAvailabilityCardList
            rows={availability}
            locale={locale}
            isLoading={availabilityLoading}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="By category"
          description="The same money and the same days, grouped by the class each vehicle is in NOW. Every figure is a sum of the vehicle rows above, so a class and its vehicles cannot disagree. Utilisation is weighted by vehicle-days, not averaged across vehicles, and vehicles in no class are shown rather than dropped. A vehicle reclassified since the period is counted under its current class: no history of class membership is kept, so a past grouping cannot be reconstructed and none is invented here."
        />
        <CardBody className="p-0">
          <FleetByCategoryTable rows={byCategory} locale={locale} isLoading={byCategoryLoading} />
          <FleetByCategoryCardList
            rows={byCategory}
            locale={locale}
            isLoading={byCategoryLoading}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Left the fleet"
          description="What happened to each retired vehicle and what the agency received. The difference between proceeds and acquisition price is the difference between two recorded figures — not a gain or a loss, and no depreciation has been applied."
        />
        <CardBody className="p-0">
          <VehicleDisposalsTable
            rows={disposals}
            locale={locale}
            timeZone={timeZone}
            isLoading={disposalsLoading}
          />
        </CardBody>
      </Card>

      <div className="grid min-w-0 gap-5 xl:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader title="Highest direct cost" description="Where the fleet's money goes." />
          <CardBody className="p-0">
            <RankedBars
              isLoading={isLoading}
              emptyLabel="No vehicle costs were recorded in this period."
              items={[...scoped]
                .filter((row) => row.direct_expense_minor > 0)
                .sort((a, b) => b.direct_expense_minor - a.direct_expense_minor)
                .slice(0, 8)
                .map((row) => ({
                  id: `${row.vehicle_id}-${row.currency}`,
                  label: row.registration_plate,
                  value: row.direct_expense_minor,
                  display: formatMoney(row.direct_expense_minor, row.currency, { locale }),
                  caption: `${row.make} ${row.model} · ${row.expense_count} cost${row.expense_count === 1 ? '' : 's'}`,
                }))}
            />
          </CardBody>
        </Card>

        <Card className="min-w-0">
          <CardHeader
            title="Least used"
            description="Vehicles with the fewest days on hire in this period."
          />
          <CardBody className="p-0">
            <RankedBars
              isLoading={isLoading}
              emptyLabel="No vehicles to compare."
              items={[...inService]
                .sort((a, b) => Number(a.rented_days) - Number(b.rented_days))
                .slice(0, 8)
                .map((row) => ({
                  id: `${row.vehicle_id}-idle-${row.currency}`,
                  label: row.registration_plate,
                  // A short bar for an idle car reads correctly: the bar is
                  // days on hire, so idle vehicles are visibly empty.
                  value: Number(row.rented_days),
                  display: `${formatDays(Number(row.rented_days), locale)} days`,
                  caption: `${row.make} ${row.model} · ${formatBps(row.utilisation_bps, locale)} utilised`,
                }))}
            />
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
