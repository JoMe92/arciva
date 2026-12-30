## ADDED Requirements

### Requirement: Compare personal and client ratings
A project SHALL allow an exact saved personal rating and an independent client rating of any rated value or exactly one, two, three, four or five stars. The comparison SHALL combine with the other project filters. The usual minimum rating filter SHALL continue to include visible AI suggestions.

#### Scenario: A disagreement
- **WHEN** a photo has five saved stars and visitors give it one and five stars
- **THEN** filtering for my five stars and a client's one star shows the photo once and identifies the one-star rating

#### Scenario: Suggested stars
- **WHEN** a photo has only a pending suggestion of five stars and a visitor gave it one
- **THEN** it matches the usual five-star minimum and fails the exact personal five-star comparison until the suggestion is accepted

#### Scenario: Only a visitor rating
- **WHEN** a visitor gives one star without choosing or commenting on the photo
- **THEN** the owner can find that photo under rated photos and see the rating in the project
- **AND** clearing the star removes this match without changing the owner's marks

### Requirement: Match the same person's feedback
All active client conditions SHALL hold for one visitor on the same numbered photo in one gallery. A user SHALL be able to limit the scope to a gallery and a visitor and combine a client rating, selection, visitor comment, marked place and completion status. Conditions on a comment SHALL hold on the same comment.

#### Scenario: Two people
- **WHEN** one visitor gives a photo one star and another marks an open request
- **THEN** the combination of one client star and an open marked comment excludes that photo even with all visitors in scope

#### Scenario: Same name
- **WHEN** two visitors have the same name or an earlier visitor used that name on an old link
- **THEN** the owner can distinguish the visits and filtering one never uses the other's feedback

#### Scenario: Two comments
- **WHEN** one person has an open text comment and a completed marked comment on the same photo
- **THEN** the photo is found by each of open requests and marked comments separately and is absent when both are required

#### Scenario: Two galleries
- **WHEN** a visitor rates a file in one gallery and a visitor with the same name and numeric ID marks it in another
- **THEN** the two pieces of feedback cannot satisfy a combined filter

#### Scenario: Stacked files
- **WHEN** only the JPEG of a pair meets every comparison condition
- **THEN** the pair appears once with the JPEG identified as the match
- **AND** a rating on the RAW alone cannot satisfy a comparison with a comment on the JPEG

### Requirement: Work on the matching request
The project SHALL show the matching visitor, gallery, stars and comments in the open photo. The owner SHALL be able to show the marked place while editing, see the remaining feedback and continue through the matches. Changes to a filter or completion status SHALL preserve work in progress.

#### Scenario: Last matching request
- **WHEN** the owner closes the last matching open request while editing
- **THEN** the count decreases after confirmation and the photo leaves the filtered grid
- **AND** the editor keeps the photo open until the user moves on, with a way to reopen the request

#### Scenario: Feedback cannot be updated
- **WHEN** a filtered view loses its connection
- **THEN** it marks the previous result as stale, preserves drafts and offers retry without reporting an empty result
