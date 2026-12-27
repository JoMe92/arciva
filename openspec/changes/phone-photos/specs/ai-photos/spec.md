## ADDED Requirements

### Requirement: Suggested deletions
For phone photos, the AI SHALL say whether the photo is worth keeping, with one reason of a fixed list. A photo that is not SHALL get a suggested reject, which SHALL look different from a reject of the user, SHALL NOT count as one in filters, and SHALL disappear once the user has rated, picked, rejected or kept the photo. Nothing SHALL be deleted or moved to the trash without the user. Photos with another origin SHALL NOT get such a suggestion, nor SHALL photos whose edits have not arrived yet. The assistant SHALL be able to say why a photo has one.

#### Scenario: Pocket shot
- **WHEN** a black, blurred photo of a phone is analysed
- **THEN** it shows a suggested X, and its details say why

#### Scenario: Photo of a camera
- **WHEN** a blurred photo from a memory card is analysed
- **THEN** it gets stars as before, and no suggested X

#### Scenario: Document
- **WHEN** a sharp photo of a contract is analysed
- **THEN** it is a document, and is not suggested for deletion

#### Scenario: Named person
- **WHEN** a weak photo shows a person the user has named
- **THEN** it is not suggested for deletion

#### Scenario: Somebody unknown
- **WHEN** the recognition of people is off and a weak photo shows a person
- **THEN** it is only suggested for deletion if it was taken by accident

#### Scenario: Without the AI functions
- **WHEN** the AI functions are off
- **THEN** no photo is suggested for deletion

### Requirement: Consent for phone photos
Phone photos SHALL only be sent to the AI after the user has allowed it for them, apart from the AI functions for other photos. The user SHALL be able to leave out screenshots and documents. Then a photo SHALL wait until its kind is known. The consent SHALL be checked right before each photo is sent, also for the pictures that the assistant looks at. A photo SHALL NOT be sent if it shows what is left out in another file: in one of the same shot, also in the trash, or in one it was merged from. This SHALL also hold after that file was deleted for good or got another date. Phone photos SHALL wait behind all others, the newest first.

#### Scenario: Not asked yet
- **WHEN** the AI functions are on and the first backup of a phone starts
- **THEN** no phone photo is sent to the AI until the user has allowed it

#### Scenario: Screenshots left out
- **WHEN** a user allows it without screenshots and documents
- **THEN** a screenshot gets its kind, and no description and no suggestion

#### Scenario: RAW file of a document
- **WHEN** the JPEG file of a shot is a document that is left out, and lies in the trash
- **THEN** the RAW file of the shot is not sent either
- **AND** this stays so after the JPEG file was deleted for good

#### Scenario: Other file not sorted yet
- **WHEN** a RAW file of a camera waits for the AI, and nobody knows yet what its JPEG file of the phone shows
- **THEN** it keeps its place in the queue, and other photos do not wait for it

#### Scenario: Project of another account
- **WHEN** a project moves to another account with its archive, but without the JPEG file of a shot, which is a document
- **THEN** the RAW file still knows this there, and only the answer of the new account counts

#### Scenario: Archive of an earlier version
- **WHEN** a user imports the archive of a project that was made before photos noted what they need
- **THEN** its photos without an origin are of unknown origin, and the AI does not see its photos of a phone without the consent for all of them, or before the user has said what they show

#### Scenario: Said before the deletion
- **WHEN** the user has said that a RAW file is a photo, and later deletes its JPEG file for good, which is a document
- **THEN** the RAW file is not sent before the user says it again

#### Scenario: Another account in another tab
- **WHEN** a page is still open for one account, another account logs in in another tab, and the user allows phone photos on the older page
- **THEN** the server refuses it, and nothing changes for either account

#### Scenario: Marked after the backup
- **WHEN** a restore replaces a server on which a photo was marked as from a phone or as a document after the backup was made
- **THEN** the photo keeps this mark

#### Scenario: Merged photo
- **WHEN** a user merges phone photos into a panorama and has not allowed phone photos for the AI
- **THEN** the panorama is not sent either

#### Scenario: Merged by an earlier version
- **WHEN** a photo was merged by an earlier version, one of its sources was deleted for good, and the account has or had photos of a phone
- **THEN** it is not sent before the user has said that it is not from a phone, or has allowed all photos of the phone

#### Scenario: Unknown after a restore
- **WHEN** a restored backup does not know a photo on the drive, and the account has or had photos of a phone
- **THEN** its origin is unknown, it is not sent, and its details say why
- **AND** the user can find all such photos and say for many at once where they come from, after which the AI looks at them as far as it is allowed

#### Scenario: Backup from before the phone
- **WHEN** a server is replaced by a backup that is older than its first photo of a phone, or than the last answer about the consent
- **THEN** photos that the backup does not know have an unknown origin, and the more careful of both answers counts

#### Scenario: Restore on a new computer
- **WHEN** a backup is restored where no earlier server with this account can be read, and there are photos on the drive that the backup does not know
- **THEN** their origin is unknown, also if the account has no trace of a phone, and the AI does not see them until the user has said that they are not from a phone, or has allowed them
- **AND** the restore says how many these are for each account, and where to find them

#### Scenario: Restore without a phone
- **WHEN** a restore replaces a server that knew the account, and the account never had photos of a phone
- **THEN** photos that the restored backup does not know go to the AI as before

#### Scenario: Consent taken back
- **WHEN** a user chooses a narrower answer in the settings while phone photos wait for the AI
- **THEN** it counts at once without another button, and none of the photos that it leaves out is sent any more

#### Scenario: The assistant looks
- **WHEN** the assistant in the chat wants to see a phone photo that the user has not allowed
- **THEN** it does not get the picture, and learns why
