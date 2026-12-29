type Edits = Record<string, unknown>

/**
 * What `turn_edits` of the server makes of the edits `phone`, for 1 to 3 quarters.
 * `backend/tests/test_turning.py` compares the same file with the server. It is no normal import,
 * see `answers.test.ts`.
 */
export const turned = Object.values(
  import.meta.glob<{ phone: Edits; server: Edits[] }>(
    '../../../../../backend/tests/fixtures/turned_edits.json',
    { import: 'default', eager: true }
  )
)[0]
