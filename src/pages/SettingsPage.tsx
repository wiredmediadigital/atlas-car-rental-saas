import { useCallback, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { Alert, Card, CardBody, CardHeader, PageHeader } from '@/components/ui'
import { NotificationPreferences } from '@/features/notifications/components/NotificationPreferences'
import { CloseAccountCard } from '@/features/organization/components/CloseAccountCard'
import { ContractTermsSection } from '@/features/rentals/components/ContractTermsSection'
import { OptionalProductsSection } from '@/features/rentals/components/OptionalProductsSection'
import { AboutSection } from '@/features/settings/components/AboutSection'
import { AgencyProfileForm } from '@/features/settings/components/AgencyProfileForm'
import { BookingPageCard } from '@/features/settings/components/BookingPageCard'
import { LogoUploader } from '@/features/settings/components/LogoUploader'
import { AuditTrailSection } from '@/features/settings/components/AuditTrailSection'
import { DataExportSection } from '@/features/settings/components/DataExportSection'
import { ProtectionWaiversSection } from '@/features/settings/components/ProtectionWaiversSection'
import { RegionalUnitsSection } from '@/features/settings/components/RegionalUnitsSection'
import { RentalChargePoliciesSection } from '@/features/settings/components/RentalChargePoliciesSection'
import { VehicleCategoriesSection } from '@/features/vehicles/components/VehicleCategoriesSection'
import { RentalPoliciesSection } from '@/features/settings/components/RentalPoliciesSection'
import { SecurityCard } from '@/features/settings/components/SecurityCard'
import { SettingsNav } from '@/features/settings/components/SettingsNav'
import { SettingsSection } from '@/features/settings/components/SettingsSection'
import {
  type SectionId,
  isSectionVisible,
  resolveSectionId,
  visibleGroups,
} from '@/features/settings/sections'
import { TaxConfigurationPanel } from '@/features/taxes/components/TaxConfigurationPanel'
import {
  useOrganization,
  usePermission,
  useWorkspace,
} from '@/features/workspace/workspace-context'
import { ROLE_LABELS } from '@/lib/authz/permissions'
import { getAppName } from '@/lib/config/env'
import { UnsavedChangesPrompt } from '@/lib/navigation/UnsavedChangesPrompt'
import { useUnsavedChangesGuard } from '@/lib/navigation/useUnsavedChangesGuard'

/**
 * Agency settings.
 *
 * Editing is restricted to administrators and owners — the same boundary the
 * `organizations_update` RLS policy enforces. Everyone else sees the values,
 * because knowing the agency's currency and time zone matters to whoever is
 * writing contracts, even if they cannot change them.
 *
 * The page shows one section at a time. Every section it renders is still
 * mounted, hidden rather than unmounted, so a half-finished edit survives a
 * look at another section and the rail can say which sections are holding one.
 *
 * Which sections exist, how they are grouped and who can see them is declared
 * in `features/settings/sections.ts` and nowhere else. This file composes them.
 */
export function SettingsPage() {
  const organization = useOrganization()
  const { role } = useWorkspace()
  const canEdit = usePermission('organization.update')
  const navigate = useNavigate()
  const location = useLocation()
  const [formError, setFormError] = useState<string | null>(null)

  /*
   * One flag per section rather than one `useState` per section. Three sections
   * can hold an unsaved draft at once now, and a separately named boolean for
   * each was already two too many.
   */
  const [dirty, setDirty] = useState<Readonly<Partial<Record<SectionId, boolean>>>>({})
  const markDirty = useCallback((id: SectionId, isDirty: boolean) => {
    setDirty((current) => (current[id] === isDirty ? current : { ...current, [id]: isDirty }))
  }, [])

  const markContractDirty = useCallback(
    (isDirty: boolean) => markDirty('contract', isDirty),
    [markDirty],
  )
  /**
   * Rental policies is fed by two forms -- the operational defaults and the
   * charge policies -- so its flag is the OR of both, the same shape Regional
   * already needed. Saving one must not clear the rail's marker while the
   * other is still holding a draft.
   */
  const [rentalPolicyParts, setRentalPolicyParts] = useState({
    operational: false,
    charges: false,
  })
  const markRentalPolicyPart = useCallback((part: 'operational' | 'charges', isDirty: boolean) => {
    setRentalPolicyParts((current) =>
      current[part] === isDirty ? current : { ...current, [part]: isDirty },
    )
  }, [])
  const markRentalPoliciesDirty = useCallback(
    (isDirty: boolean) => markRentalPolicyPart('operational', isDirty),
    [markRentalPolicyPart],
  )
  const markChargePoliciesDirty = useCallback(
    (isDirty: boolean) => markRentalPolicyPart('charges', isDirty),
    [markRentalPolicyPart],
  )

  /**
   * Regional is the one section fed by two forms — the agency row and
   * `organization_settings` — so its flag is the OR of both rather than
   * whichever reported last. Without this, saving the units would clear the
   * rail's marker while an unsaved time zone was still sitting in the form
   * above it.
   */
  const [regionalParts, setRegionalParts] = useState({ agency: false, units: false })
  const markRegionalPart = useCallback((part: 'agency' | 'units', isDirty: boolean) => {
    setRegionalParts((current) =>
      current[part] === isDirty ? current : { ...current, [part]: isDirty },
    )
  }, [])
  const markAgencyDirty = useCallback(
    (id: SectionId, isDirty: boolean) => {
      if (id === 'regional') markRegionalPart('agency', isDirty)
      else markDirty(id, isDirty)
    },
    [markDirty, markRegionalPart],
  )
  const markRegionalUnitsDirty = useCallback(
    (isDirty: boolean) => markRegionalPart('units', isDirty),
    [markRegionalPart],
  )

  const activeSection = resolveSectionId(location.hash, role)
  /**
   * Regional is derived rather than stored, because it is fed by two forms and
   * the last one to report would otherwise win. Writing the combined value back
   * into `dirty` from an effect is the same bug with an extra render.
   */
  const effectiveDirty = useMemo(
    () => ({
      ...dirty,
      regional: regionalParts.agency || regionalParts.units,
      'rental-policies': rentalPolicyParts.operational || rentalPolicyParts.charges,
    }),
    [dirty, regionalParts, rentalPolicyParts],
  )
  const groups = useMemo(() => visibleGroups(role, effectiveDirty), [role, effectiveDirty])

  /*
   * E-7. Moving between sections is safe and is not guarded -- every section
   * stays mounted, which is what E-6 built and what the rail's markers are
   * for. Leaving the page is not safe, so it asks.
   */
  const anyDirty = useMemo(() => Object.values(effectiveDirty).some(Boolean), [effectiveDirty])
  const guard = useUnsavedChangesGuard(anyDirty)

  const selectSection = useCallback(
    (id: string) => {
      void navigate({ hash: `#${id}` }, { replace: true })
      window.scrollTo({ top: 0 })
    },
    [navigate],
  )

  const isActive = (id: SectionId) => activeSection === id
  /*
   * A section this role does not have is not rendered hidden, it is not
   * rendered at all. Hiding it would still mount the card and send its queries
   * on behalf of somebody the database is going to refuse.
   */
  const has = (id: SectionId) => isSectionVisible(id, role)

  return (
    <div className="space-y-6">
      <UnsavedChangesPrompt
        guard={guard}
        description="A settings section still has edits that have not been saved."
      />

      <PageHeader
        title="Settings"
        eyebrow="Agency"
        description={`Details, branding, contract wording and preferences for ${organization.name}.`}
      />

      {!canEdit ? (
        <Alert tone="info" title="You have view-only access">
          Your role ({role ? ROLE_LABELS[role] : 'member'}) can see these settings but not change
          them. An owner or administrator can update them.
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <SettingsNav groups={groups} activeId={activeSection} onSelect={selectSection} />

        {/* A settings form is read line by line, not scanned across: past about
            720px the label and its control drift apart and the eye loses the
            row it was on. */}
        <div className="min-w-0 max-w-3xl">
          {formError ? (
            <Alert tone="critical" className="mb-6">
              {formError}
            </Alert>
          ) : null}

          <AgencyProfileForm
            canEdit={canEdit}
            activeSection={activeSection}
            onSelectSection={selectSection}
            onDirtyChange={markAgencyDirty}
            onErrorChange={setFormError}
            regionalExtra={
              <RegionalUnitsSection canEdit={canEdit} onDirtyChange={markRegionalUnitsDirty} />
            }
          />

          <SettingsSection
            id="branding"
            isActive={isActive('branding')}
            title="Branding"
            description="The mark that appears in the workspace and at the head of every document."
          >
            <Card>
              <CardHeader
                title="Agency logo"
                description="Shown in the sidebar, on contracts and on receipts."
              />
              <CardBody>
                <LogoUploader organization={organization} canEdit={canEdit} />
              </CardBody>
            </Card>
          </SettingsSection>

          {/*
            Rental operations. The taxes and the product catalogue used to be
            stacked inside Contract terms, where a tax table and a price list
            were presented as though they were contract wording.
          */}
          <SettingsSection
            id="rental-policies"
            isActive={isActive('rental-policies')}
            title="Rental policies"
            description="Operational defaults applied to new hires. The wording that explains them to the renter is in Contract terms."
          >
            <div className="space-y-5">
              <RentalPoliciesSection canEdit={canEdit} onDirtyChange={markRentalPoliciesDirty} />
              <RentalChargePoliciesSection
                canEdit={canEdit}
                onDirtyChange={markChargePoliciesDirty}
              />
            </div>
          </SettingsSection>

          {/*
            Fleet classification, immediately after the rental policies: a
            category is the class a price list is organised by. It is a
            manager-and-above section, which is why it is guarded by has()
            rather than rendered and disabled -- a section this role does not
            have should not mount its card or send its query.
          */}
          {has('vehicle-categories') ? (
            <SettingsSection
              id="vehicle-categories"
              isActive={isActive('vehicle-categories')}
              title="Vehicle categories"
              description="The commercial classes you hire by. Separate from what a vehicle is -- body type, fuel, transmission and seats stay on the vehicle -- and separate from what it costs."
            >
              <VehicleCategoriesSection canEdit={canEdit} />
            </SettingsSection>
          ) : null}

          <SettingsSection
            id="taxes"
            isActive={isActive('taxes')}
            title="Taxes"
            description="The taxes this agency charges, and the registration numbers printed on its documents."
          >
            <TaxConfigurationPanel canEdit={canEdit} />
          </SettingsSection>

          <SettingsSection
            id="optional-products"
            isActive={isActive('optional-products')}
            title="Optional products"
            description="Extras staff can add to a hire, with their prices and the taxes that apply to them."
          >
            <OptionalProductsSection
              canEdit={canEdit}
              onManageProtection={() => selectSection('protection')}
            />
          </SettingsSection>

          <SettingsSection
            id="protection"
            isActive={isActive('protection')}
            title="Protection & waivers"
            description="How each protection package is classified, the excess the renter keeps, what it covers and the vehicles it applies to."
          >
            <ProtectionWaiversSection canEdit={canEdit} />
          </SettingsSection>

          <SettingsSection
            id="contract"
            isActive={isActive('contract')}
            title="Contract terms"
            description="Your own wording, printed on every contract you issue."
          >
            <ContractTermsSection canEdit={canEdit} onDirtyChange={markContractDirty} />
          </SettingsSection>

          {has('booking') ? (
            <SettingsSection
              id="booking"
              isActive={isActive('booking')}
              title="Booking page"
              description="A public page showing the cars you choose, where visitors can ask to hire one."
            >
              <BookingPageCard />
            </SettingsSection>
          ) : null}

          {/*
            Personal: everything above this line is the agency's and needs an
            administrator, while these two are one person's own choice about
            what they are told and how they prove it is them. Every role has
            Security — a second factor is required of everybody, so everybody
            must be able to replace theirs.
          */}
          <SettingsSection
            id="notifications"
            isActive={isActive('notifications')}
            title="Notifications"
            description={`What ${getAppName()} tells you about in this agency. These preferences are yours alone.`}
          >
            <NotificationPreferences />
          </SettingsSection>

          <SettingsSection
            id="security"
            isActive={isActive('security')}
            title="Security"
            description="How you prove it is you. These settings are yours alone."
          >
            <SecurityCard />
          </SettingsSection>

          {has('data') ? (
            <SettingsSection
              id="data"
              isActive={isActive('data')}
              title="Your data"
              description="Everything Pevvy holds about this agency, in one file you can take with you."
            >
              <DataExportSection canExport={canEdit} />
            </SettingsSection>
          ) : null}

          {has('activity') ? (
            <SettingsSection
              id="activity"
              isActive={isActive('activity')}
              title="Activity log"
              description="What has happened in this agency, and how long the record is kept."
            >
              <AuditTrailSection />
            </SettingsSection>
          ) : null}

          {has('account') ? (
            <SettingsSection
              id="account"
              isActive={isActive('account')}
              title="Close account"
              description="Stop using this agency and have its data deleted, or take a pending closure back."
            >
              <CloseAccountCard />
            </SettingsSection>
          ) : null}

          {/*
            Last, and about the software rather than the agency. Everything above
            is the agency's own identity; this is the only section that names who
            wrote the product, which is why it sits at the end of the rail.
          */}
          <SettingsSection
            id="about"
            isActive={isActive('about')}
            title={`About ${getAppName()}`}
            description="The software itself: what it is, which build you are running, and who made it."
          >
            <AboutSection />
          </SettingsSection>
        </div>
      </div>
    </div>
  )
}
