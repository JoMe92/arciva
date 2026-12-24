## ADDED Requirements

### Requirement: Unlock with a subscription
The settings SHALL offer the AI functions to each account. They SHALL need Claude Code or Codex on the server, as configured there, and a sign-in the user completes in that program itself. Arciva SHALL NOT ask for, receive or store the credentials, and SHALL notice the sign-in without a reload. Nothing SHALL be sent before the user has switched the functions on, next to a note on who receives what.

#### Scenario: Not signed in
- **WHEN** a user opens the settings and has not signed in
- **THEN** the command for the sign-in is shown and can be copied

#### Scenario: Signed in
- **WHEN** the user has completed the sign-in while the settings are open
- **THEN** the functions can be switched on

#### Scenario: Two accounts
- **WHEN** one of two accounts signed in
- **THEN** the photos of the other account are not analyzed

### Requirement: Analyze imported photos
While the functions are on, each imported photo SHALL get an English description of what can be seen. The AI SHALL see the photo after the server has turned it upright by itself, and SHALL only turn photos the server left as they were. The description SHALL be written to the metadata of the file, or to the sidecar of a RAW file, and SHALL be found by the search. Imports SHALL NOT wait for the analysis.

#### Scenario: Import
- **WHEN** a sideways photo is imported
- **THEN** it can be opened at once, and is upright and described a little later without a reload

#### Scenario: Photos from before
- **WHEN** a user switches the functions on
- **THEN** older photos are only analyzed after the user asks for it

### Requirement: Suggested ratings
The AI SHALL only suggest ratings from 1 to 5 stars. A suggestion SHALL look different from a rating of the user, SHALL NOT be written to files and SHALL disappear once the user has rated, picked or rejected the photo. The user SHALL be able to take over the suggestions of one or many selected photos in one step, and to undo it. Existing ratings SHALL stay.

#### Scenario: Several photos
- **WHEN** a user selects three photos, one of them rated, and uses the AI ratings
- **THEN** two photos get the suggested rating and the rated one keeps its own

### Requirement: Suggested picks
A pick SHALL only be suggested for photos fit for a portfolio: with a high score, and among the best of all analyzed photos of the account. An import without a pick is fine. The library SHALL be able to show only these photos.

#### Scenario: Better photos arrive
- **WHEN** better photos are imported into a large library
- **THEN** photos that no longer belong to the best lose the suggestion, while picks of the user stay

### Requirement: Search by meaning
Library and projects SHALL find photos for a question in any language, by what the descriptions mean, with the best matches first. Other filters SHALL still count. It SHALL start when the user asks for it, and by itself when no photo has the typed words and a text service is configured. The user SHALL be able to return to the search for words. With a configured text service, only descriptions, dates, ratings and questions SHALL be sent there, never photos. Without it, or if it fails, the program of the user SHALL answer.

#### Scenario: Other language, other words
- **WHEN** a user searches by meaning for "Schmiererei an der Wand"
- **THEN** photos described as graffiti are found

#### Scenario: Words
- **WHEN** a user types "graffiti" and photos have that word
- **THEN** they are shown at once, and the search by meaning is offered

### Requirement: Work of the user stays
The analysis SHALL NOT replace a description that exists, and SHALL NOT turn a photo the user has turned or edited.

#### Scenario: Edited during the import
- **WHEN** a user edits a sideways photo before the analysis is done
- **THEN** the photo is not turned

### Requirement: The program is not available
Photos SHALL wait while the user is signed out, the limit of the plan is reached or the program gets no answer, and the settings SHALL say why. A photo that fails three times for another reason SHALL be given up until the user asks again.

#### Scenario: Limit of the plan
- **WHEN** the limit is reached during an import
- **THEN** the photos are imported, and analyzed once there are answers again

### Requirement: Operation by an agent
Developers SHALL be able to let Claude Code or Codex operate Arciva with tools to find, look at, adjust, turn, rate and arrange photos. The tools SHALL use the API with the rights of one account, SHALL NOT delete anything, and SHALL NOT be reachable from the application or the network.

#### Scenario: Brighter
- **WHEN** a developer asks the agent to make a photo brighter
- **THEN** the exposure of that photo in its project changes, and the original file does not
