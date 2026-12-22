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

### Requirement: Image Hub on compact screens
The Image Hub SHALL be reachable from the start page and SHALL show photos in the full width of a compact screen.

#### Scenario: Browse on a phone
- **WHEN** a user opens the Image Hub at 390 px width
- **THEN** the source is chosen from a collapsible control and photos use the full content width

### Requirement: Project cards show photos
The project list SHALL provide preview images from the project's photos when none were selected as preview.

#### Scenario: Unrated project
- **WHEN** a project has processed photos but no chosen preview
- **THEN** its card shows one of those photos
