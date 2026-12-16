# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.1.8] - 2026-12-16

### Added

- Thinking-level selection for image models that offer it (e.g. Nano Banana 3): `--thinking low|medium|high` on `flowpilot image`, `thinking` in `JobRequest` / `POST /jobs` and the MCP `generate_image` tool, verified in Flow's settings popover after selection

## [0.1.7] - 2026-12-16

### Fixed

- `flowpilot projects`, `GET /projects` and `list_projects` listed no projects, and jobs, `--new-project`, `delete-project` and `selftest` could not open or create a project, since Flow's home page opens on its new _Quick Flows_ tab, which hides _New project_ and the projects. FlowPilot now switches to the _Projects_ tab

### Security

- Locked dependencies updated to versions without known vulnerabilities

## [0.1.6] - 2026-12-12

### Added

- `flowpilot login --wait` waits until the sign-in window is closed, then checks the sign-in and prints the result (`signedIn` with `--json`), exiting with code 1 without the sign-in, so a program running the sign-in knows when it is done
- `flowpilot retry <id>`, `POST /jobs/:id/retry` and the MCP tool `retry_job` queue a failed job again as a new job with the same request (`retryOf` names the failed one); it spends the credits again, like a new job
- A job records what it really spent (`spent`), from the Flow balance before and after it, when both are known; the monthly spending counts it instead of Flow's estimate, and `flowpilot credits` and `GET /credits` also show the estimates alone (`monthEstimate`)
- `--rename-in-flow` and `renameInFlow` rename each result in Flow to `<project>-<file>`; a rename that fails leaves the file downloaded and is reported in `note`
- Flow characters: `flowpilot character <name>`, `POST /characters` and the MCP tools `create_character` and `update_character` create a character from a description, an image file or an image of the project, or change an existing one: the portrait, the body, _Character info_ and the voice, from Flow's list or a custom voice made from it. The job downloads the portrait and the body and saves the character. `flowpilot characters`, `GET /characters` and `list_characters` list the characters of a project
- `--character-project` and `characterProject` take the characters of a job from another project
- Videos already in Flow can be edited, extended and continued, by id: `flowpilot edit`, `POST /media/edit` and `edit_video` change a video, generated or uploaded, or a segment of at most 10 s of it (`--from`, `--to`), with Omni 1.1 Flash, as Flow's help describes it, and download the new video with the cost Flow shows; `flowpilot extend`, `POST /media/extend` and `extend_video` add an 8 s Veo 3.1 Lite clip after a Veo video, making a scene, or after the last clip of a scene, with the cost Flow shows; `flowpilot continue`, `POST /media/continue` and `continue_video` start a new video from the last frame of one
- Scenes: `flowpilot add-clip`, `POST /media/add-clip` and `add_clip` add a video of the project or a file to a video, making a scene, or to a scene, after a given clip; `flowpilot scene-new`, `POST /scenes` and `create_scene` make a scene of one video; `flowpilot scene`, `PATCH /scenes/:id` and `edit_scene` trim, move and remove clips, rename a scene and set its ratio. A scene is downloaded only when asked (`--download`), or by id with `download_media`; jobs report their scene in `sceneId`
- Before any job that spends credits, the CLI tells the cost, from the models Flow lists, and asks (`--yes` without a terminal); the MCP tools tell the assistant to do the same
- An edit can attach up to 3 images already in the project as ingredients, by name or media id (`--ingredient`, `ingredients`), and can follow the previous edit from the newest turn of the video's edit history (`--follow-up`, `followUp`), without a segment

### Removed

- The per-job and monthly credit limits (`maxCreditsPerJob`, `monthlyCreditLimit`, `--max-credits`, `--confirm`, the `maxCredits` and `confirm` fields of `POST /jobs`): the Google Flow balance is the only cap

### Changed

- With `showBrowser` on, the automation window is a Chrome app window: the Flow page only, without tabs, address bar or side bar
- Without `upscale`, when Flow never delivers the best quality within 3 minutes, the original is downloaded instead and the job says so in `note`; a quality asked for that Flow does not deliver within 3 minutes fails with `download_timeout` instead of `internal`
- An edit downloads the new video only when asked (`--download`, `download`); the job always reports its `mediaId`
- The documentation and the help of `--end-frame` say that Flow accepts an end frame only together with a start frame

### Fixed

- The media list failed when the first tile of the project was a character, which opens its editor instead of the viewer
- Jobs with an ingredient or a start or end frame failed with `references_not_attached` although Flow had attached the image: Flow now shows attached images differently, and FlowPilot did not count them
- An upload that Flow took more than 30 seconds to finish failed with `references_not_attached` ("Flow did not accept the uploaded file") although the file reached Flow: the job now waits as long as Flow shows the upload in progress, for at most 3 minutes
- Choosing an image as an ingredient or a frame, already in the project or just uploaded, could fail with an internal error (`locator.click: Timeout` on _Add to prompt_): Flow attaches the image and closes its panel by itself, and the job clicked the button while the panel was closing
- Models Flow marks as retiring ("Leaving Dec 5": Veo 3.1 - Fast, Veo 3.1 - Quality, Omni 1.1 Flash) could not be chosen by name: the note is read apart from the name, so `models` lists them without it, and a job asking for them by that name works
- Every job and `models` failed with `settings_not_open` since Flow renamed its Agent mode switch to _Flow Agent_: FlowPilot did not find it, left Agent mode on, and Flow hid the settings
- In image mode the model menu did not open (`model_menu_not_open`), since Flow added an _Aspect ratio_ menu next to it; the ratio of an image is now chosen from that menu
- `--duration` failed with `option_not_available` ("Available: none") on models without duration chips: Veo 3.1 - Lite, which has a single length, and Omni 1.2 Flash, which sets its length with a slider from 3 to 10 seconds. Both work now, a length the model does not have fails naming the ones it has, and `models` lists the lengths and costs of the slider
- A video that Flow fails to generate ("Sorry, this video failed to generate.", inside its tile) ends the job with `generation_failed` instead of waiting until `generation_timeout`

## [0.1.5] - 2026-10-23

### Added

- A job can start a new Flow project, named or with the name Flow gives it: `--new-project [name]` on the command line, `newProject` in the HTTP API and the MCP server. In a terminal, a job with neither `--project` nor `--new-project` asks whether to continue the most recent project or start a new one; without a terminal it continues the most recent one, as before. The MCP tools tell the assistant to ask the user
- The Flow projects can be listed, most recent first: `flowpilot projects`, `GET /projects`, `list_projects`
- A Flow project can be deleted, by its exact name or its id: `flowpilot delete-project`, `DELETE /projects/:project`, `delete_project`. It always asks for confirmation: the CLI asks in the terminal (`--yes` without one), the HTTP API wants `confirm: true`, the MCP tool tells the assistant to ask the user
- Media already in a Flow project can be listed and downloaded again without generating anything (no credits on Google AI Pro, upscale included; other plans not checked): `GET /media` and `POST /media/download` in the HTTP API, `list_media` and `download_media` in the MCP server. The download is a job in the queue; the list waits for a running job and says so (`queued`). The file is saved as `<project>-media-<id>`
- An image job that fails after finding its results in Flow (for example while downloading them) lists their ids in the error, so they can be downloaded instead of generated again
- `upscale` accepts `original`, to ask for the file as generated

### Changed

- Without `upscale`, results are downloaded at the best quality the user's Flow plan offers: 4K when the plan has it, else the 1080p/2K upscale, otherwise the original. A quality asked for that Flow does not offer fails the job instead of downloading another one
- Results are downloaded from Flow's viewer, with its _Download media_ button
- With `showBrowser` on, the automation window opens on the left half of the screen, at full height, so you can watch FlowPilot work beside your other windows

### Fixed

- In a project with many media, a job could save an older result of the project instead of its own: Flow draws only part of the grid and draws other older results while the job waits, and the job took the first one it had not seen before. Now only the top of the grid counts, where Flow shows the newest results
- When Flow's home shows "Error loading projects", FlowPilot reloads it instead of reading an empty grid, which made a job without a project create a new one, and fails with `projects_unavailable` if the error stays
- Downloading an upscaled result works: Flow ignores a mouse click on the upscaled items of its quality menu, so the item is now selected from the keyboard. A quality Flow shows disabled is treated like one that needs a plan upgrade, instead of being picked and never arriving
- A download counts only when the file is on disk and not empty; otherwise the job fails with `download_failed` instead of reporting a file that is not there
- A project asked for by its exact name is found: the name read from Flow's project card included the text of the card's edit and delete icons, so only a partial match could work
- The CLI no longer waits forever for a service that does not answer: every request to the local API has a timeout (60 seconds for the plain requests, 300 for the ones that drive the browser and for the file downloads), and a service that stays silent ends the command with a `service_timeout` error instead of hanging
- The CLI starts the service from the build output (`dist/server/main.js`) whichever directory the CLI runs from: run from the sources it looked for `src/server/main.js`, and the service died with `Cannot find module` instead of starting. A missing build now says what to run
- `doctor` compares each configured default model with the models of its own mode, video or image, whichever mode Flow's composer is in
- `config get <key>` prints an empty line (`null` with `--json`) for a known key that is not set, and fails with `config_unknown_key` only for a key that does not exist
- `doctor`, `models` and `selftest` never touch the Flow page while a job is using it: `doctor` answers without the model check and says so, `models` returns the list already read, `selftest` and a `models` with nothing read yet fail with `job_running` (HTTP 409). A job asked for while one of them reads Flow waits for it

## [0.1.4] - 2026-10-17

### Changed

- FlowPilot is installed from a cloned repository (`git clone`, `npm install`, `npm run build`, `npm link`) instead of `npm install -g Rocco3D/FlowPilot`. npm 12 refuses packages fetched from git by default (`EALLOWGIT`), and npm 10 on Windows installed the package without its compiled files, so the old command left a `flowpilot` that did not start
- The update message of `doctor` says to run `git pull`, `npm install` and `npm run build` in the FlowPilot folder
- The `prepare` script is gone: npm 12 blocks it, and the build is now an explicit step of installing and updating

## [0.1.3] - 2026-10-16

### Added

- A configured default model that Flow no longer offers is replaced by the next version of the same name (`Nano Banana 2` to `Nano Banana 2.1`). The job result says so (`note`), the configuration is updated once and both steps are logged. A model asked for explicitly with `--model` is never replaced, and nothing is guessed when Flow does not offer the same family in a higher version
- `doctor` reports the configured default models that Flow no longer offers, with the successor that will be used, before any job fails on them
- The MCP tools `get_config` and `set_config`, so an assistant can read the configuration and change the default models, the outputs per job and the language. The credit limits are deliberately not writable from a tool call: a tool that could raise `maxCreditsPerJob` would be a way to spend without asking
- Every finished job reports the model it really ran with (`modelUsed`), which differs from the requested model when a retired configured model was replaced, so a client does not have to read it out of the note
- `--confirm` is a real flag on `video` and `image`, and it is what the credit limit messages tell you to use
- Results are matched to the job by their stable media id, so a job never picks up results left in the project by an earlier one

### Changed

- `--max-credits` can only lower the configured per-job limit, never raise it
- `defaultVideoModel`, `defaultImageModel`, `outputs` and `locale` are read as documented; the first three were documented but read by nothing
- The session status says when Chrome was already open on the profile and FlowPilot restarted it, instead of the user seeing a window disappear for no reason
- The MCP tools `generate_video` and `generate_image` no longer accept `confirm`, so an assistant cannot let a job exceed the credit limits on its own; `--confirm` and the HTTP API still can
- The MCP tools start the service again when they find it stopped, accept calls without arguments, and wait at most 45 seconds for a job before reporting it as still running

### Fixed

- The local HTTP API rejects requests whose `Host` is not the service port, so a page in the browser can no longer reach it
- The six HTTP errors answered with the name of the translation key instead of a sentence
- A Chrome opened by the user on the FlowPilot profile was invisible to FlowPilot: it is now found, closed and reopened with a debugging connection, instead of the launch landing in a tab of the running window and leaving no debugging port

## [0.1.2] - 2026-10-06

### Added

- `flowpilot credits`, the `get_credits` MCP tool and `GET /credits` show the real Google Flow credit balance, read from Flow's account panel (`flowBalance`)
- Every finished job reports the Google Flow balance left after the generation (`balance`)

## [0.1.1] - 2026-10-06

### Added

- `flowpilot doctor` and the `doctor` MCP tool tell the user when a newer FlowPilot version is available on GitHub

### Fixed

- Jobs, `flowpilot models` and `flowpilot selftest` no longer stop with `settings_not_open` when Flow's Agent chat panel is open: FlowPilot closes the panel first

### Changed

- Docs: Nano Banana 2.1 replaces Nano Banana 2, which Flow no longer offers
- Docs: the HTTP API examples match the real responses

## [0.1.0]

### Added

- CLI tool (`flowpilot` command) for image and video generation
- Background service with local HTTP API (127.0.0.1:47820, token-authenticated)
- Serial job queue (one Flow session, jobs run one at a time in queue)
- Credit guard with per-job limit (default 20) and monthly limit (default 1000)
- Job management: list, view, cancel operations
- Configuration system (`flowpilot config get/set`)
- Self-test to verify setup without spending credits
- Model discovery (`flowpilot models` reads live list from Flow)
- Reference files support (start frame, end frame, ingredients, characters)
- Reference and upload rights confirmation
- English and Italian localization (auto-detect or configurable)
- Logging system with daily log rotation and JSON job summaries
- MCP server for AI assistants (Claude Code, Codex, Cursor, etc.)
- Service lifecycle management (start, stop, status, idle shutdown)
