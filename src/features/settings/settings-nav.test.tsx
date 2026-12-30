import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import type { OrgRole } from '@/lib/authz/permissions'

import { SettingsNav } from './components/SettingsNav'
import { SECTION_IDS, isSectionVisible, resolveSectionId, visibleGroups } from './sections'

/**
 * What the Settings rail is allowed to claim.
 *
 * The section list used to be written out three times — a tuple, the array the
 * rail was handed, and the JSX — and the only thing holding them together was
 * that one person edited all three. Nothing asserted the shape of the rail at
 * all, so a section could be dropped from it silently. These are assertions
 * about which sections exist, who gets them, and which links keep working.
 */

const ALL_ROLES = ['owner', 'admin', 'manager', 'staff'] as const

/** Every hash that worked before the sections were grouped. */
const LEGACY_HASHES = [
  'general',
  'regional',
  'branding',
  'contract',
  'booking',
  'notifications',
  'security',
  'account',
  'about',
] as const

describe('the settings section table', () => {
  it('keeps every hash that worked before the sections were grouped', () => {
    for (const hash of LEGACY_HASHES) {
      // Read as an owner, who has every section, so a fallback here means the
      // id itself was lost rather than gated away.
      expect(resolveSectionId(`#${hash}`, 'owner')).toBe(hash)
    }
  })

  it('falls back to General for a hash naming nothing', () => {
    expect(resolveSectionId('#insurance', 'owner')).toBe('general')
    expect(resolveSectionId('#', 'owner')).toBe('general')
    expect(resolveSectionId('', 'owner')).toBe('general')
    expect(resolveSectionId('#../../etc', 'owner')).toBe('general')
  })

  it('falls back to General rather than opening a section the role lacks', () => {
    for (const role of ['manager', 'staff'] as const) {
      expect(resolveSectionId('#account', role)).toBe('general')
      expect(resolveSectionId('#booking', role)).toBe('general')
    }
    for (const role of ['owner', 'admin'] as const) {
      expect(resolveSectionId('#account', role)).toBe('account')
      expect(resolveSectionId('#booking', role)).toBe('booking')
    }
  })

  it('offers no section outside the declared list', () => {
    for (const role of ALL_ROLES) {
      const ids = visibleGroups(role).flatMap((group) => group.sections.map((s) => s.id))
      for (const id of ids) {
        expect(SECTION_IDS).toContain(id)
        expect(isSectionVisible(id, role)).toBe(true)
      }
    }
  })

  it('groups the sections the way the owner approved', () => {
    const groups = visibleGroups('owner')

    expect(groups.map((group) => group.label)).toEqual([
      'Agency',
      'Rental operations',
      'Preferences & security',
      'Administration',
    ])
    expect(groups.map((group) => group.sections.map((section) => section.label))).toEqual([
      ['General', 'Regional', 'Branding'],
      [
        'Rental policies',
        'Vehicle categories',
        'Taxes',
        'Optional products',
        'Protection & waivers',
        'Contract terms',
        'Booking page',
      ],
      ['Notifications', 'Security'],
      /*
       * "Your data" before "Close account" on purpose: taking a copy is what
       * somebody should do before closing an agency, and a section that
       * appeared after the closing one would be found by half the people who
       * needed it. "Activity log" sits between them because it answers a
       * different question about the same records.
       */
      ['Your data', 'Activity log', 'Close account', 'About'],
    ])
  })

  /*
   * Protection & waivers was deliberately absent while there was no schema
   * behind it, and this test asserted that absence so adding it would be a
   * deliberate act with a failing test attached. The schema landed, so the
   * assertion is inverted rather than deleted: the section is now pinned the
   * way the other twelve are.
   *
   * It sits between Optional products and Contract terms because a protection
   * package IS an optional product, and what it covers is the sentence before
   * the contract wording that governs it.
   */
  it('offers Protection & waivers, between Optional products and Contract terms', () => {
    expect(SECTION_IDS).toContain('protection')
    expect(resolveSectionId('#protection', 'owner')).toBe('protection')

    const operations = visibleGroups('owner').find((group) => group.label === 'Rental operations')
    const labels = operations?.sections.map((section) => section.label) ?? []
    expect(labels.indexOf('Protection & waivers')).toBe(labels.indexOf('Optional products') + 1)
    expect(labels.indexOf('Contract terms')).toBe(labels.indexOf('Protection & waivers') + 1)
  })

  it('gives every role the protection section, as it does the rest of the catalogue', () => {
    // Reading it takes no more than reading Taxes; changing it is `canEdit`.
    for (const role of ALL_ROLES) expect(isSectionVisible('protection', role)).toBe(true)
  })

  it('drops Administration to About alone below administrator', () => {
    for (const role of ['manager', 'staff'] as const) {
      const groups = visibleGroups(role)
      const administration = groups.find((group) => group.label === 'Administration')
      expect(administration?.sections.map((section) => section.label)).toEqual(['About'])

      const operations = groups.find((group) => group.label === 'Rental operations')
      expect(operations?.sections.map((section) => section.label)).not.toContain('Booking page')
    }
  })

  it('never returns a group with nothing under it', () => {
    for (const role of ALL_ROLES) {
      for (const group of visibleGroups(role)) {
        expect(group.sections.length).toBeGreaterThan(0)
      }
    }
  })

  it('marks only the sections holding unsaved edits', () => {
    const groups = visibleGroups('owner', { contract: true, 'rental-policies': false })
    const sections = groups.flatMap((group) => group.sections)

    expect(sections.find((section) => section.id === 'contract')?.isDirty).toBe(true)
    expect(sections.find((section) => section.id === 'rental-policies')?.isDirty).toBeUndefined()
    expect(sections.find((section) => section.id === 'general')?.isDirty).toBeUndefined()
  })
})

// -----------------------------------------------------------------------------

function renderNav(role: OrgRole, activeId = 'general', dirty = {}) {
  const onSelect = vi.fn()
  const result = render(
    <SettingsNav groups={visibleGroups(role, dirty)} activeId={activeId} onSelect={onSelect} />,
  )
  return { ...result, onSelect }
}

describe('the icons beside the labels', () => {
  it('gives every section an icon, so the rail is never half decorated', () => {
    // RC-UAT-018. The icon lives in the section table rather than in the page,
    // so a section added without one cannot compile — and this asserts the
    // table itself is complete for every role.
    for (const role of ALL_ROLES) {
      for (const group of visibleGroups(role)) {
        for (const section of group.sections) {
          // A lucide icon is a forwardRef object, not a bare function.
          expect(section.icon, `${role} / ${section.id}`).toBeTruthy()
        }
      }
    }
  })

  it('leaves the accessible name of every section exactly the label', () => {
    /*
     * The icon is decoration. A reader using a screen reader must hear the
     * same words they heard before it existed, so the icon is aria-hidden and
     * the button's name is still the label and nothing else.
     */
    render(<SettingsNav groups={visibleGroups('owner')} activeId="general" onSelect={vi.fn()} />)

    for (const group of visibleGroups('owner')) {
      for (const section of group.sections) {
        // Twice: once in the rail, once in the mobile row.
        const buttons = screen.getAllByRole('button', { name: section.label })
        expect(buttons.length, section.id).toBe(2)
      }
    }
  })

  it('keeps the unsaved-edit announcement beside the icon, not replaced by it', () => {
    render(
      <SettingsNav
        groups={visibleGroups('owner', { regional: true })}
        activeId="general"
        onSelect={vi.fn()}
      />,
    )

    const regional = screen.getAllByRole('button', { name: /Regional/ })[0]!
    expect(within(regional).getByText('has unsaved changes')).toBeInTheDocument()
  })
})

describe('the settings rail', () => {
  it('names each group, and names the list it heads', () => {
    renderNav('owner')

    for (const label of ['Agency', 'Rental operations', 'Preferences & security', 'Administration'])
      expect(screen.getByText(label)).toBeInTheDocument()

    // The group label names its own list rather than adding a heading level.
    expect(screen.getByRole('list', { name: 'Rental operations' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Rental operations' })).toBeNull()
  })

  it('offers every section twice — once in the rail, once in the mobile row', () => {
    renderNav('owner')

    /*
     * Both are always in the DOM; CSS decides which one a viewport gets. A
     * section present in only one of them is reachable on only one of them,
     * which is the failure this asserts against.
     */
    for (const label of [
      'Rental policies',
      'Vehicle categories',
      'Taxes',
      'Optional products',
      'Protection & waivers',
      'Contract terms',
    ]) {
      expect(screen.getAllByRole('button', { name: new RegExp(`^${label}`) })).toHaveLength(2)
    }
  })

  it('keeps the chips in group order when the groups are flattened', () => {
    renderNav('owner')

    const rows = screen.getAllByRole('list')
    // The flattened mobile row is the first list rendered.
    const chips = within(rows[0]!)
      .getAllByRole('button')
      .map((button) => button.textContent)

    expect(chips).toEqual([
      'General',
      'Regional',
      'Branding',
      'Rental policies',
      'Vehicle categories',
      'Taxes',
      'Optional products',
      'Protection & waivers',
      'Contract terms',
      'Booking page',
      'Notifications',
      'Security',
      'Your data',
      'Activity log',
      'Close account',
      'About',
    ])
  })

  it('does not offer a staff member the sections they do not have', () => {
    renderNav('staff')

    expect(screen.queryByRole('button', { name: /Close account/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Booking page/ })).toBeNull()
    expect(screen.getAllByRole('button', { name: /^About/ })).toHaveLength(2)
  })

  it('says which section is holding an unsaved edit, in words as well as a dot', () => {
    renderNav('owner', 'general', { contract: true })

    const [contract] = screen.getAllByRole('button', { name: /^Contract terms/ })
    expect(within(contract!).getByText('has unsaved changes')).toBeInTheDocument()

    const [taxes] = screen.getAllByRole('button', { name: /^Taxes/ })
    expect(within(taxes!).queryByText('has unsaved changes')).toBeNull()
  })

  it('marks the active section for assistive technology', () => {
    renderNav('owner', 'taxes')

    for (const button of screen.getAllByRole('button', { name: /^Taxes/ }))
      expect(button).toHaveAttribute('aria-current', 'true')
    for (const button of screen.getAllByRole('button', { name: /^General/ }))
      expect(button).not.toHaveAttribute('aria-current')
  })

  it('asks for the section that was clicked', async () => {
    const user = userEvent.setup()
    const { onSelect } = renderNav('owner')

    const [optionalProducts] = screen.getAllByRole('button', { name: /^Optional products/ })
    await user.click(optionalProducts!)

    expect(onSelect).toHaveBeenCalledWith('optional-products')
  })
})
