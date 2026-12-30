# Languages of the interface

The interface is in English and German. Without a choice in the settings, it follows the browser.

## Write a text

Write it in English, where it is used, and pass it through `src/shared/i18n.ts`. The English text is the key of the translation.

| Need | Write |
| --- | --- |
| A text | `t('Try again')` |
| With a value | `t('Search {place}', { place })` |
| One or many | `count(n, '{n} photo', '{n} photos')` |
| With elements in it | `rich('Look under <0>Settings</0>.', [<strong />])` |
| An English word with two meanings | `t('Open', undefined, 'state')` |
| What the server said | `fromServer(sentence)` |
| A label in the middle of a sentence | `inSentence(label)`: lower case in English only |
| A number with decimals | `formatDecimal(value, 1)` from `shared/format.ts` |
| A date, a number, a size, a share, a duration | the function of `shared/format.ts`, see [Dates and numbers](../design-system/patterns.md#dates-and-numbers) |

- **Write whole sentences.** Never put one together from parts, as another language has another order.
- The text must be a literal, not a variable. Otherwise the test does not find it.
- Dates and numbers are written by `shared/format.ts`, which uses `LOCALE`. Do not call `Intl` or `toLocale…` elsewhere.
- "%" is not part of a text: `formatPercent` writes it as the language does.
- Do not translate what users wrote, names of products, and values that are compared or sent to the server.

## Messages outside the browser

The lock screen, permission reasons and download or backup notifications can appear before the page loads. Use the operating system’s app language. Update Android’s [default strings](../../mobile/android/app/src/main/res/values/strings.xml) and [German strings](../../mobile/android/app/src/main/res/values-de/strings.xml) together. Preserve positional arguments. On iOS keep the [English](../../mobile/ios/App/en.lproj/) and [German](../../mobile/ios/App/de.lproj/) tables together. Use `String(localized:)` for app text and `InfoPlist.strings` for permission reasons. Run `python -S -m unittest backend.tests.test_translations` and check the prompts before sign-in.

## Add the German text

The files are in `src/locales/de/`, one for each area. A key with a context is written as `'Open ¦ state'`.

```ts
export default {
  // features/hub/components/ProjectList.tsx
  'Try again': 'Erneut versuchen',
  '{n} photo': '{n} Foto',
  '{n} photos': '{n} Fotos',
}
```

Sentences of the server are in `server.ts`, with braces where Python puts in a value. They have to be the same as in the Python source.

What is in the braces stays as it is, except for numbers and for what the server says itself. `WORDS` in `src/shared/i18n.ts` has the names for that:

| Name | Value |
| --- | --- |
| `{photos}`, `{projects}` | "60 photos" |
| `{title}`, `{project}` | a name in quotes, which every language writes in its own way |
| `{list}` | several words, such as "exposure +0.3, contrast -1". Each has a text of its own |
| `{doing}` | another sentence, such as the step in "Adjusting 60 photos (30 of 60)" |

If two sentences fit, the first one in the file counts.

## Tests

| Test | Finds |
| --- | --- |
| `src/locales/__tests__/texts.test.ts` | texts without a translation, translations that nobody uses, other values than in English, and texts that do not pass through `t` |
| `backend/tests/test_translations.py` | sentences that the server does not say any more, and questions and steps of the assistant without a translation |

Any other sentence of the server without a translation is not an error: it is shown in English.

## Style of the German texts

- Say **du**, and write as short and plain as in English.
- Buttons are infinitives: "Speichern", "Zum Projekt hinzufügen".
- Quotes are „…“. Values in braces and elements in `<0>…</0>` stay, but may move.
- `{value}` is often a phrase such as "3 Fotos". The sentence has to fit "1 Foto" as well.
- Buttons and tabs are narrow on a phone, so take the shorter word.

| English | German |
| --- | --- |
| library, project, trash | Mediathek, Projekt, Papierkorb |
| pick, reject | behalten, aussortieren |
| rating, color label, tag, keyword | Bewertung, Farbmarkierung, Tag, Stichwort |
| stack, version, layer, mask | Stapel, Version, Ebene, Maske |
| gallery, creation, photo book | Galerie, Kreation, Fotobuch |
| highlights, shadows, vibrance, tint | Lichter, Tiefen, Dynamik, Tönung |
| helper, backup, owner | Helfer, Sicherung, Inhaber |

## Add another language

1. Copy `src/locales/de/` to a folder with the code of the language, and translate the texts.
2. Add the language to `Language`, `LANGUAGES` and `USUAL` in `src/shared/language.ts`, and to `FILES` in `src/shared/i18n.ts`.
3. If it has more than two forms for numbers, such as Polish, extend `FORMS` and `count`.

The tests check it like German.

## What stays in English

Emails, log files, the console of the browser, the command line, the installer, the menus of the phone apps, the answers and descriptions of the AI unless you ask in another language, and this documentation.
