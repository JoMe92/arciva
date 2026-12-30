# photo-merge Specification

## Purpose
Several photos of a project become one: exposures of one scene, or the parts of a panorama.

## Requirements

### Requirement: Merge to HDR
A user SHALL be able to merge 2 to 9 photos of one scene with different exposures. The system SHALL align photos taken by hand, SHALL keep details of the bright and the dark parts, and SHALL take things that moved from only one exposure.

#### Scenario: Bracketed exposures
- **WHEN** a user merges a dark, a normal and a bright photo of the same scene
- **THEN** the result shows details in the window as well as in the dark room

### Requirement: Merge to panorama
A user SHALL be able to merge 2 to 20 photos that overlap, in any order. The system SHALL choose the shape of the picture itself unless the user chooses flat, cylinder or sphere. It SHALL balance the brightness, and SHALL cut off uneven edges.

#### Scenario: Overlapping photos
- **WHEN** a user merges three photos that overlap from left to right
- **THEN** the result is one wide photo without visible seams

### Requirement: Preview
The system SHALL show a small picture of the result before the photo is made, and SHALL NOT save anything for it. For both HDR and panoramas, the dialog SHALL enable merging only once it can display the preview from the latest request. If the preview cannot be made or displayed, the dialog SHALL offer to retry it with the same photos and choices. If a photo does not fit to the others, the message SHALL name it.

#### Scenario: Return to the previous shape
- **GIVEN** the dialog shows a panorama with Automatic selected
- **WHEN** the user chooses Flat and returns to Automatic before the flat preview arrives
- **THEN** the dialog shows progress and blocks merging until the new Automatic preview is visible
- **AND** a late picture or error for Flat does not change the dialog

#### Scenario: Retry a preview
- **WHEN** an HDR or panorama preview fails and the user chooses Try again
- **THEN** the dialog requests another preview without creating a photo
- **AND** the photos, panorama shape and choice of stacking stay as they were

#### Scenario: A photo of something else
- **WHEN** a user selects two parts of a panorama and a photo of something else
- **THEN** the dialog names the photo that does not fit, and nothing can be merged

### Requirement: The new photo
The result SHALL be a new JPEG of at most 50 megapixels in the same project, made in the background. The photos it is made from SHALL stay unchanged. RAW photos SHALL be developed first, and edits SHALL NOT be applied. The result SHALL take the capture date, texts, camera and place of the first photo, but not its exposure.

#### Scenario: Next to the others
- **WHEN** a user merges photos
- **THEN** the new photo appears next to them, first as being processed

#### Scenario: On a stack
- **WHEN** a user also chooses to stack the photos
- **THEN** the grid shows only the new photo, with the others below it

#### Scenario: A photo is gone
- **WHEN** a photo is deleted for good before the result is made
- **THEN** the new photo shows an error instead of a wrong picture

### Requirement: Only own photos
The system SHALL merge only photos of a project of the user.

#### Scenario: Project of another account
- **WHEN** a user asks to merge photos in a project of another account
- **THEN** the system answers that the project does not exist
