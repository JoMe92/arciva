import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Disclosure from '../Disclosure'
import List, { ListRow } from '../List'
import OptionCards from '../OptionCards'
import Section from '../Section'
import SwitchRow from '../SwitchRow'

describe('Section', () => {
  it('has its sentence directly below the title, above the controls', () => {
    render(
      <Section title="Updates" hint="Asks once a day.">
        <button type="button">Look now</button>
      </Section>
    )
    const title = screen.getByRole('heading', { level: 3, name: 'Updates' })
    expect(title).toHaveClass('text-subhead')
    expect(title.nextElementSibling).toHaveTextContent('Asks once a day.')
    expect(title.nextElementSibling).toHaveClass('text-footnote', 'text-text-muted')
    expect(
      title.parentElement!.compareDocumentPosition(screen.getByRole('button')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('makes a section in a section a subtitle without a line', () => {
    render(
      <Section title="Account">
        <Section title="Devices" />
      </Section>
    )
    const sub = screen.getByRole('heading', { level: 4, name: 'Devices' })
    expect(sub).toHaveClass('text-body', 'font-semibold')
    expect(sub.closest('section')!.className).not.toContain('border-t')
    expect(screen.getByRole('heading', { level: 3 }).closest('section')!.className).toContain(
      'not-first:border-t'
    )
  })
})

describe('SwitchRow', () => {
  it('names the switch by its label and describes it by the second line', () => {
    const onChange = vi.fn()
    render(
      <SwitchRow
        label="Search by itself"
        hint="Each time is billed."
        checked={false}
        onChange={onChange}
      />
    )
    const control = screen.getByRole('switch', { name: 'Search by itself' })
    expect(control).toHaveAccessibleDescription('Each time is billed.')
    expect(control).toHaveClass('switch')
    // One label for both lines, so a tap on the explanation counts as well.
    expect(screen.getByText('Each time is billed.').closest('label')).toBe(control.closest('label'))
    expect(control.closest('label')!.className).not.toContain('max-w')
    fireEvent.click(control)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('says below the row what went wrong', () => {
    render(
      <SwitchRow label="Look for new versions" error="No connection." checked onChange={vi.fn()} />
    )
    expect(screen.getByRole('alert')).toHaveClass('field-error')
    expect(screen.getByRole('switch')).toHaveAccessibleDescription('No connection.')
  })
})

describe('OptionCards', () => {
  const options = [
    { value: 'off', title: 'Only this computer', text: 'Other devices cannot open Arciva.' },
    { value: 'home', title: 'This home network', text: 'Not encrypted.', disabled: true },
  ]

  it('is a group of radio buttons, each in a card with a second line', () => {
    const onChange = vi.fn()
    render(
      <OptionCards
        legend="Who can open Arciva"
        name="scope"
        options={options}
        value="off"
        onChange={onChange}
      />
    )
    const group = screen.getByRole('group', { name: 'Who can open Arciva' })
    const [first, second] = within(group).getAllByRole('radio')
    expect(first).toBeChecked()
    expect(second).toBeDisabled()
    expect(first.closest('label')).toHaveTextContent('Other devices cannot open Arciva.')
    const card = first.closest('label')!.parentElement!
    expect(card).toHaveClass('rounded-card', 'border-border', 'has-checked:border-primary')
    expect(card.className).toContain('outline-focus')
  })

  it('tells which one was chosen', () => {
    const onChange = vi.fn()
    render(
      <OptionCards
        legend="Who"
        name="scope"
        options={options.map((option) => ({ ...option, disabled: false }))}
        value="off"
        onChange={onChange}
      />
    )
    fireEvent.click(screen.getByRole('radio', { name: /This home network/ }))
    expect(onChange).toHaveBeenCalledWith('home')
  })
})

describe('List', () => {
  it('shows one action as a quiet button at the end of the row', () => {
    const onSelect = vi.fn()
    render(
      <List>
        <ListRow
          title="Firefox on Linux"
          detail="Last used today"
          badges={<span className="badge">New</span>}
          actions={[{ key: 'out', label: 'Log out', danger: true, onSelect }]}
        />
      </List>
    )
    expect(screen.getByRole('list')).toHaveClass('rounded-card', 'divide-y')
    expect(screen.getByText('Firefox on Linux').parentElement).toHaveClass(
      'text-body',
      'font-semibold'
    )
    expect(screen.getByText('Last used today')).toHaveClass('text-caption', 'text-text-muted')
    const button = screen.getByRole('button', { name: 'Log out' })
    expect(button).toHaveClass('btn', 'btn--danger-plain', 'btn--compact')
    fireEvent.click(button)
    expect(onSelect).toHaveBeenCalled()
  })

  it('puts more than one action into a menu, with deleting last', () => {
    render(
      <List>
        <ListRow
          title="anna@example.com"
          actions={[
            { key: 'delete', label: 'Delete account…', danger: true, onSelect: vi.fn() },
            { key: 'password', label: 'Set password…', onSelect: vi.fn() },
          ]}
        />
      </List>
    )
    expect(screen.queryByRole('button', { name: 'Set password…' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Actions for anna@example.com' }))
    expect(screen.getAllByRole('menuitem').map((entry) => entry.textContent)).toEqual([
      'Set password…',
      'Delete account…',
    ])
  })

  it('says in its box that it is empty', () => {
    render(<List empty="Nothing in the last 180 days." />)
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.getByText('Nothing in the last 180 days.')).toHaveClass(
      'rounded-card',
      'text-body',
      'text-text-muted'
    )
  })
})

describe('Disclosure', () => {
  it('is a box that is closed at first, and tells when it opens', () => {
    const onToggle = vi.fn()
    render(
      <Disclosure title="Recent activity" onToggle={onToggle}>
        <p>Logged in</p>
      </Disclosure>
    )
    const box = screen.getByText('Recent activity').closest('details')!
    expect(box).toHaveClass('rounded-card', 'border-border')
    // The full width of the row is tappable, out to the frame.
    expect(box).not.toHaveClass('px-3')
    expect(box.open).toBe(false)
    expect(screen.getByText('Recent activity')).toHaveClass('min-h-control', 'px-3')
    box.open = true
    fireEvent(box, new Event('toggle'))
    expect(onToggle).toHaveBeenCalledWith(true)
  })

  it('uses the frame of its card and keeps one summary with a native open state', () => {
    render(
      <Disclosure bare title="Which photos">
        <List bare label="Photos">
          <ListRow title="one.jpg" />
          <ListRow title="two.jpg" />
        </List>
      </Disclosure>
    )
    const summary = screen.getByText('Which photos')
    const details = summary.closest('details')!
    expect(details).not.toHaveClass('border')
    expect(summary.tagName).toBe('SUMMARY')
    expect(summary).toHaveClass('min-h-control', 'list-none', 'focus-visible:outline-focus')
    expect(summary.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1)
    expect(screen.getByText('one.jpg')).not.toBeVisible()
    fireEvent.click(summary)
    expect(details.open).toBe(true)
    const list = screen.getByRole('list', { name: 'Photos' })
    expect(list).toHaveClass('divide-y')
    expect(list).not.toHaveClass('border')
    expect(list).toBeVisible()
    fireEvent.click(summary)
    expect(details.open).toBe(false)
    expect(list).not.toBeVisible()
  })
})
