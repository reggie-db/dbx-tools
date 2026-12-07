# Spec Delta

## ADDED Requirements

### Requirement: Watched backend remains bound to development lifecycle

`dev:watch` SHALL run its backend in the supervisor's process group by default. It SHALL retain bounded process-tree shutdown on restart and normal exit, without requiring the backend to be Bun or to opt into runtime-specific orphan handling.

#### Scenario: Normal source restart

- **WHEN** a watched backend source changes
- **THEN** the old backend and its descendant process tree stop before the replacement starts
- **AND** a healthy companion service remains running

#### Scenario: Launcher process group terminated

- **WHEN** the development launcher's process group is terminated without allowing watcher cleanup
- **THEN** its attached backend no longer serves the previous port

#### Scenario: Bun runtime available

- **WHEN** the backend is launched by Bun with an optional parent-loss guard
- **THEN** loss of only its direct parent can stop the backend without changing the requirements for Node or Python commands
