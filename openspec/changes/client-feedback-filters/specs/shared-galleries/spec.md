## ADDED Requirements

### Requirement: In-app notice for client feedback
A new visitor comment, a submitted selection or a new or changed positive visitor rating SHALL mark the owner's gallery as having news. The application SHALL count galleries with news, including the relevant ones in an open project. Reading a filtered summary SHALL preserve the notice. Displaying the gallery feedback overview in the review or selection dialog SHALL acknowledge the displayed state independently of comment completion.

#### Scenario: Stars without a selection
- **WHEN** a visitor rates three photos in a hosted gallery without sending a selection and the owner's server receives the ratings
- **THEN** the owner sees one gallery with new feedback and can open its rated photos

#### Scenario: Repeated snapshot
- **WHEN** the owner acknowledges a gallery and a later synchronization contains the same ratings and no other new feedback
- **THEN** the gallery stays acknowledged and any open requests stay open

#### Scenario: Selection without ratings
- **WHEN** a selection request succeeds but the feedback overview fails to load
- **THEN** the notice for a new rating remains until the owner sees the overview

#### Scenario: Feedback arrives during review
- **WHEN** an acknowledgement of an older overview arrives after another visitor comment
- **THEN** the newer feedback stays marked as new

#### Scenario: Rating withdrawn
- **WHEN** the only change after acknowledgement is a visitor clearing their rating
- **THEN** the rating disappears from results and no new notice is raised

### Requirement: Review from an owned gallery
The owner SHALL be able to review feedback by visitor, rating, selection, comment, marked place and status in a gallery, and take this scope into a project containing the photos. The owner SHALL see separate ratings, the intended audience of an answer and the distinction between earlier and current visitors. Photo filters SHALL exclude messages to the gallery as a whole and the owner's replies.

#### Scenario: No project
- **WHEN** the owner shared photos from the library without any project
- **THEN** ratings and marked comments are available in the gallery without creating a project
- **AND** comparing personal stars requires a project

#### Scenario: From the gallery to a project
- **WHEN** the owner opens a matching comment in a project from a gallery
- **THEN** the same file, gallery, visitor and marked place are identified and returning restores the gallery view

#### Scenario: Another account
- **WHEN** another account requests any of these results or tries to acknowledge the gallery
- **THEN** the request reveals no gallery, visitor, photo, rating, comment or count and changes nothing
