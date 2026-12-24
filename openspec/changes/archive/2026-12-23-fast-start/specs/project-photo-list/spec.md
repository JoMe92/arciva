## ADDED Requirements

### Requirement: Large projects open quickly
The first photos of a project SHALL be shown without waiting for the complete list. On a Raspberry Pi 5, the server SHALL create the complete list of 5,000 photos in less than half a second.

#### Scenario: Open a large project
- **WHEN** a user opens a project with 5,000 photos
- **THEN** the first photos are shown before the complete list has arrived

#### Scenario: Pairs and adjustments
- **WHEN** a project contains pairs of RAW and JPEG, turned photos and adjustments
- **THEN** the list names them like the answers for single photos do
