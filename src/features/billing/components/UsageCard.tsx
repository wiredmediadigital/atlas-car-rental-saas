import { Card, CardBody, CardHeader } from '@/components/ui'
import type { BillingOverviewRow } from '@/types/database'

import { tierOfPlanKey } from '../tiers'
import {
  entitlementsOfTier,
  memberAllowance,
  vehicleAllowance,
  type VehicleLimitReading,
} from '../usage'
import { AllowanceMeter } from './AllowanceMeter'

/**
 * What this agency is using, against what its plan allows.
 *
 * TWO ALLOWANCES AND TWO ENTITLEMENTS, because that is what the database
 * enforces. Inventing a longer list — "unlimited rentals", "unlimited
 * customers" — would be advertising, and the directive for this work is
 * explicit that a feature nobody gated must not be dressed as one.
 *
 * THE ENTITLEMENT ROW IS ABOUT THE PLAN THE AGENCY IS ON, read from its plan
 * key. An agency with no plan gets "Not known" rather than "No": no plan is not
 * the same as a plan that excludes the feature, and only one of those two is
 * fixed by subscribing.
 */

export interface UsageCardProps {
  overview: BillingOverviewRow
  /** `undefined` while the limit has not been read, or could not be. */
  vehicleLimit: VehicleLimitReading | undefined
}

export function UsageCard({ overview, vehicleLimit }: UsageCardProps) {
  const vehicles = vehicleAllowance(vehicleLimit, overview.active_vehicles)
  const members = memberAllowance(overview.active_members)
  const tier = tierOfPlanKey(overview.plan_key)
  const entitlements = entitlementsOfTier(tier)

  return (
    <Card>
      <CardHeader
        title="Your usage"
        description={
          tier
            ? `What ${tier.label} allows, and what you are using.`
            : 'What you are using right now.'
        }
      />
      <CardBody className="space-y-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <AllowanceMeter
            label="Vehicles in service"
            allowance={vehicles.allowance}
            noun="vehicle"
            plural="vehicles"
            note={vehicles.note}
          />
          <AllowanceMeter
            label="Active team members"
            allowance={members}
            noun="member"
            plural="members"
          />
        </div>

        <dl className="border-line grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2">
          {entitlements
            .filter((entitlement) => entitlement.key !== 'vehicles')
            .map((entitlement) => (
              <div key={entitlement.key} className="min-w-0">
                <dt className="text-[0.8125rem] font-medium">{entitlement.label}</dt>
                <dd className="text-ink-muted mt-0.5 text-[0.75rem] leading-4">
                  {entitlement.included === null
                    ? 'Not known without a plan.'
                    : entitlement.included
                      ? `Included. ${entitlement.description}`
                      : `Not in this plan. ${entitlement.description}`}
                </dd>
              </div>
            ))}
        </dl>

        <p className="text-ink-subtle text-[0.75rem] leading-4">
          Every other part of Pevvy — rentals, customers, payments, reporting and exports — is in
          every plan.
        </p>
      </CardBody>
    </Card>
  )
}
