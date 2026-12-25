## Texts are the keys

`t('Try again')` looks for the German text of "Try again", and shows the English one if there is none.

| | English text as the key | Names such as `photo.retry` |
| :--- | :--- | :--- |
| Reading the code | The text is where it is used | Needs a second file |
| Missing translation | Shows English | Shows the name |
| Tests that look for texts | Stay as they are | All have to change |
| Changed English text | The translation has to be updated, which the test says | Can become outdated without notice |

The same English word can need two German ones. Then a context tells them apart, which nobody sees: `t('Open', undefined, 'state')`, with the key `Open ¦ state`.

## No library

The interface needs few things: look up a text, put in a value, choose between one and many, and put an element into a sentence. `react-i18next` and similar packages bring many more, and 15 to 60 KB. The functions here are one small file.

- `t('Search {place}', { place })`
- `count(3, '{n} photo', '{n} photos')`, with `Intl.PluralRules`, so languages with more than two forms are possible
- `rich('Look under <0>Settings</0>.', <strong />)`, so that a translation can change the order of the words
- `fromServer(sentence)` for messages of the server, also those with a value in them. The server stays English, and one that is not known is shown as it is

## One moment for the language

The language is chosen before the application starts, and a change loads the page again. So texts in constants outside of components are translated as well, and no component needs a hook. Each translation is a file of its own, and the page only waits for the chosen one. The service worker stores the others in the background, like all pages.

The page is loaded again only after all changes are saved, like after an update.

## Files

`frontend/src/locales/de/` has one file for each area, such as `workspace.ts`. A test reads all sources, collects the texts, and compares them with these files: missing and unused ones fail. A second rule finds texts in components that do not pass through `t`.

## Order

One pull request for each area. Until the last one, German is offered as unfinished, and the language of the device is not used by itself. So nobody sees a mix without having asked for it.
