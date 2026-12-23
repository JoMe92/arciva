# adaptive-layout Specification

## Purpose
Define when Arciva uses its compact or desktop layout and make sure every action stays reachable on phones, tablets and desktops.

## Requirements

### Requirement: Single layout decision
The application SHALL use the compact layout when the viewport is narrower than 1024 px or lower than 500 px, and the desktop layout otherwise, on every page.

#### Scenario: Phone in landscape
- **WHEN** the workspace is opened at 844x390
- **THEN** the compact layout is shown and the photo area takes at least half of the viewport width

#### Scenario: Rotation
- **WHEN** a phone is rotated while a photo is open
- **THEN** the same photo and panel stay open in the new orientation

### Requirement: No overlapping or clipped controls
Interactive controls MUST NOT overlap each other or extend beyond the viewport at any width from 360 px, except inside horizontally scrollable strips.

#### Scenario: Workspace header
- **WHEN** the workspace is opened at 360, 820, 1024, 1280 or 1440 px width
- **THEN** every header control is fully visible and can be clicked

### Requirement: Library on compact screens
The library SHALL show photos in the full width of a compact screen.

#### Scenario: Browse on a phone
- **WHEN** a user opens the library at 390 px width
- **THEN** photos use the full content width in at least three columns

#### Scenario: Choose a project or date on a phone
- **WHEN** a user switches the source to projects or dates at 390 px width
- **THEN** the source is chosen from a collapsible control

### Requirement: Project cards show photos
The project list SHALL provide preview images from the project's photos when none were selected as preview.

#### Scenario: Unrated project
- **WHEN** a project has processed photos but no chosen preview
- **THEN** its card shows one of those photos

### Requirement: Main navigation
Projects, library and archive SHALL be reachable from each other with one tap and SHALL mark the current page. Compact screens show this navigation at the bottom, or at the side if they are lower than 500 px. Wide screens show it in the header.

#### Scenario: From the library to the archive on a phone
- **WHEN** a user taps Archive in the library
- **THEN** the archive opens and is marked as the current page

#### Scenario: Phone in landscape
- **WHEN** the library is opened at 844×390
- **THEN** the navigation is at the left edge and photos use at least 60 % of the height

### Requirement: Project tiles
The start page and the archive SHALL show projects as tiles of equal cover height, with the number of photos and always in the same order and size, and with at least two tiles per row. A tap anywhere on a tile except its menu SHALL open the project.

#### Scenario: Start page on a phone
- **WHEN** a user with six projects opens the start page at 390×844
- **THEN** at least four projects are visible without scrolling

#### Scenario: Start page on a desktop
- **WHEN** a user with twelve projects opens the start page at 1440×900
- **THEN** at least ten projects are visible without scrolling

#### Scenario: Come back
- **WHEN** a user opens the start page again
- **THEN** every project is where it was before

#### Scenario: Project without photos
- **WHEN** a project has no photos
- **THEN** its tile is as high as the others and shows "0 photos"

### Requirement: Controls leave room for content
On screens lower than 500 px, controls above the content SHALL take one row, and the login form SHALL be fully visible.

#### Scenario: Library in landscape
- **WHEN** the library is opened at 844×390
- **THEN** source, search and filters are in one row

#### Scenario: Login in landscape
- **WHEN** the login page is opened at 844×390
- **THEN** both fields, "Log in" and "Create one" are visible without scrolling
