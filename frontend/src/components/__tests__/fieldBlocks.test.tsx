import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { GUIDES } from '../../shared/help'
import Field from '../Field'
import HelpLink from '../HelpLink'
import List, { ListRow } from '../List'
import Section from '../Section'

describe('Field', () => {
  it('connects the label, the hint and the error with the control', () => {
    const { rerender } = render(
      <Field label="Long edge" hint="In pixels.">
        {(field) => <input {...field} />}
      </Field>
    )
    const control = screen.getByLabelText('Long edge')
    expect(control).toHaveClass('field')
    expect(control).toHaveAccessibleDescription('In pixels.')
    expect(control).not.toHaveAttribute('aria-invalid')
    rerender(
      <Field label="Long edge" hint="In pixels." error="Enter a number.">
        {(field) => <input {...field} />}
      </Field>
    )
    expect(control).toHaveAttribute('aria-invalid', 'true')
    expect(control).toHaveAccessibleDescription('In pixels. Enter a number.')
    expect(screen.getByRole('alert')).toHaveClass('field-error')
  })
})

describe('HelpLink', () => {
  it('opens the guide beside Arciva, without telling where it runs', () => {
    render(<HelpLink to="homeStorage">Read how</HelpLink>)
    const link = screen.getByRole('link', { name: 'Read how' })
    expect(link).toHaveAttribute('href', GUIDES.homeStorage)
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })
})

describe('Section on a page', () => {
  it('has a larger title and no line, and its action beside the title', () => {
    render(
      <Section page title="Films" side={<button type="button">New</button>}>
        <Section title="Old ones" />
      </Section>
    )
    const title = screen.getByRole('heading', { level: 2, name: 'Films' })
    expect(title).toHaveClass('text-title2')
    expect(title.closest('section')!.className).not.toContain('border-t')
    expect(title.parentElement!.nextElementSibling).toBe(screen.getByRole('button'))
    expect(screen.getByRole('heading', { level: 3, name: 'Old ones' })).toHaveClass('text-body')
  })
})

describe('ListRow', () => {
  it('leads to a page with the whole row, beside its menu', () => {
    const action = { label: 'Rename…', onSelect: vi.fn() }
    render(
      <MemoryRouter>
        <List>
          <ListRow
            title="Portra"
            detail="for RAW photos"
            to="/film/1"
            actions={[
              { ...action, key: 'one' },
              { ...action, key: 'two' },
            ]}
          />
        </List>
      </MemoryRouter>
    )
    const link = screen.getByRole('link', { name: /Portra.*for RAW photos/ })
    expect(link).toHaveAttribute('href', '/film/1')
    expect(link).toHaveClass('min-h-control', 'hover:bg-surface-hover')
    expect(link).not.toContainElement(screen.getByRole('button', { name: 'Actions for Portra' }))
  })

  it('can be tapped as a whole, and says why it cannot', () => {
    const onOpen = vi.fn()
    render(
      <List>
        <ListRow title="Summer" onOpen={onOpen} />
        <ListRow title="Winter" detail="They are in it already" onOpen={onOpen} disabled />
      </List>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Summer' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /They are in it already/ })).toBeDisabled()
  })

  it('is the label of the radio button that chooses it', () => {
    const onChange = vi.fn()
    render(
      <List>
        <ListRow
          title="Evening"
          detail="Anna · 3:20"
          choice={<input type="radio" checked={false} onChange={onChange} />}
        />
      </List>
    )
    fireEvent.click(screen.getByText('Anna · 3:20'))
    expect(onChange).toHaveBeenCalled()
  })
})
