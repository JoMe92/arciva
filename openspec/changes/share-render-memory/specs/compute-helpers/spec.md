## ADDED Requirements

### Requirement: Share the render allowance across server processes
The server SHALL reserve at least half the available memory for other uses when sizing its render queues and caches together. It SHALL make a conservative division between the API and a separate queue worker. It SHALL expose process-local counts and byte estimates without recording account or photo identifiers.

#### Scenario: An API with a local queue
- **WHEN** a single process runs the server and its background jobs
- **THEN** its queue and caches can use the full render allowance

#### Scenario: A separate worker
- **WHEN** the server and its queue worker see the same memory limit
- **THEN** their combined allowances fit the same limit as the in-process queue and its caches

### Requirement: Respond to memory pressure
The server SHALL stop offering spare capacity and reduce simultaneous starts when the operating system reports memory pressure. It SHALL let running work finish, keep the ordering of waiting photos and restore capacity gradually after relief. Missing readings SHALL leave the fixed limits in force.

#### Scenario: A viewer leaves during a render
- **WHEN** a running native render outlives the caller
- **THEN** its memory and place stay reserved until the native work ends

#### Scenario: Lasting pressure
- **WHEN** the machine stays under pressure with a queue of zoom requests and exports
- **THEN** one photo at a time can still start and the waiting export gets a turn after at most three priority starts

#### Scenario: The machine recovers
- **WHEN** memory pressure has stayed low
- **THEN** the server allows additional photos in steps up to its original concurrency limit
