## ADDED Requirements

### Requirement: Stay logged in
A device SHALL stay logged in as long as it is used at least every 90 days.

#### Scenario: Used every week
- **WHEN** a device opens the application every week
- **THEN** it never has to log in again

### Requirement: Fluent log in
The log in page SHALL accept what a password manager fills in, SHALL be able to show the password, and SHALL be ready for the next attempt after a wrong password.

#### Scenario: Password manager
- **WHEN** a password manager fills the fields without an input event
- **THEN** the button logs in
