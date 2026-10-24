# Architecture

FlowPilot is a service that automates Google Flow interactions. Here is how it is organized.

## Components

- **src/cli**: The `flowpilot` command-line tool; talks to the service over the local HTTP API.
- **src/server**: Local HTTP API with bearer token authentication; also hosts the MCP server over stdio that calls the HTTP API.
- **src/core**: Service lifecycle, job store and serial queue, credit ledger and limits, config, paths, logger, the choice of a project by exact name or id, update check (compares the installed version with `package.json` on GitHub's `main` branch).
- **src/browser**: Chrome session management: sign-in in a plain Chrome window without remote debugging, then reopening the same profile with a debugging port and attaching over the Chrome DevTools Protocol. The window is off-screen, or with `showBrowser` an app window (the Flow page only) on the left half of the screen.
- **src/flow**: Everything that knows the Flow page: running a job, downloading results, creating, listing and deleting projects, listing and downloading media already in a project, creating, changing and listing characters, editing, extending and continuing videos, making and changing scenes; all DOM selectors live in `src/flow/selectors.ts`; self-test function.
- **src/i18n**: All user-facing strings, translated to English and Italian.

## Principles

- **Single owner**: Only the service touches Chrome; no concurrent access. Jobs, the media and character lists and the other commands that use Flow (`doctor`, models, self-test, balance, the project list and deletion) take turns on the page; while a job has it, those commands answer without touching it.
- **Serial execution**: Jobs run one at a time in a queue. The download of a media already in Flow, a character, the edit, extension or continuation of a video and the changes to a scene are jobs too, and the media and character lists wait for the running job.
- **Fail early**: Settings are verified, and the cost is told to the user, before submitting to Flow; FlowPilot has no credit limit of its own.
- **Centralized selectors**: All Flow page DOM selectors are in `src/flow/selectors.ts`, with a self-test to catch breaking changes.
- **Clear, translated errors**: All error messages are internationalized and user-facing.
- **Rich logging**: Logs are organized by day; a JSON summary is written next to every result.

## Data storage

Locations are platform-specific and never depend on the current working directory:

- **Config and token**: `%APPDATA%\FlowPilot` (Windows), `~/Library/Application Support/FlowPilot` (macOS), `~/.config/flowpilot` (Linux)
- **Chrome profile, jobs, logs, credit ledger**: `%LOCALAPPDATA%\FlowPilot` (Windows), `~/Library/Application Support/FlowPilot` (macOS), `~/.local/share/flowpilot` (Linux)
- **Results**: Configurable folder (default `Documents\FlowPilot` on Windows, `~/Documents/FlowPilot` on macOS/Linux)

## Architecture diagram

```
  CLI / HTTP clients / MCP clients
            |
         HTTP API
            |
        Service (queue)
            |
       Flow driver
            |
          Chrome
            |
       Google Flow
```
