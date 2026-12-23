## ADDED Requirements
### Requirement: Whole tasks
The assistant SHALL finish tasks for many photos on its own, such as sorting a library into projects by subject, and SHALL use the descriptions and scores photos have already instead of looking at each photo. Sorting more than 50 photos into several projects SHALL show the projects with their numbers of photos and wait for the user. While the chat is closed, its button SHALL show that the assistant works and that it has finished.

#### Scenario: Sort the library
- **WHEN** a user asks to sort 1,000 described photos by subject
- **THEN** the chat asks once with the planned projects, and every photo is in one of them after the user agrees

#### Scenario: Closed meanwhile
- **WHEN** a user closes the chat during a task and stays on another page
- **THEN** the button says when the task is finished, and the page does not change by itself

### Requirement: Help with the application
The assistant SHALL explain how Arciva works from a guide that belongs to the application, with the names of the controls as they are on the page. On request it SHALL lead to the page and highlight what to press, one control after the other. On phones the user SHALL decide when to leave the chat for that.

#### Scenario: Show me
- **WHEN** a user asks where to crop a photo and wants to see it
- **THEN** a photo is open, "Edit" is highlighted, and "Crop photo" after "Edit" was pressed

#### Scenario: Control renamed
- **WHEN** a control the guide names is renamed on the page
- **THEN** a test fails

### Requirement: Low use of the plan
Requests SHALL take little from the plan of the user: photos have short numbers instead of ids, up to 30 photos are looked at in one picture, a change of one photo returns the result, and one call works on all photos. The log SHALL have the usage of each answer.

#### Scenario: Brighter
- **WHEN** a user asks to make the open photo brighter
- **THEN** one call of a tool is enough to change and to judge it
