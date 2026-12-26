import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

/** The module as a browser of this language loads it. */
async function formatIn(tag: 'en-GB' | 'de-DE') {
  vi.stubGlobal('navigator', { languages: [tag], language: tag })
  vi.resetModules()
  const format = await import('../format')
  if (tag === 'de-DE') {
    const [{ setTexts }, { default: de }] = await Promise.all([
      import('../i18n'),
      import('../../locales/de'),
    ])
    setTexts(de.texts, de.fromServer)
  }
  return format
}

const MB = 1024 ** 2
const GB = 1024 ** 3
const CHRISTMAS = '2026-12-26T11:33:00'
/** Between the number and the sign, so that they stay on one line. */
const NBSP = '\u00a0'

describe.each([
  [
    'en-GB',
    {
      number: '1,234',
      count: ['999', '1.2k', '12.3k', '1.0M'],
      bytes: ['5.25 MB', '271 GB', '1.5 TB', '12.3 MB', '0.99 TB', '512 B', '0 B'],
      date: '26 Dec 2026',
      dateTime: '26 Dec 2026, 11:33',
      early: '5 Dec 2026, 09:05',
      clock: '11:33',
      weekday: 'Saturday 26 December',
      month: 'December',
      monthYear: 'December 2026',
      percent: ['42%', '99%', '100%', '29%', '2.5%'],
      left: ['less than a minute left', 'about 1 minute left', 'about 5 minutes left'],
      long: ['about 35 minutes left', 'about 3 hours left'],
      size: ['6000 × 4000', '1080 × 1350 px', '21 × 29.7 cm'],
      decimal: '2.5',
    },
  ],
  [
    'de-DE',
    {
      number: '1.234',
      count: ['999', '1,2k', '12,3k', '1,0 Mio.'],
      bytes: ['5,25 MB', '271 GB', '1,5 TB', '12,3 MB', '0,99 TB', '512 B', '0 B'],
      date: '26. Dez. 2026',
      dateTime: '26. Dez. 2026, 11:33',
      early: '5. Dez. 2026, 09:05',
      clock: '11:33',
      weekday: 'Samstag, 26. Dezember',
      month: 'Dezember',
      monthYear: 'Dezember 2026',
      percent: [`42${NBSP}%`, `99${NBSP}%`, `100${NBSP}%`, `29${NBSP}%`, `2,5${NBSP}%`],
      left: ['noch weniger als eine Minute', 'noch etwa 1 Minute', 'noch etwa 5 Minuten'],
      long: ['noch etwa 35 Minuten', 'noch etwa 3 Stunden'],
      size: ['6000 × 4000', '1080 × 1350 px', '21 × 29,7 cm'],
      decimal: '2,5',
    },
  ],
] as const)('in %s', (tag, said) => {
  it('writes numbers with groups, and short ones only above a thousand', async () => {
    const { formatNumber, formatCount, formatDecimal } = await formatIn(tag)
    expect(formatNumber(1234)).toBe(said.number)
    expect([999, 1234, 12_345, 999_990].map(formatCount)).toEqual(said.count)
    expect(formatDecimal(2.5, 1)).toBe(said.decimal)
  })

  it('writes a size with three digits, up to TB', async () => {
    const { formatBytes } = await formatIn(tag)
    const sizes = [5.25 * MB, 271 * GB, 1536 * GB, 12.3 * MB, 1013 * GB, 512, 0]
    expect(sizes.map(formatBytes)).toEqual(said.bytes)
  })

  it('writes a date with a short month, and the time behind it', async () => {
    const format = await formatIn(tag)
    expect(format.formatDate(CHRISTMAS)).toBe(said.date)
    expect(format.formatDate(new Date(CHRISTMAS))).toBe(said.date)
    expect(format.formatDateTime(CHRISTMAS)).toBe(said.dateTime)
    expect(format.formatDateTime('2026-12-05T09:05:00')).toBe(said.early)
    expect(format.formatDateTime(`${CHRISTMAS}Z`, 'UTC')).toBe(said.dateTime)
    expect(format.formatClock(CHRISTMAS)).toBe(said.clock)
    expect(format.formatWeekday(CHRISTMAS)).toBe(said.weekday)
    expect(format.formatMonth(CHRISTMAS)).toBe(said.month)
    expect(format.formatMonthYear(CHRISTMAS)).toBe(said.monthYear)
  })

  it('writes a share as the language does, and rounds it down', async () => {
    const { formatPercent } = await formatIn(tag)
    expect([
      formatPercent(0.429),
      formatPercent(0.999),
      formatPercent(1),
      formatPercent(0.29),
      formatPercent(0.025, 1),
    ]).toEqual(said.percent)
  })

  it('says how long it takes in words that do not pretend to be exact', async () => {
    const { timeLeft } = await formatIn(tag)
    expect([40, 60, 300].map(timeLeft)).toEqual(said.left)
    expect([33 * 60, 150 * 60].map(timeLeft)).toEqual(said.long)
  })

  it('writes measures with spaces around the sign', async () => {
    const { formatSize } = await formatIn(tag)
    expect([
      formatSize(6000, 4000),
      formatSize(1080, 1350, 'px'),
      formatSize(21, 29.7, 'cm'),
    ]).toEqual(said.size)
  })
})

it('writes a dash for what is not known', async () => {
  const format = await formatIn('en-GB')
  expect(format.formatBytes(null)).toBe('—')
  expect(format.formatBytes(NaN)).toBe('—')
  expect(format.formatBytes(-1)).toBe('—')
  expect(format.formatDate(null)).toBe('—')
  expect(format.formatDateTime('no date')).toBe('—')
})

it('writes the length of a film as on a player', async () => {
  const { formatDuration } = await formatIn('en-GB')
  expect([65, 59.6, 600].map(formatDuration)).toEqual(['1:05', '1:00', '10:00'])
})
