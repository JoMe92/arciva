# interface-language Specification

## Purpose
Define in which languages the interface can be used, and how its texts are translated.

## Requirements

### Requirement: Choose the language
The settings SHALL let the user choose between the language of the device, English and German. The choice SHALL be kept on that device, and SHALL also count on the pages before the login.

#### Scenario: Choose German
- **WHEN** a user chooses German in the settings
- **THEN** the page is loaded again after all changes are saved, and its texts, dates and numbers are in German

#### Scenario: Language of the device
- **WHEN** nobody has chosen a language and the browser prefers German
- **THEN** the interface is in German

#### Scenario: Other language
- **WHEN** nobody has chosen a language and the browser prefers one that Arciva does not have
- **THEN** the interface is in English

### Requirement: Whole translation
Every text of the interface SHALL have a translation, also names for screen readers, titles of windows and messages of the server that are shown. Texts that users wrote MUST NOT be changed.

#### Scenario: New text
- **WHEN** a developer adds a text without a German translation
- **THEN** the automated tests fail and name it

#### Scenario: Unknown message
- **WHEN** a server sends a message that the interface does not know
- **THEN** it is shown as it is

#### Scenario: Connecting the phone to a server
- **WHEN** Android or iOS rejects a server address before login or in Settings because it is invalid, no server answers, Arciva is missing or the certificate is not trusted
- **THEN** the app keeps and focuses the address and describes the problem and next step below it in the chosen language
- **AND** the error is linked to the field until the address is edited or submitted again

#### Scenario: The phone cannot connect regardless of the address
- **WHEN** the app only works on this phone or changes still need saving before it can connect
- **THEN** the message appears in the chosen language above the buttons and the address stays valid

#### Scenario: Assistant
- **WHEN** the interface is in German and the assistant explains something
- **THEN** controls have the names they have on the page, and the control to press is highlighted

#### Scenario: Screen reader
- **WHEN** the interface is in German
- **THEN** the language of the page is announced as German, so that it is read with the right voice

#### Scenario: System prompts on a phone
- **WHEN** the operating system uses German for Arciva
- **THEN** native lock prompts, permission explanations and download messages are available in German, including before the web interface opens

### Requirement: One and many
Numbers in sentences SHALL be written like the language does it, with the right form for one and for many.

#### Scenario: One photo
- **WHEN** 1 photo and then 1,200 photos are chosen in German
- **THEN** the page says "1 Foto" and "1.200 Fotos"
