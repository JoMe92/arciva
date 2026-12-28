import { expect, it } from 'vitest'
import { lookOf } from '../../edits/layers'
import { createDefaultQuickFixState, quickFixStateFromApi } from '../../quickFixState'
import { LAYER_TEMPLATES, type TemplateLayer } from '../templates'

type Known = {
  name: string
  next: string
  layers: (Pick<TemplateLayer, 'preset' | 'name' | 'start'> & {
    adjustments: object
    mask?: object[]
  })[]
}

// Not a normal import: the build of the image also checks the types of the tests, and has no
// folder `backend`.
const FILES = Object.values(
  import.meta.glob<Known[]>('../../../../../../backend/app/knowledge/layer_templates.json', {
    import: 'default',
    eager: true,
  })
)

it('gives the assistant the same templates as the interface', () => {
  expect(FILES).toHaveLength(1)
  const known = FILES[0].map(({ name, next, layers }) => ({
    name,
    next,
    layers: layers.map(({ adjustments, mask = [], ...layer }) => ({
      ...layer,
      opacity: 1,
      look: lookOf(quickFixStateFromApi(adjustments) ?? createDefaultQuickFixState()),
      mask,
    })),
  }))
  expect(known).toEqual(
    LAYER_TEMPLATES.map(({ name, next, layers }) => ({
      name,
      next,
      // The device knows the brush by the preset.
      layers: layers.map(({ brush: _brush, ...layer }) => layer),
    }))
  )
})
