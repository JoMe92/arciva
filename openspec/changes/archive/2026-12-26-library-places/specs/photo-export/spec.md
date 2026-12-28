## MODIFIED Requirements

### Requirement: Social media images of several photos
With several photos selected, a user SHALL be able to make an image for each photo in the same format, or one image with up to 9 of them. The interface SHALL NOT call this image a collage, because a collage is a draft that the user arranges. A border of 0 to 15 % SHALL be adjustable. Videos are left out.

#### Scenario: Series
- **WHEN** a user makes an image for each of 3 selected photos
- **THEN** 3 files with the same aspect ratio are made, numbered in the order of the photos

#### Scenario: All in one image
- **WHEN** a user puts 5 photos into one image
- **THEN** the photos are complete, in rows that leave them as large as possible, and do not overlap

#### Scenario: One image without gaps
- **WHEN** a user chooses to fill the space
- **THEN** each photo fills its place, and its edges may be cut off
