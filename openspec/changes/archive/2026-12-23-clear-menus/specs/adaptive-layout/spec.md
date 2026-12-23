## ADDED Requirements

### Requirement: Menus with usable entries
The menu of a project SHALL only have entries that can be used at the moment, in groups that are set apart. Every menu SHALL be usable with the arrow keys and close with Escape.

#### Scenario: Nothing selected
- **WHEN** a user opens the menu in the list of photos on a phone and no photo is selected
- **THEN** it has no entries for photos, such as turning or moving to the trash

#### Scenario: Photo open
- **WHEN** a user opens the menu while a photo is open
- **THEN** the entries for this photo are there

#### Scenario: Automatic corrections
- **WHEN** a user chooses "Auto" in the header on a wide screen
- **THEN** exposure, white balance and crop can be corrected one by one or together

### Requirement: Same names on every device
Changing a photo SHALL be called "Edit" and its data "Info" on every device.

#### Scenario: Computer
- **WHEN** a photo is open on a wide screen
- **THEN** the tabs beside it are "Info" and "Edit"
