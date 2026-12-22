# mobile-photo-workflow Specification

## Purpose
Define how photos are browsed, opened, rated, selected and edited by touch.

## Requirements

### Requirement: Tap to open
In the compact grid a single tap on a photo SHALL open it in the detail view.

#### Scenario: Open a photo
- **WHEN** a user taps a photo outside select mode
- **THEN** that photo is shown in the detail view

### Requirement: Select mode
The compact grid SHALL offer a select mode for choosing several photos and exporting them.

#### Scenario: Select several photos
- **WHEN** a user activates select mode and taps three photos
- **THEN** three photos are selected, the count is shown, and export applies to those three

### Requirement: Gesture navigation
The compact detail view SHALL support swiping between photos, pinch to zoom, and double tap to toggle zoom.

#### Scenario: Swipe
- **WHEN** a user swipes left on an unzoomed photo
- **THEN** the next photo is shown

#### Scenario: Zoomed photo
- **WHEN** a photo is zoomed in and the user drags
- **THEN** the photo is panned and the current photo does not change

### Requirement: Touch culling
The compact detail view SHALL offer rating, pick, reject and color label with touch targets of at least 44 px height.

#### Scenario: Rate by touch
- **WHEN** a user taps the fourth star
- **THEN** the current photo is rated four stars

### Requirement: Mobile editing
Quick Fix SHALL be reachable from the compact navigation with the edited photo visible at the same time as the controls.

#### Scenario: Adjust exposure on a phone
- **WHEN** a user opens Edit at 390x844 and moves a slider
- **THEN** the photo above the controls shows the adjustment
