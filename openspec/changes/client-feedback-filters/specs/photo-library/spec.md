## ADDED Requirements

### Requirement: Filter library photos by client feedback
The server-backed library SHALL apply the same visitor, rating, selection and comment conditions as the project before pagination and counts. A comparison with a saved personal rating SHALL identify one project and use that project's rating on the matched file. Without a personal criterion, photos with no project SHALL also be eligible.

#### Scenario: Later page
- **WHEN** only a photo beyond the first unfiltered page has a one-star client rating and an open mark from the same visitor
- **THEN** the filtered first page contains that photo and the total is one

#### Scenario: Different project ratings
- **WHEN** the owner gave a photo five stars in Portfolio and two in Delivery and a visitor gave it one
- **THEN** an exact five-to-one comparison finds it in Portfolio and excludes it in Delivery
- **AND** the active filter names the comparison project

### Requirement: Save the feedback criteria
A smart album SHALL retain the chosen feedback conditions and account-scoped references and evaluate them again when opened. An unavailable scope SHALL be explained without silently broadening results.

#### Scenario: Finished work
- **WHEN** the owner finishes a photo's last marked request and reopens an album limited to open marked requests
- **THEN** the photo is absent unless another comment satisfies the complete filter

#### Scenario: Gallery no longer available
- **WHEN** a saved album names a gallery that has since been deleted
- **THEN** it offers to change the filter and shows no other gallery's feedback in its place
