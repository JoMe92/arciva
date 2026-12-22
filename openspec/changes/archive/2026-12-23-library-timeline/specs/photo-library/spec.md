## ADDED Requirements

### Requirement: Jump to a date
When a list sorted by date is much longer than the screen, the library SHALL show the month of the photos while scrolling, and SHALL offer a handle that leads to any position in the list.

#### Scenario: Old photo on a phone
- **WHEN** a user drags the handle to the end of a library with 5,000 photos
- **THEN** the oldest photos and their month are shown

#### Scenario: Photos at the destination
- **WHEN** a user drags the handle across half of the library within a second
- **THEN** only the photos at the destination are loaded and shown

#### Scenario: Few photos
- **WHEN** the photos fill less than three screens
- **THEN** there is no handle

#### Scenario: Keyboard
- **WHEN** the handle has the focus and a user presses End
- **THEN** the oldest photos are shown

#### Scenario: Older photos cannot be loaded
- **WHEN** the connection fails while older photos load
- **THEN** the loaded photos stay, a message offers to try again, and scrolling sends no more requests

### Requirement: Import day
Photos without a capture date SHALL be grouped and filtered by the day of their import in the time zone of the server.

#### Scenario: Import after midnight
- **WHEN** a photo without a capture date is imported at 00:10 local time
- **THEN** the date list shows it under this day
