# FlowPilot Local HTTP API

The local HTTP API allows programmatic access to FlowPilot's job submission and management features.

## Base URL

All requests are made to `http://127.0.0.1:47820`. The port is configurable via:

```
flowpilot config set port <n>
```

The API is reachable only from the local machine (localhost).

## Authentication

All endpoints except `GET /health` require authentication via the `Authorization` header:

```
Authorization: Bearer <token>
```

The token is automatically created on first startup and stored at:

- **Windows**: `%APPDATA%\FlowPilot\token`
- **macOS**: `~/Library/Application Support/FlowPilot/token`
- **Linux**: `~/.config/flowpilot/token`

Missing or invalid tokens return HTTP 401.

Every request must also carry a `Host` header pointing at the service itself, that is `127.0.0.1:<port>` or `localhost:<port>`, where `<port>` is the port the service is listening on (see Base URL). This check runs before routing and before the token check, so a request aimed at some other `Host` is refused with HTTP 403 and error code `bad_host`, even on `GET /health` and even without a token.

## Response Format

All responses are JSON. Error responses use this format:

```json
{
  "error": {
    "code": "...",
    "message": "..."
  }
}
```

### Status Codes

- **201**: Created (successful `POST /jobs`, `POST /jobs/:id/retry`, `POST /media/download`, `POST /media/edit`, `POST /media/extend`, `POST /media/continue`, `POST /media/add-clip`, `POST /scenes` or `PATCH /scenes/:id`)
- **400**: Bad request (bad_request, config errors)
- **401**: Unauthorized (missing or invalid token)
- **403**: Forbidden (bad_host: the `Host` header does not match the service address)
- **404**: Not found (job_not_found, not_found, project_not_found)
- **409**: Conflict (job_not_cancellable, job_not_retryable, job_running, project_ambiguous)
- **413**: Payload too large (body over 1 MB)
- **500**: Server error (any other error code, e.g. chrome_not_found, internal)

## Endpoints

### GET /health

Health check. No authentication required.

**Response:**

```json
{
  "ok": true,
  "version": "0.1.3"
}
```

### POST /doctor

Checks the current session status including Chrome state, API connection, and authentication. It also checks whether a newer FlowPilot version is available on GitHub, and whether the configured default models are still offered by Flow. The model check needs the Flow page, so it opens the session like a job does; it is skipped, without failing the check, when the page cannot be read. While a job is using the Flow page, the check reads the page where it is, leaves the model check for after the job and says so in `message`; a job asked for during a full check waits for it to finish.

**Response:**

```json
{
  "chromeRunning": true,
  "connected": true,
  "signedIn": true,
  "profileDir": "C:\\Users\\me\\AppData\\Local\\FlowPilot\\profiles\\default",
  "message": "Chrome is running and FlowPilot is connected.",
  "update": {
    "installed": "0.1.1",
    "latest": "0.1.2",
    "message": "FlowPilot 0.1.2 is available (installed: 0.1.1). Update with: git pull, npm install and npm run build in the FlowPilot folder, then run: flowpilot service stop"
  },
  "configuredModels": [
    {
      "key": "defaultImageModel",
      "configured": "Nano Banana 2",
      "available": ["Nano Banana Pro", "Nano Banana 2 Lite", "Nano Banana 2.1"],
      "suggestion": "Nano Banana 2.1"
    }
  ]
}
```

**Fields:**

- `chromeRunning` (boolean): Whether the Chrome process is running.
- `connected` (boolean): Whether FlowPilot is connected to Chrome.
- `signedIn` (boolean): Whether the user is authenticated.
- `profileDir` (string, optional): Path to the Chrome profile directory.
- `message` (string): Human-readable status message.
- `update` (object, optional): Present only when the version in `package.json` on GitHub's `main` branch is newer than the installed one. Missing when FlowPilot is up to date or GitHub cannot be reached within 3 seconds.
  - `installed` (string): Installed version.
  - `latest` (string): Version available on GitHub.
  - `message` (string): Human-readable notice with the update commands.
- `configuredModels` (array, optional): Present only when a configured default model is no longer offered by Flow. Missing when every configured model is still available, when none is configured, or when the model list could not be read.
  - `key` (string): Configuration key, `defaultVideoModel` or `defaultImageModel`.
  - `configured` (string): The model name in the configuration.
  - `available` (array of strings): The model names Flow offers right now.
  - `suggestion` (string, optional): The next version of the same name, when Flow offers one. A job using the configured model will use it and the configuration will be updated, unless it was changed while the job ran or could not be written; when missing, the job will fail and list what is available.

### POST /selftest

Checks the Flow UI without spending credits. Useful for verifying the setup works before running actual jobs. While a job is using the Flow page it fails with HTTP 409 and `job_running`: run it again when the job ends.

**Response:**

```json
{
  "ok": true,
  "checks": [
    {
      "name": "signed-in",
      "ok": true
    },
    {
      "name": "project",
      "ok": true,
      "detail": "opened project 594a8255-6729-4694-8725-3f41e7813c66"
    },
    {
      "name": "agent-mode-off",
      "ok": true
    },
    {
      "name": "model-menu",
      "ok": true,
      "detail": "Nano Banana Pro, Nano Banana 2 Lite, Nano Banana 2.1"
    }
  ]
}
```

The real report has more checks (selectors, settings popover, credit line, overlays); the example shows a few of them.

**Fields:**

- `ok` (boolean): Whether all checks passed.
- `checks` (array): List of individual checks.
  - `name` (string): Name of the check.
  - `ok` (boolean): Whether this check passed.
  - `detail` (string, optional): Additional details about the check.

### GET /models

Lists available generation models. The list is read from Flow and kept for an hour. While a job is using the Flow page, the list already read is returned; when none was read yet, the request fails with HTTP 409 and `job_running`.

**Response:**

```json
[
  {
    "name": "Omni 1.1 Flash",
    "kind": "video",
    "ratios": ["16:9", "9:16"],
    "resolutions": ["720p"],
    "durations": [4, 6, 8, 10],
    "credits": {
      "720p-4s": 7,
      "720p-6s": 10,
      "720p-8s": 12,
      "720p-10s": 15
    },
    "audio": true
  },
  {
    "name": "Veo 3.1 - Lite",
    "kind": "video",
    "ratios": ["16:9", "9:16"],
    "resolutions": ["720p"],
    "durations": [8],
    "credits": 10,
    "audio": true
  },
  {
    "name": "Nano Banana 2.1",
    "kind": "image",
    "ratios": ["16:9", "9:16", "4:3", "1:1", "3:4"],
    "durations": [],
    "credits": 0,
    "audio": false
  }
]
```

**Fields:**

- `name` (string): Model name as shown in Flow; pass it as `model` in `POST /jobs`.
- `kind` (string): Type of generation ("image" or "video").
- `ratios` (array of strings): Supported aspect ratios.
- `resolutions` (array of strings, optional): Resolutions offered by Flow (for example "720p").
- `durations` (array of integers): Supported durations in seconds (empty for images).
- `credits` (number or object): Cost of one output: a flat cost, or a cost per resolution and duration keyed like "720p-8s".
- `audio` (boolean): Whether audio is supported.

### POST /jobs

Submits a new generation job.

**Request Body:**

Provide a JSON object with the following fields (from `JobRequest`):

- `type` (string, required): "video" or "image"
- `prompt` (string, required): Generation prompt (non-empty)
- `model` (string, optional): Model name as listed by `GET /models` (e.g., "Nano Banana 2.1"). If omitted, `defaultVideoModel` or `defaultImageModel` from the configuration is used; with neither set, the model currently selected in Flow is used.
- `ratio` (string, optional): Aspect ratio (e.g., "16:9", "1:1", "9:16")
- `duration` (integer, optional): Video duration in seconds (videos only)
- `resolution` (string, optional): Resolution, when Flow offers a choice (e.g., "720p" for Omni)
- `thinking` (string, optional): Thinking level for image models that offer it (e.g., Nano Banana 3): `"low"`, `"medium"`, or `"high"`
- `outputs` (integer, optional): Number of outputs to generate (1–4). Defaults to the configured `outputs` (1), so a job that leaves it out follows `config.json`
- `startFrame` (string, optional): Path to a starting frame image
- `endFrame` (string, optional): Path to an ending frame image. Flow accepts it only together with `startFrame`: with an end frame alone it shows "A start frame is required when an end frame is provided" (seen with Veo 3.1 - Lite and Omni 1.2 Flash, November 2026)
- `ingredients` (array of strings, optional): Reference images or media
- `characters` (array of strings, optional): Reference characters, by their exact name (see `GET /characters`)
- `characterProject` (string, optional): The project the `characters` are taken from, by its exact name; left out, the project of the job. A project Flow does not offer in the picker fails the job with `project_not_found`
- `project` (string, optional): Name or id of an existing project, as listed by `GET /projects`; a name that matches no project exactly is looked for as part of a project name. With neither `project` nor `newProject`, the job runs in the most recent project, or in a new one when the account has none
- `newProject` (`true` or string, optional): Runs the job in a new project: `true` keeps the name Flow gives it (the date and time), a string names it. Not together with `project`: the request fails with HTTP 400. If Flow does not save the name, the job fails with `project_not_renamed`
- `outDir` (string, optional): Output directory path. Defaults to the configured output folder.
- `upscale` (string, optional): Download quality: "original", "1080p" (the 2K upscale for images) or "4k". Left out, the best quality the user's Flow plan offers: 4K when the plan has it, else the 1080p/2K upscale, otherwise the original; when Flow never delivers that best quality within 3 minutes, the original is downloaded instead and `note` names the file. A quality asked for is the only one tried: if Flow does not offer it, shows it disabled, or offers it only after a plan upgrade, the job fails with `download_tier_locked` or `upscale_unavailable`, and if Flow does not deliver it within 3 minutes, with `download_timeout`, instead of downloading another quality
- `renameInFlow` (boolean, optional): `true` renames each result in Flow to `<project>-<file>`, the name of its file without the extension, from the result's _Rename_ menu item. It writes to the user's project, so it is off unless asked for. A rename that fails does not fail the job: the file is downloaded, and `note` names the results Flow did not rename

**Response (201):**

```json
{
  "id": "20261002-143000000-a1b2",
  "request": {
    "type": "image",
    "prompt": "A serene landscape",
    "model": "Nano Banana 2.1",
    "ratio": "1:1",
    "outputs": 1,
    "outDir": "C:\\Users\\me\\Documents\\FlowPilot",
    "modelFromConfig": false
  },
  "status": "queued",
  "createdAt": "2026-10-02T14:30:00.000Z",
  "results": []
}
```

**PowerShell Example:**

```powershell
$token = Get-Content "$env:APPDATA\FlowPilot\token"
$body = @{
    type = "image"
    prompt = "A serene landscape"
    model = "Nano Banana 2.1"
    ratio = "1:1"
    outputs = 1
} | ConvertTo-Json

$response = Invoke-RestMethod `
  -Method Post `
  -Uri "http://127.0.0.1:47820/jobs" `
  -Headers @{ "Authorization" = "Bearer $token" } `
  -ContentType "application/json" `
  -Body $body

$response.id
```

**curl Example:**

```bash
TOKEN=$(cat ~/.config/flowpilot/token)
curl -X POST http://127.0.0.1:47820/jobs \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "image",
    "prompt": "A serene landscape",
    "model": "Nano Banana 2.1",
    "ratio": "1:1",
    "outputs": 1
  }'
```

### GET /jobs

Lists all jobs, newest first.

**Response:**

```json
[
  {
    "id": "20261002-143000000-a1b2",
    "request": {
      "type": "image",
      "prompt": "A serene landscape",
      "model": "Nano Banana 2.1",
      "ratio": "1:1",
      "outputs": 1,
      "outDir": "C:\\Users\\me\\Documents\\FlowPilot",
      "modelFromConfig": false
    },
    "status": "done",
    "createdAt": "2026-10-02T14:30:00.000Z",
    "startedAt": "2026-10-02T14:30:00.020Z",
    "finishedAt": "2026-10-02T14:30:40.500Z",
    "credits": 0,
    "balance": 640,
    "results": [
      {
        "path": "C:\\Users\\me\\Documents\\FlowPilot\\20261002-143000000-a1b2-1.jpg",
        "type": "image",
        "mediaId": "70676be7-04f1-40d5-82b5-a84bb633d486"
      }
    ]
  }
]
```

### GET /jobs/:id

Retrieves details of a specific job.

**Response:**

```json
{
  "id": "20261002-143000000-a1b2",
  "request": {
    "type": "image",
    "prompt": "A serene landscape",
    "model": "Nano Banana 2.1",
    "ratio": "1:1",
    "outputs": 1,
    "outDir": "C:\\Users\\me\\Documents\\FlowPilot",
    "modelFromConfig": false
  },
  "status": "done",
  "createdAt": "2026-10-02T14:30:00.000Z",
  "startedAt": "2026-10-02T14:30:00.020Z",
  "finishedAt": "2026-10-02T14:30:40.500Z",
  "credits": 0,
  "spent": 0,
  "balance": 640,
  "results": [
    {
      "path": "C:\\Users\\me\\Documents\\FlowPilot\\20261002-143000000-a1b2-1.jpg",
      "type": "image",
      "mediaId": "70676be7-04f1-40d5-82b5-a84bb633d486"
    }
  ]
}
```

**PowerShell Example:**

```powershell
$token = Get-Content "$env:APPDATA\FlowPilot\token"

$response = Invoke-RestMethod `
  -Method Get `
  -Uri "http://127.0.0.1:47820/jobs/20261002-143000000-a1b2" `
  -Headers @{ "Authorization" = "Bearer $token" }

$response | ConvertTo-Json
```

**curl Example:**

```bash
TOKEN=$(cat ~/.config/flowpilot/token)
curl -H "Authorization: Bearer $TOKEN" \
  http://127.0.0.1:47820/jobs/20261002-143000000-a1b2
```

### DELETE /jobs/:id

Cancels a queued job. Only queued jobs can be cancelled; attempting to cancel a job in any other state returns HTTP 409.

**Response:**

The cancelled job (HTTP 200), with `status` set to `cancelled` and `finishedAt` set.

### POST /jobs/:id/retry

Queues a failed job again, as a new job with the same request. It spends the credits again, like a new job. Only a failed job can be retried; any other returns HTTP 409 with `job_not_retryable`.

**Response:**

The new job (HTTP 201), with `status` set to `queued` and `retryOf` set to the id of the failed job.

### GET /jobs/:id/files/:index

Retrieves the result file bytes for a specific output in a job.

**Parameters:**

- `index` (integer): The index of the output file (0-based, up to `outputs - 1`)

**Response:**

Raw file bytes with appropriate `Content-Type` header (e.g., `image/png`, `video/mp4`).

### GET /projects

Lists the Flow projects, most recent first: the order of Flow's project grid, which is by creation, not by last use. The
first one is where a job without `project` or `newProject` runs. While a job is using the Flow page, the request fails
with HTTP 409 and `job_running`.

**Response:**

```json
[
  { "id": "9fcb00a0-a732-4a37-9bd5-4e0a66bd1fc5", "name": "My project" },
  { "id": "a89ad790-6b93-40e3-8227-fca5bb13ef29", "name": "Oct 22 - 17:50" }
]
```

If Flow's home shows "Error loading projects" even after FlowPilot reloads it twice, the request fails with
`projects_unavailable` (HTTP 500): try again in a minute.

### DELETE /projects/:project

Deletes a Flow project with all its media. It cannot be undone.

**Path parameters:**

- `project` (string): The project's exact name (case aside) or its id. A partial name never matches (`project_not_found`,
  HTTP 404), and a name two projects share fails with `project_ambiguous` (HTTP 409), whose message lists their ids.

**Request Body:**

- `confirm` (boolean, required): Must be `true`; without it the request fails with HTTP 400 and deletes nothing.

FlowPilot clicks _Delete project_ on the project's card in Flow's home, confirms Flow's dialog, and waits for the card to
leave the page. If it stays, the request fails with `project_not_deleted`. While a job is using the Flow page, the
request fails with HTTP 409 and `job_running`.

**Response (200):** the deleted project.

```json
{ "id": "91c79037-7a77-4bfd-b0dd-c5aa13f17dd5", "name": "My project" }
```

**curl Example:**

```bash
TOKEN=$(cat ~/.config/flowpilot/token)
curl -X DELETE "http://127.0.0.1:47820/projects/My%20project" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "confirm": true }'
```

### GET /media

Lists the images and videos already in a Flow project, to download one of them with `POST /media/download` instead of
generating it again. It spends no credits.

**Query parameters:**

- `project` (string, optional): Project name or id. Left out, the most recent project.

The list drives the Flow page, so it never runs at the same time as a job: when a job is running, the request waits
for it to finish, then runs before the jobs still queued, and `queued` is `true`. FlowPilot opens each media in Flow's
viewer to read its id, so the list takes about two seconds per media.

**Response:**

```json
{
  "project": { "id": "25b7a0e8-061b-479c-8044-acf421effd5f", "name": "My project" },
  "queued": false,
  "media": [
    {
      "id": "38ad2cc9-bd6e-459a-8a39-1bd35d4d887b",
      "type": "video",
      "title": "Red kite flying over hill"
    },
    { "id": "4f1f999f-3d8b-4f91-9415-718ba047dd2f", "type": "image", "title": "photo.jpg" }
  ]
}
```

**Fields:**

- `project` (object): The project listed, with its `id` and `name`.
- `queued` (boolean): `true` when the list had to wait for a running job.
- `media` (array): One entry per media, in Flow's order.
  - `id` (string): The id in the media's Flow address (`/project/<project>/edit/<id>`), the same a job records in `results[].mediaId`. An image also has a second id, the one the error of a failed job lists: `POST /media/download` accepts both.
  - `type` (string): "image" or "video".
  - `title` (string): The title Flow shows. Flow reuses titles, so two media can have the same one: use the id.

**PowerShell Example:**

```powershell
$token = Get-Content "$env:APPDATA\FlowPilot\token"

$list = Invoke-RestMethod `
  -Method Get `
  -Uri "http://127.0.0.1:47820/media?project=My%20project" `
  -Headers @{ "Authorization" = "Bearer $token" }

$list.media | Format-Table id, type, title
```

**curl Example:**

```bash
TOKEN=$(cat ~/.config/flowpilot/token)
curl -H "Authorization: Bearer $TOKEN" \
  "http://127.0.0.1:47820/media?project=My%20project"
```

### POST /media/download

Queues the download of a media already in a Flow project, as a job. It generates nothing: it is
the way to get a result back without generating it again, for example after a job that failed once Flow had already
generated (an image job that fails after finding its results in Flow (for example while downloading them) lists their ids in its error). On Google AI Pro the download costs no credits, upscale included (measured October 2026); other plans have not been checked.

The id can also be a scene's (a job's `sceneId`): the scene is downloaded as one video, in the only quality Flow
exports it in, so an `upscale` other than "original" fails with `upscale_unavailable`.

**Request Body:**

- `mediaId` (string, required): The media id, from `GET /media` or from a job (`results[].mediaId`, or the error of a failed job).
- `project` (string, optional): Project name or id. Left out, the most recent project.
- `outDir` (string, optional): Output directory path. Defaults to the configured output folder.
- `upscale` (string, optional): Download quality, as in `POST /jobs`. A file you uploaded to Flow has no quality to choose: it is downloaded as it is, unless a quality other than "original" is asked for, which fails with `upscale_unavailable`.

The file is saved as `<project>-media-<id>` with the extension Flow gives it; characters Windows does not allow in a
file name (`\ / : * ? " < > |`) become `-`.

**Response (201):**

The queued job. Follow it with `GET /jobs/:id`: when it is `done`, `results` holds the file.

```json
{
  "id": "20261022-133428292-cbb0",
  "request": {
    "type": "download",
    "mediaId": "38ad2cc9-bd6e-459a-8a39-1bd35d4d887b",
    "project": "My project",
    "outDir": "C:\\Users\\me\\Documents\\FlowPilot"
  },
  "status": "queued",
  "createdAt": "2026-10-22T13:34:28.292Z",
  "results": []
}
```

A media id that Flow does not show in the project fails the job with `media_not_found`. Without `upscale`, when Flow never
delivers the best quality within 3 minutes, the original is downloaded instead and `note` says so: Flow offers a 2K
upscale for the images saved from a character's history that it never delivers.

**PowerShell Example:**

```powershell
$token = Get-Content "$env:APPDATA\FlowPilot\token"
$body = @{
    mediaId = "38ad2cc9-bd6e-459a-8a39-1bd35d4d887b"
    project = "My project"
} | ConvertTo-Json

$response = Invoke-RestMethod `
  -Method Post `
  -Uri "http://127.0.0.1:47820/media/download" `
  -Headers @{ "Authorization" = "Bearer $token" } `
  -ContentType "application/json" `
  -Body $body

$response.id
```

**curl Example:**

```bash
TOKEN=$(cat ~/.config/flowpilot/token)
curl -X POST http://127.0.0.1:47820/media/download \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "mediaId": "38ad2cc9-bd6e-459a-8a39-1bd35d4d887b", "project": "My project" }'
```

### POST /media/edit

Queues the edit of a video already in a Flow project, generated or uploaded, as a job. As Flow's help describes it,
the job puts the video in the prompt box of the project with Omni 1.1 Flash, keeps the segment asked in the trimming
window, sends the prompt and, with `download: true`, downloads the new video Flow makes in the project.
`results[0].mediaId` is its id; without `download`, `results[0].path` is empty.

Flow edits at most 10 s of a video. A video trimmed in Flow's viewer counts as the trimmed part only.

Flow shows the cost of an edit only once the video is in its prompt box: the job reads it there and records it in
`credits` (20 credits for edits of 4 and 5 s on Google AI Pro, October 2026). Tell the user that the edit spends
credits before sending the request. The job also records what the balance says it spent (`spent`).

**Request Body:**

- `mediaId` (string, required): The id of the video, from `GET /media` or from a job (`results[].mediaId`).
- `prompt` (string, required): What to change.
- `project` (string, optional): Project name or id. Left out, the most recent project.
- `outDir` (string, optional): Output directory path. Defaults to the configured output folder.
- `upscale` (string, optional): Download quality, as in `POST /jobs`.
- `from` (number, optional): Start of the segment to edit, in seconds from the beginning of the video. Left out, 0.
- `to` (number, optional): End of the segment, at most 10 s after `from`. Left out, 10 s after `from` or the end of
  the video.
- `ingredients` (array of strings, optional): Images already in the project, by name or media id, attached to the
  edit prompt after the video; at most 3. Nothing is uploaded.
- `followUp` (boolean, optional): `true` edits the video in its viewer from the newest turn of its edit history, as a
  request that follows the previous one. Not together with `from` or `to`: the request fails with HTTP 400. A video
  with no history fails the job with `no_history`.
- `download` (boolean, optional): `true` downloads the new video at the end of the job.

With `download`, the file is saved as `<job id>-1`.

Before anything is spent the job fails with `not_a_video` for a media that is not a video, with `edit_too_long` for a
video longer than 10 s without `from` or `to`, and with `segment_invalid` for a segment that does not end within the
video or lasts more than 10 s. A job that fails after the submit says so in its error, with the address of the
project in Flow, where the new video is.

**PowerShell Example:**

```powershell
$token = Get-Content "$env:APPDATA\FlowPilot\token"
$body = @{
    mediaId = "bde7dbe8-e5be-477f-ab1c-dedbd08b734a"
    project = "My project"
    prompt = "A small green caterpillar crawls out of the apple"
} | ConvertTo-Json

$response = Invoke-RestMethod `
  -Method Post `
  -Uri "http://127.0.0.1:47820/media/edit" `
  -Headers @{ "Authorization" = "Bearer $token" } `
  -ContentType "application/json" `
  -Body $body

$response.id
```

### POST /media/extend

Queues an extension, as a job: Veo 3.1 Lite adds an 8 s clip after a video already in a Flow project, making a scene
of the two, or after the last clip of a scene, by the scene's id. Flow extends only clips made with Veo; for the others
the job fails with `extend_unavailable`, with Flow's reason, before anything is spent. The job's `sceneId` is the
scene.

The extension of a single video downloads the scene as one video, saved as `<job id>-1`. The extension of a scene
downloads it only with `download: true`, so a scene can grow clip by clip without a file each time; `POST
/media/download` downloads it by id at any time.

Flow shows the cost of an extension only in its composer, on the generate button: the job reads it there and records
it in `credits` (10 credits with Veo 3.1 Lite on Google AI Pro, October 2026; Flow's help says 5 on Ultra plans).

**Request Body:** `mediaId` (the video or the scene), `prompt`, `project` and `outDir`, as in `POST /media/edit`, and
`download` (boolean, optional). There is no `upscale`: Flow exports a scene in one quality only (720p in our tests), and
a request with `upscale` gets 400.

### POST /media/continue

Queues the continuation of a video already in a Flow project, as a job. The job saves the last frame of the video in
the project with Flow's _Save frame_ (an image titled "Saved frame from `<title>`"), downloads it next to the results
as `<job id>-frame`, then generates a new video with that frame as its start frame, like `POST /jobs` with
`startFrame`. It works for every video, and costs what a video with that model costs.

**Request Body:**

- `mediaId` (string, required): The id of the video to continue.
- `prompt` (string, required): What happens in the new video.
- `model`, `ratio`, `duration`, `resolution`, `upscale` (optional): As in `POST /jobs`. Without `model`, the configured
  `defaultVideoModel`, if any.
- `project` (string, optional): Project name or id. Left out, the most recent project. The new video goes in the same
  project.
- `outDir` (string, optional): Output directory path.

The result is the new video, saved as `<job id>-1` with its JSON summary, as for a generation.

### POST /media/add-clip

Queues a job that adds a clip to a video already in a Flow project, making a scene of the two, or to a scene. It costs
no credits and downloads nothing unless asked. The job's `sceneId` is the scene.

**Request Body:**

- `mediaId` (string, required): The video or the scene the clip goes in.
- `media` (string): The id of a video of the project to add.
- `file` (string): The path of a video file to add. It is uploaded to the project, unless an upload with its name
  (without the extension) is there already.
- `after` (integer, optional): The clip (from 1) the new one follows; left out, the last. A video has one clip.
- `project` (string, optional): Project name or id. Left out, the most recent project.
- `outDir` (string, optional): Output directory path, for `download`.
- `download` (boolean, optional): Downloads the scene at the end, as `<job id>-1`.

Exactly one of `media` and `file` is required; otherwise the answer is 400. A clip number the scene does not have
fails the job with `clip_not_found`.

### POST /scenes

Queues a job that makes a scene of one video already in a Flow project. It costs no credits. The job's `sceneId` is the
new scene.

**Request Body:** `mediaId` (string, required), the video, and `project` (string, optional).

### PATCH /scenes/:id

Queues a job that changes a scene, by its id. It costs no credits. The changes are made in this order, each numbering
the clips from 1 as the scene is at that step:

- `trim` (object, optional): `clip` (integer), `start` and `end` (numbers, at least one): the seconds cut from the
  beginning and the end of the clip. A cut that would leave nothing fails the job with `trim_too_long`.
- `move` (object, optional): `from` and `to` (integers): moves a clip to another position.
- `remove` (integer, optional): removes a clip.
- `title` (string, optional): renames the scene.
- `ratio` (string, optional): "16:9" or "9:16".
- `project` (string, optional): Project name or id. Left out, the most recent project.

A request with none of them, or a `trim` with neither `start` nor `end`, gets 400. Flow saves the order and the trims a
few seconds after they are made: the job opens the scene again until it shows every change, else it fails with
`scene_not_changed`.

### POST /characters

Queues a character job: it creates a Flow character, or changes an existing one, then downloads its images and saves
it. A character belongs to a project: a portrait, optionally a body, a voice and "Character info" (how the character
acts, which Flow's agent uses to write scenes). On Google AI Pro characters cost no credits (measured October 2026).
Flow shows no cost for them: the job records `credits: 0` and what the balance says it spent (`spent`).

**Request Body:**

- `name` (string, required): The name of the new character, or the exact name of the character to change.
- `description` (string, optional): Creates the character with a portrait generated from this description.
- `image` (string, optional): Creates the character with this file as the portrait, as it is.
- `fromMedia` (string, optional): Creates the character with the image of the project whose title is exactly this
  (the title `GET /media` gives) as the portrait, as it is. Flow shows only titles in its picker: a title two images
  share fails with `media_ambiguous` (download the image and use `image`), a title no image has with `media_not_found`.
- `model` (string, optional): Image model of the generations ("Nano Banana Pro", "Nano Banana 2.1", "Nano Banana 2 Lite"); left out, the one Flow has selected.
- `change` (string, optional): A change to the current portrait; the result becomes the portrait.
- `body` (string, optional): Generates the body from this description, or changes the body when there is one.
- `info` (string, optional): "Character info".
- `voice` (string, optional): A voice of Flow's list ("Achernar", "Puck", ...: 30 voices) or a custom voice of the project, by name. A voice already set is replaced. A name Flow does not offer fails with `voice_not_found`.
- `voiceLine` (string, optional, at most 120 characters) and `voiceStyle` (string, optional): a sample line and a performance style. Either makes a custom voice from `voice`, saved in the project as "`<voice>` custom", and gives it to the character.
- `project` (string, optional): Name or id of the project. For a new character, as in `POST /jobs`; for a change, the project of the character, left out the most recent one.
- `newProject` (`true` or string, optional): Creates the character in a new project, as in `POST /jobs`. Only with a new character.
- `outDir` (string, optional): Output directory path. Defaults to the configured output folder.

At most one of `description`, `image` and `fromMedia`: with one, the request creates a character; with none, it
changes the character named, and needs at least one of `change`, `body`, `info` and `voice`. `voiceLine` and
`voiceStyle` need `voice`. A request that breaks these rules fails with HTTP 400.

What to know about the result:

- A generated portrait or body is always 16:9 (1376x768); a file or a project image keeps its shape.
- `results` holds the portrait and, when there is one, the body, as Flow gives them (JPEG or WebP), saved as
  `<project>-character-<name>-portrait` and `<project>-character-<name>-body`.
- The job saves the character and checks that the project lists it by its name; otherwise it fails with
  `character_not_saved`. A change to a character not in the project fails with `character_not_found`, and a name two
  characters share with `character_ambiguous`.
- A job that fails after creating the character leaves it in the project.

**Response (201):** the queued job, as for `POST /jobs`.

**PowerShell Example:**

```powershell
$token = Get-Content "$env:APPDATA\FlowPilot\token"
$body = @{
    name = "Nino"
    description = "An old boatman with a grey moustache, a striped shirt and a straw hat"
    voice = "Algenib"
    project = "My project"
} | ConvertTo-Json

Invoke-RestMethod `
  -Method Post `
  -Uri "http://127.0.0.1:47820/characters" `
  -Headers @{ "Authorization" = "Bearer $token" } `
  -ContentType "application/json" `
  -Body $body
```

**curl Example:**

```bash
TOKEN=$(cat ~/.config/flowpilot/token)
curl -X POST http://127.0.0.1:47820/characters \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "name": "Nino", "change": "give him a red scarf", "project": "My project" }'
```

### GET /characters

Lists the characters of a Flow project, by name. It spends no credits.

**Query parameters:**

- `project` (string, optional): Project name or id. Left out, the most recent project.

Like `GET /media`, it drives the Flow page, so it waits for a running job and says so with `queued`.

**Response:**

```json
{
  "project": { "id": "d87b3a09-9f88-4b29-9332-caa34c380434", "name": "My project" },
  "queued": false,
  "characters": [{ "name": "Nino" }, { "name": "Marta" }]
}
```

### GET /credits

Retrieves credit information for the account.

**Response:**

```json
{
  "monthTotal": 250,
  "monthEstimate": 245,
  "flowBalance": {
    "credits": 640,
    "readAt": "2026-10-06T21:22:36.933Z"
  }
}
```

**Fields:**

- `monthTotal` (integer): Credits spent this month through FlowPilot (FlowPilot's own ledger): for each job, what the Flow balance says it spent when that is known (`spent`), else the cost Flow estimated before the submit.- `monthEstimate` (integer): The estimates alone of this month's jobs, to compare with `monthTotal`.
- `flowBalance` (object, optional): Real Google Flow balance of the account, read from Flow's account panel. While a job is running, the last balance read. Missing when Flow cannot be read (for example Chrome not signed in).
  - `credits` (integer): Credits left on the account.
  - `readAt` (string): ISO 8601 timestamp of the reading.

### GET /config

Retrieves current configuration values. Optional keys that are not set (`defaultVideoModel`, `defaultImageModel`, `locale`) are omitted.

**Response:**

```json
{
  "outputDir": "C:\\Users\\me\\Documents\\FlowPilot",
  "outputs": 1,
  "port": 47820,
  "logLevel": "info",
  "acceptUploadRights": true,
  "idleMinutes": 30,
  "showBrowser": false
}
```

### PUT /config/:key

Updates a configuration value. The value is always sent as a string; numeric and boolean keys are converted.

**Request Body:**

```json
{
  "value": "47821"
}
```

**Response:**

The whole configuration after the change, in the same format as `GET /config`.

### POST /shutdown

Gracefully shuts down the API server.

**Response:**

```json
{
  "ok": true
}
```

## Job Object

The `Job` object represents a generation task, the download of a media already in Flow (`POST /media/download`), a
character (`POST /characters`), the edit, extension or continuation of a video (`POST /media/edit`,
`POST /media/extend`, `POST /media/continue`), or a scene (`POST /media/add-clip`, `POST /scenes`,
`PATCH /scenes/:id`).

**Fields:**

- `id` (string): Unique job identifier, built from the creation time (e.g., "20261002-143000000-a1b2").
- `request` (object): The request that created this job. For a download, the body of `POST /media/download` with `type` set to "download" and `outDir` filled in. For a character, the body of `POST /characters` with `type` set to "character" and `outDir` filled in. For an edit, an extension, a continuation or a clip added, the body of its request with `type` set to "edit", "extend", "continue" or "add-clip" and `outDir` filled in; for a scene made or changed, the body with `type` "scene-new" or "scene-edit" (and `sceneId` from the address); a continuation also gets `model` and `modelFromConfig` as a generation does. For a generation, the `JobRequest`, with what it left out filled in from the configuration (`model`, `outputs`, `outDir`), plus one field the service sets itself:
  - `modelFromConfig` (boolean): `true` when `model` came from `defaultVideoModel` or `defaultImageModel`, the only case in which a model Flow no longer offers may be replaced by its successor. A value sent by the client is ignored.
- `status` (string): Current status (see below).
- `createdAt` (string): ISO 8601 timestamp when the job was created.
- `startedAt` (string, optional): ISO 8601 timestamp when generation started.
- `finishedAt` (string, optional): ISO 8601 timestamp when the job completed.
- `credits` (integer, optional): Credits Flow estimated for this job before the submit.
- `spent` (integer, optional): Credits the job really spent: the balance before the job minus the balance after it. The balance before is the last one FlowPilot read (after the previous job, or from `GET /credits`), so credits spent in Flow outside FlowPilot between the two readings are counted in it. Missing when either balance is unknown or the balance went up (new monthly credits, a top-up).
- `balance` (integer, optional): Google Flow credits left on the account after the job, read from Flow. Missing when Flow could not be read.
- `results` (array): List of downloaded files (empty until the job completes), each with `path`, `type` and, when known, `mediaId`. A file counts only when it is on disk and not empty; otherwise the job fails with `download_failed`.
- `modelUsed` (string, optional): The model the job really ran with. It differs from `request.model` when a configured default model Flow no longer offers was replaced by its successor, so a client can read what ran without parsing the note.
- `note` (string, optional): Something worth telling the user about how the job ran, in words. Present when a configured default model Flow no longer offers was replaced by its successor, so the client can show why the job used a different model, when Flow did not rename some results asked for with `renameInFlow`, and when Flow never delivered the best quality of some files, which were downloaded as originals.
- `retryOf` (string, optional): The id of the failed job this job retries (`POST /jobs/:id/retry`).
- `sceneId` (string, optional): The scene the job made or changed: an extension, a clip added, a scene made or changed.
- `error` (object, optional): Error details if the job failed.
  - `code` (string): Error code (e.g., "credits_exhausted", "agent_mode_on").
  - `message` (string): Human-readable message. When a generation fails after finding its results in Flow (for example while downloading them), the message lists their ids for an image job (a video tile in Flow carries no id), to download them with `POST /media/download` instead of generating them again; `GET /media` finds them otherwise.
  - `detail` (string, optional): First line of the original error when the failure was unexpected.

## Job Statuses

Jobs progress through the following statuses:

- `queued`: Waiting to start. Can be cancelled.
- `running`: Generation in progress, or a download job opening its project.
- `downloading`: Downloading the content.
- `done`: Completed successfully.
- `failed`: The job failed. Can be retried.
- `cancelled`: Job was cancelled by the user.
- `interrupted`: Job was interrupted (e.g., server shutdown).

Jobs run one at a time. Only one job can be in `running` or `downloading` status at any moment.
