## Why

All texts of Arciva are in English. Many people who would use it at home do not work in English, and there is no way to add a language: about 2,500 texts are spread over the components.

## What Changes

- The settings let the user choose the language of the interface: that of the device, English or German.
- All texts of the interface, also those that a screen reader reads, are written in the source as before, and pass through one function that looks up the translation.
- German is the first translation. A further language needs one folder with texts, and no change of the components.
- Dates, numbers and names of months follow the language, as they already follow English today.
- Messages of the server that the interface shows are translated there as well.
- A test names every text that lacks a translation, so none is forgotten later.

## Impact

- New capability: interface-language
- New: `frontend/src/shared/i18n.ts`, `frontend/src/locales/de/`
- Affected code: all components with text. The behaviour does not change, and without a choice of the user nothing looks different until all areas are translated
- No change of the database. The choice belongs to the device, like the theme

## Limits

- Emails, log files, the command line, the installer and the menus of the phone apps stay in English for now.
- The user guide stays in English.
- Texts that users write, and names such as "RAW", "Lightroom" or those of films, are not translated.
