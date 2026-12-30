# project-archive Specification

## Purpose
Finished projects move to an archive that is the same on every device, and project details changed on the start page are saved.

## Requirements

### Requirement: Archive on every device
The archive state of a project SHALL be stored on the server.

#### Scenario: Archive on the phone
- **WHEN** a user archives a project on the phone
- **THEN** the desktop shows it in the archive and not on the start page

#### Scenario: Earlier archive
- **WHEN** a browser still holds a list of archived projects from an earlier version
- **THEN** these projects are archived on the server

### Requirement: Reachable archive
The archive SHALL be reachable from the start page and SHALL have its own address.

#### Scenario: Back
- **WHEN** a user opens the archive from the start page and goes back
- **THEN** the start page is shown

#### Scenario: Every project is in the archive
- **WHEN** the start page has no active filters and every project the user has is archived
- **THEN** the page explains how to unarchive a project and links directly to the archive
- **AND** the option to undo the last archive action stays available for its usual duration

#### Scenario: Empty archive
- **WHEN** no project is archived
- **THEN** the page explains how to archive a project and does not offer to create one

### Requirement: Project details are saved
Name, client, description and tags of a project SHALL be saved when changed on the start page.

#### Scenario: Reload
- **WHEN** a user changes the name and tags of a project and reloads the page
- **THEN** the changes are still there

#### Scenario: Saving fails
- **WHEN** the server rejects a change
- **THEN** the user sees a message and the previous details

### Requirement: Filters only for projects
The list of projects and the archive SHALL offer a search and filters only if there are projects to filter or a filter is active. The search SHALL be visible without another step. The filters SHALL open above the page, a sheet on compact screens, and name the number of projects that are left.

#### Scenario: Empty archive
- **WHEN** a user opens an archive without projects
- **THEN** no search and no filters are offered

#### Scenario: Search by name
- **WHEN** a user types a part of a name on the start page and presses Enter
- **THEN** the first project that fits opens

#### Scenario: Active filter
- **WHEN** a user filters the projects by client and closes the filters
- **THEN** the client and the number of projects shown and of all projects are above the list, and one tap removes the filter

#### Scenario: No project matches
- **WHEN** the active search or filters leave no projects on the start page or in the archive
- **THEN** the result says that no projects match and offers "Clear filters" while the active criteria stay available above it
