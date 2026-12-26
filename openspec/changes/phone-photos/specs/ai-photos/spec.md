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
Phone photos SHALL only be sent to the AI after the user has allowed it for them, apart from the AI functions for other photos. The user SHALL be able to leave out screenshots and documents. Then a photo SHALL wait until its kind is known. The consent SHALL be checked right before each photo is sent, also for the pictures that the assistant looks at. Phone photos SHALL wait behind all others, the newest first.

#### Scenario: Not asked yet
- **WHEN** the AI functions are on and the first backup of a phone starts
- **THEN** no phone photo is sent to the AI until the user has allowed it

#### Scenario: Screenshots left out
- **WHEN** a user allows it without screenshots and documents
- **THEN** a screenshot gets its kind, and no description and no suggestion

#### Scenario: Consent taken back
- **WHEN** a user takes the consent back while phone photos wait for the AI
- **THEN** none of them is sent any more

#### Scenario: The assistant looks
- **WHEN** the assistant in the chat wants to see a phone photo that the user has not allowed
- **THEN** it does not get the picture, and learns why
