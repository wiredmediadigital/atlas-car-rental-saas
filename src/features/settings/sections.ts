import { hasMinRole, type OrgRole } from '@/lib/authz/permissions'

/**
 * Every settings section, and the group it belongs to.
 *
 * This is the single source of truth. The section identity used to be declared
 * three times — a `SECTION_IDS` tuple, the array handed to the rail, and the
 * JSX — and a gated section had its permission written out in all three. Adding
 * one meant editing a page in three places and getting all three right.
 *
 * Visibility is a table here rather than a chain of `&&` in the page, so a new
 * section is a row and nothing else has to be reshaped to accept it.
 */

export const SECTION_IDS = [
  'general',
  'regional',
  'branding',
  'rental-policies',
  'vehicle-categories',
  'taxes',
  'optional-products',
  'protection',
  'contract',
  'booking',
  'notifications',
  'security',
  'data',
  'activity',
  'account',
  'about',
] as const

export type SectionId = (typeof SECTION_IDS)[number]

export function isSectionId(value: string): value is SectionId {
  return (SECTION_IDS as readonly string[]).includes(value)
}

/** The section Settings opens on, and the one every unusable link falls back to. */
export const DEFAULT_SECTION_ID: SectionId = 'general'

interface SectionDefinition {
  readonly id: SectionId
  readonly label: string
  /**
   * The minimum role the section needs to exist at all. Absent means everyone
   * in the agency has it — which is not the same as everyone being able to
   * change it; editing is `organization.update` and is handled per control.
   */
  readonly requiresRole?: OrgRole
}

interface GroupDefinition {
  readonly id: string
  readonly label: string
  readonly sections: readonly SectionDefinition[]
}

const GROUPS: readonly GroupDefinition[] = [
  {
    id: 'agency',
    label: 'Agency',
    sections: [
      { id: 'general', label: 'General' },
      { id: 'regional', label: 'Regional' },
      { id: 'branding', label: 'Branding' },
    ],
  },
  {
    id: 'rental-operations',
    label: 'Rental operations',
    sections: [
      { id: 'rental-policies', label: 'Rental policies' },
      /*
       * Immediately after the rental policies, because a category is the
       * class a price list is organised by. It is fleet configuration rather
       * than a rental policy, but an agency setting up its commercial terms
       * reaches for both in the same sitting, and a separate group of one
       * would be a rail entry nobody finds.
       */
      { id: 'vehicle-categories', label: 'Vehicle categories', requiresRole: 'manager' },
      { id: 'taxes', label: 'Taxes' },
      { id: 'optional-products', label: 'Optional products' },
      /*
       * Between Optional products and Contract terms on purpose: a protection
       * package is an optional product, and what it covers is the sentence
       * before the contract wording that governs it.
       */
      { id: 'protection', label: 'Protection & waivers' },
      { id: 'contract', label: 'Contract terms' },
      /*
       * Publishing the fleet and its prices is a decision about the business,
       * so the section is administrator and above, like the agency's other
       * public details.
       */
      { id: 'booking', label: 'Booking page', requiresRole: 'admin' },
    ],
  },
  {
    id: 'preferences',
    label: 'Preferences & security',
    sections: [
      { id: 'notifications', label: 'Notifications' },
      { id: 'security', label: 'Security' },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    sections: [
      /*
       * Before Close account on purpose. Taking a copy of your data is the
       * thing somebody should do before closing an agency, and a section that
       * appeared after the closing one would be found by half the people who
       * needed it.
       */
      { id: 'data', label: 'Your data', requiresRole: 'admin' },
      /*
       * What has happened, which is a different question from what the data
       * is. Administrator and above, because the trail names who did what.
       */
      { id: 'activity', label: 'Activity log', requiresRole: 'admin' },
      // Closing the agency is an owner's and an administrator's.
      { id: 'account', label: 'Close account', requiresRole: 'admin' },
      { id: 'about', label: 'About' },
    ],
  },
]

/** Whether a role has the section at all, before any question of editing it. */
export function isSectionVisible(id: SectionId, role: OrgRole | null | undefined): boolean {
  for (const group of GROUPS) {
    for (const section of group.sections) {
      if (section.id !== id) continue
      return section.requiresRole === undefined || hasMinRole(role, section.requiresRole)
    }
  }
  return false
}

/**
 * The section a `#hash` asks for, or General.
 *
 * A pasted link to a section this role does not have falls back rather than
 * opening an empty page, and so does a hash naming nothing at all.
 */
export function resolveSectionId(hash: string, role: OrgRole | null | undefined): SectionId {
  const candidate = hash.replace('#', '')
  if (!isSectionId(candidate)) return DEFAULT_SECTION_ID
  return isSectionVisible(candidate, role) ? candidate : DEFAULT_SECTION_ID
}

export interface VisibleSection {
  readonly id: SectionId
  readonly label: string
  readonly isDirty?: boolean
}

export interface VisibleGroup {
  readonly id: string
  readonly label: string
  readonly sections: readonly VisibleSection[]
}

/**
 * The groups this role can see, carrying each section's unsaved-edit flag.
 *
 * A group whose every section is hidden is dropped, so a role never sees a
 * heading with nothing under it.
 */
export function visibleGroups(
  role: OrgRole | null | undefined,
  dirty: Readonly<Partial<Record<SectionId, boolean>>> = {},
): readonly VisibleGroup[] {
  return GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    sections: group.sections
      .filter((section) => isSectionVisible(section.id, role))
      .map((section) => ({
        id: section.id,
        label: section.label,
        ...(dirty[section.id] === true ? { isDirty: true } : {}),
      })),
  })).filter((group) => group.sections.length > 0)
}
