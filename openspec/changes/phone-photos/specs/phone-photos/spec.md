## ADDED Requirements

### Requirement: Origin of a photo
Each photo that the backup of the app sends from the gallery of a phone SHALL be marked as a phone photo. Photos from memory cards, drives, other apps, files picked by hand and pictures that Arciva itself saved on the phone SHALL NOT be marked. The mark SHALL be shown on the photo, SHALL be found by the search, and SHALL NOT be written into files or exports. A user SHALL be able to set and remove it.

#### Scenario: Backup
- **WHEN** the backup sends a photo of the camera album
- **THEN** the photo is shown with the sign of a phone, in the library and in its project

#### Scenario: Card copied to the phone
- **WHEN** photos of a memory card were copied to the phone and are sent later
- **THEN** they are not marked

#### Scenario: File from a computer
- **WHEN** a file that was imported from a computer is also in the gallery of the phone
- **THEN** its origin stays as it was

#### Scenario: Backed up by an earlier version
- **WHEN** the app is updated after it has backed up photos
- **THEN** these photos are marked without being sent again

#### Scenario: Two accounts
- **WHEN** two accounts have the same file, and one of them got it from a phone
- **THEN** only the photo of that account is marked

### Requirement: Kinds of phone photos
Phone photos SHALL be sorted into photo, screenshot, document, note and received picture, on the server. Rules and the model SHALL do that without sending the photos anywhere. Only with the AI functions and the consent for phone photos SHALL the AI set or correct the kind. A user SHALL be able to change the kind, and nothing SHALL change it back by itself. Undo SHALL bring back what the AI or the user had said before.

#### Scenario: Screenshot
- **WHEN** the backup sends a file of the album "Screenshots"
- **THEN** it is a screenshot at once

#### Scenario: Corrected
- **WHEN** a user changes a document into a photo, and the photo is analysed again
- **THEN** it stays a photo

#### Scenario: Document on the screen
- **WHEN** a screenshot shows a letter
- **THEN** it stays a screenshot

#### Scenario: Without screenshots and documents
- **WHEN** a user filters the library by "Without screenshots and documents"
- **THEN** it leaves out the screenshots and documents of the phone, and shows all other photos, also those without a kind

#### Scenario: Photos from before
- **WHEN** an account has phone photos from before there were kinds
- **THEN** the settings name their number and offer to sort them, and nothing happens until the user asks for it

### Requirement: Sort out
The library SHALL offer a view that lists the suggested deletions and the kinds of phone photos with their number and size. From there, a user SHALL be able to move a whole group or parts of it to the trash, and to keep photos. Kept photos SHALL NOT be suggested again.

#### Scenario: Old screenshots
- **WHEN** a user opens the screenshots older than a year, selects all and moves them to the trash
- **THEN** they are in the trash, a message offers "Undo", and the view shows the space that was gained

#### Scenario: Kept
- **WHEN** a user keeps a photo that was suggested for deletion
- **THEN** it has no suggestion, also after it is analysed again

#### Scenario: Next backup
- **WHEN** photos were deleted for good and are still on the phone
- **THEN** the backup does not send them again
