# project-photo-list Specification

## Purpose
Find a photo quickly in a project of any size: by search, order and date, without losing the photo that is open.

## Requirements

### Requirement: Find photos in a project
A project SHALL offer a search and a choice of camera and lens, which follow the rules of the library and combine with the other filters.

#### Scenario: Search
- **WHEN** a user searches a project for "fujifilm may 2024"
- **THEN** only photos of this project taken with a Fujifilm camera in May 2024 are shown

#### Scenario: Number of photos
- **WHEN** a user changes filters
- **THEN** a button in the filters names the number of matching photos and leads to them

#### Scenario: Pair of RAW and JPEG
- **WHEN** one photo of a stacked pair matches
- **THEN** the pair is shown

#### Scenario: Search fails
- **WHEN** the server cannot be reached
- **THEN** the filters say that the search is not applied

### Requirement: Order of photos
A project SHALL show its photos in one of these orders: newest first, oldest first, last added first, by name. Without a capture date, the import date counts.

#### Scenario: First visit
- **WHEN** a user opens a project
- **THEN** the newest photos come first

#### Scenario: Next visit
- **WHEN** a user has chosen another order and opens a project later
- **THEN** the order is the chosen one

#### Scenario: Large project
- **WHEN** a user changes the order of a project with 5,000 photos
- **THEN** only the order is loaded, not the photos again

#### Scenario: Order not available
- **WHEN** the server cannot be reached
- **THEN** the photos keep their order and the filters say so

### Requirement: Jump to a date in a project
A long list of photos sorted by date SHALL have the same handle as the library.

#### Scenario: Old photo on a phone
- **WHEN** a user drags the handle to the end of a project with 5,000 photos
- **THEN** the oldest photos and their month are shown, and photos passed are not loaded

### Requirement: The open photo stays
The open photo SHALL stay open when the list changes and still contains it.

#### Scenario: Filter with an open photo
- **WHEN** a photo is open and a filter removes photos before it
- **THEN** the same photo is open

### Requirement: Large projects open quickly
The first photos of a project SHALL be shown without waiting for the complete list. On a Raspberry Pi 5, the server SHALL create the complete list of 5,000 photos in less than half a second.

#### Scenario: Open a large project
- **WHEN** a user opens a project with 5,000 photos
- **THEN** the first photos are shown before the complete list has arrived

#### Scenario: Changes
- **WHEN** photos of an open project are imported, developed or analyzed
- **THEN** only these photos are loaded, and a rating given meanwhile is not taken back

#### Scenario: Pairs and adjustments
- **WHEN** a project contains pairs of RAW and JPEG, turned photos and adjustments
- **THEN** the list names them like the answers for single photos do
