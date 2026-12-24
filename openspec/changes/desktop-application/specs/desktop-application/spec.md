## ADDED Requirements

### Requirement: One program
Arciva SHALL run as one program on Windows, Linux (x64 and ARM64) and macOS, without other services.

#### Scenario: First start
- **WHEN** a user starts the program on a computer without Docker and Redis
- **THEN** a window shows Arciva, and imported photos are processed

#### Scenario: Ended during an import
- **WHEN** the program ends while photos wait to be processed
- **THEN** it processes them after the next start

#### Scenario: Started twice
- **WHEN** the program runs and is started again
- **THEN** the second window shows the same library

### Requirement: Without a screen
The program SHALL run as a server for browsers on a computer without a screen.

#### Scenario: Server
- **WHEN** `arciva serve` is started
- **THEN** browsers on this computer can open Arciva, and with `--host` also others

### Requirement: Other devices
The owner SHALL be able to open the library of the window to the own devices with Tailscale or to the home network, and to close it again. See [app-delivery](../../../../specs/app-delivery/spec.md).

#### Scenario: Phone
- **WHEN** a user turns on network access
- **THEN** the settings show an address, at which a phone can log in to the same library

#### Scenario: Not opened
- **WHEN** network access is off
- **THEN** only this computer reaches Arciva

#### Scenario: Port in use
- **WHEN** another program uses the port
- **THEN** a message says so, and Arciva stays closed to the network
