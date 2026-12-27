## MODIFIED Requirements
### Requirement: Room for the chat
While the chat is open, it and the page SHALL share the screen: nothing of the page SHALL lie under the chat, and the chat SHALL NOT fill the whole screen. On screens from 1024 px width and 500 px height, the chat SHALL be beside the page, and users SHALL be able to set its width freely, with the mouse, a finger or the keyboard, from 320 px up to half of the screen. A button SHALL give the chat and the page half of the screen each, and SHALL give the chat the width from before when it is pressed again. The device SHALL keep the chosen width, and whether each has a half. On smaller screens, the page SHALL be above the chat, each with half of the height, and beside it on screens lower than 500 px. The navigation and the bars of the page SHALL stay in reach there.

#### Scenario: Half of the screen
- **WHEN** a user drags the edge of the chat to the middle of a screen of 1440 px width or further
- **THEN** the chat is 720 px wide, and the page is fully usable in the other half

#### Scenario: Button for the half
- **WHEN** a user with a chat of 400 px presses "Half of the screen" on a screen of 1440 px width, and presses it again later
- **THEN** the chat and the page are 720 px wide each, and afterwards the chat is 400 px wide again

#### Scenario: Come back
- **WHEN** a user has made the chat wider, or has given it half of the screen, and opens Arciva again
- **THEN** the chat has the chosen width, but at most half of the window

#### Scenario: Wide chat beside an open project
- **WHEN** the chat leaves less than 360 px for the photo between the side panels
- **THEN** side panels are set aside or made narrower, one of them can still be opened, and they are as before when there is room again

#### Scenario: Header beside a wide chat
- **WHEN** the chat takes half of a screen of 1280 px width
- **THEN** the header of the page shows icons instead of names, or has the actions in its menu, and nothing overlaps or lies under the chat

#### Scenario: Small desktop
- **WHEN** a user opens the chat on a screen of 1024 px width
- **THEN** the page is in the room beside the chat, and no part of it lies under the chat

#### Scenario: Phone
- **WHEN** a user opens the chat in the library on a phone
- **THEN** the library has the upper half of the screen with its navigation at its lower edge, and the chat has the lower half

#### Scenario: No full screen
- **WHEN** a user looks for a way to fill the screen with the chat
- **THEN** there is none, and Escape closes the chat
