<p align="center"><img src="https://raw.githubusercontent.com/Rocco3D/FlowPilot/main/assets/brand/banner.png" alt="FlowPilot" width="100%"></p>

<p align="center"><b>English</b> &nbsp;|&nbsp; <a href="README.it.md">Italiano</a></p>

# FlowPilot

> [!WARNING]
> After Google Flow's latest update, FlowPilot no longer guarantees correct operation. I am working on updating it with all of Flow's latest changes and will publish an updated, working version as soon as possible. Thanks to everyone who has taken part.

FlowPilot is a local service that drives Google Flow (AI image and video generation) through your own logged-in Chrome, using your own Flow subscription credits. It is usable from a CLI (`flowpilot`), a local HTTP API (127.0.0.1 only, protected by a token) and an MCP server for AI assistants (Claude Code, Codex, Cursor and others).

**Status:** beta

## Requirements

- Windows 10/11, or macOS/Linux (first-class Windows support)
- Node.js 22.12 or newer
- Git
- Google Chrome
- A Google account with access to Google Flow
- Google AI subscription credits for video generation (image generation with Nano Banana models costs 0 credits)

## Install

```bash
git clone https://github.com/Rocco3D/FlowPilot.git
cd FlowPilot
npm install
npm run build
npm link
```

After installation, `flowpilot` is available in your terminal. Keep the `FlowPilot` folder: the `flowpilot` command runs from it.

If you installed FlowPilot with `npm install -g Rocco3D/FlowPilot`, run `npm uninstall -g flowpilot-cli` first, then install it as shown above.

### Update

`flowpilot doctor` (and the `doctor` MCP tool) tells you when a newer version is available on GitHub. To update, run these commands in the `FlowPilot` folder:

```bash
git pull
npm install
npm run build
```

Then run `flowpilot service stop`: the next `flowpilot` command starts the new version. If you use FlowPilot from an AI assistant, restart the assistant too, so that its MCP server runs the new version.

Every update raises the version by 0.0.1 (for example 0.1.0 to 0.1.1). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## First sign-in

Sign in with your Google account:

```bash
flowpilot login
```

This opens a plain Chrome window where you can sign in with Google. If Flow shows terms to accept, accept them. Close the window when done, then verify the setup:

```bash
flowpilot doctor
```

This checks that Chrome is running, the API connection works, and you're signed in. It also tells you when a newer FlowPilot version is available.

With `flowpilot login --wait` the command waits until you close the window, then checks the sign-in and prints `Signed in: yes` or `no` (`signedIn` with `--json`); without the sign-in it exits with code 1. Use it when another program runs the sign-in and has to know when it is done.

## Generate

### Image generation

```bash
flowpilot image --prompt "A serene landscape at sunset" --model "Nano Banana 2.1" --ratio 1:1
```

For image models that offer thinking levels (such as Nano Banana 3), pass `--thinking low|medium|high`:

```bash
flowpilot image --prompt "A serene landscape at sunset" --model "Nano Banana 3" --thinking high --ratio 16:9
```

### Video generation

```bash
flowpilot video --prompt "A cat walking through a sunny garden" --model "Veo 3.1 - Lite" --ratio 16:9
```

Read the prompt from a file instead of the command line:

```bash
flowpilot video --prompt-file prompt.md --model "Veo 3.1 - Lite"
```

### Omni (universal generation)

```bash
flowpilot video --prompt "A flowing waterfall" --model "Omni 1.1 Flash" --resolution 720p --duration 4
```

### Projects

A job runs in a Flow project. In a terminal, a job with neither `--project` nor `--new-project` asks whether to
continue the most recent project or start a new one, and Enter continues. Without a terminal (a script, the HTTP API)
it continues the most recent project.

- `--project "My project"`: Continue an existing project, by name or id
- `--new-project "My project"`: Start a new project with this name; `--new-project` alone keeps the name Flow gives it
  (the date and time)

The most recent project is the first on Flow's project grid, which Flow orders by creation, not by last use. List the
projects, most recent first:

```bash
flowpilot projects
```

While a job is running the list fails with `job_running`: try again when the job ends.

Delete a project with all its media. It cannot be undone:

```bash
flowpilot delete-project "My project"
```

The project is named by its exact name or its id: a partial name never matches, and when two projects have the same
name FlowPilot refuses and shows their ids. In a terminal it asks for confirmation, naming the project and its id;
without a terminal it needs `--yes`.

### Characters

Flow keeps characters in each project, to use in your images and videos: a portrait, optionally a body, a voice and
_Character info_ (how the character acts, which Flow's agent uses to write scenes). Create one from a description, an
image file, or an image already in the project, by its title:

```bash
flowpilot character "Nino" --description "An old boatman with a grey moustache, a striped shirt and a straw hat"
flowpilot character "Cat" --image cat.jpg
flowpilot character "Reader" --from-media "Character reading book by lighth…"
```

The same command without `--description`, `--image` or `--from-media` changes the character with that exact name. The
other options work in both cases:

- `--change "give him a red scarf"`: Change the current portrait; the result becomes the portrait
- `--body "full body, standing in a rowing boat"`: Generate the body, or change it when there is one
- `--info "Grumpy but kind, hums old songs"`: _Character info_
- `--voice Puck`: A voice from Flow's list (30 voices) or a custom voice of the project
- `--voice-line "Hop on, the river is calm today."` and `--voice-style "Slow and husky"`: Make a custom voice from `--voice`, saved in the project as `Puck custom`
- `--model "Nano Banana Pro"`: Image model of the generations

The job downloads the portrait and the body as Flow gives them (JPEG or WebP), named
`<project>-character-<name>-portrait` and `-body`, saves the character and checks that the project lists it. A
generated portrait or body is always 16:9; a file or a project image keeps its shape. A new character goes in a project
like a generation (`--project`, `--new-project`, or the question in a terminal); a change looks for the character in
`--project`, else in the most recent project.

On Google AI Pro characters cost 0 credits (measured October 2026). Flow shows no cost for them: the job records what
the balance says it spent.

List the characters of a project:

```bash
flowpilot characters --project "My project"
```

Use a character in a generation with `--character "Nino"`; add `--character-project "Other project"` to take it from
another project.

### Edit, extend and continue a video

A video already in Flow can be changed by its id: the `mediaId` of a job's result (`flowpilot job <id> --json`), or
the id from the media list of the [HTTP API](docs/api.md) or the [MCP server](docs/mcp.md). `--project` names the
project the video is in; left out, the most recent one.

```bash
flowpilot edit <id> --prompt "A small green caterpillar crawls out of the apple"
flowpilot edit <id> --prompt "Make the apple green" --from 4 --to 9
flowpilot edit <id> --prompt "Put the hat on the apple" --ingredient hat --download
flowpilot edit <id> --prompt "Now make it rain" --follow-up
flowpilot extend <id> --prompt "A hand enters the frame and picks up the apple"
flowpilot continue <id> --prompt "The apple slowly collapses on itself" --model "Omni 1.1 Flash" --duration 4
```

- `edit` changes the video with Omni 1.1 Flash, as Flow's help describes it: the video goes into the prompt box from
  "+", its segment is chosen in the trimming window, then the prompt is sent. Flow makes a new video of the project
  (its id is in the job's result), which is downloaded only with `--download` (`--upscale` sets its quality). It works
  for generated and uploaded videos. Flow edits at most
  10 s: `--from` and `--to` choose the segment, in seconds from the beginning of the video (`--from` left out is 0,
  `--to` left out is 10 s later or the end); a longer video without them fails with `edit_too_long` before anything
  is spent. Flow treats a video trimmed in its viewer as the trimmed part only.
  `--ingredient` attaches an image already in the project, by its name or its media id, to the edit prompt after the
  video; it can be repeated, at most 3 times, and never uploads a file. `--follow-up` edits the video in its viewer
  from the newest turn of its edit history, as a request that follows the previous one; it takes `--ingredient` but
  not `--from` or `--to`, and a video with no history fails with `no_history`.
- `extend` adds an 8 s clip with Veo 3.1 Lite after a video, making a scene of the two, or after the last clip of a
  scene, by the scene's id. Flow extends only clips made with Veo; for the others the job fails with
  `extend_unavailable` before anything is spent. The extension of a single video downloads the scene as one video;
  the extension of a scene downloads it only with `--download`, so a scene can grow clip by clip without a file each
  time. Flow exports a scene in one quality only (720p in our tests): there is no `--upscale`. The job prints the
  scene's id.
- `continue` saves the last frame of the video in the project ("Saved frame from `<title>`"), downloads it next to
  the results as `<job id>-frame`, and uploads it as the start frame of a new video, generated like any other: any
  video model, `--ratio`, `--duration`, `--resolution` and `--upscale` work as for `flowpilot video`. It works for
  every video.

Flow shows the cost of an edit only once the video is in its prompt box: the job reads it there and records it
(20 credits for each edit of 4 and 5 s on Google AI Pro, October 2026), and FlowPilot asks before starting without a
figure. Flow shows the cost of an extension on the button of its composer: the job reads and records it (10 credits
with Veo 3.1 Lite on Google AI Pro, October 2026), and FlowPilot asks first with the figures of Flow's help (10, or 5
on Ultra plans). The job records what the balance says it really spent.

### Scenes

A scene is a sequence of clips that Flow plays and downloads as one video. Make one from a video, add clips, then
change it; none of this costs credits, and nothing is downloaded until you ask.

```bash
flowpilot scene-new <video id>
flowpilot add-clip <scene id> --media <video id>
flowpilot add-clip <scene id> --file clip.mp4 --after 1
flowpilot scene <scene id> --trim 2 --start 1 --end 0.5
flowpilot scene <scene id> --move 3 --to 1 --title "Opening" --ratio 16:9
```

- `scene-new` makes a scene of one video and prints its id.
- `add-clip` adds a clip to a scene, or to a video, which becomes a scene of the two: a video of the project
  (`--media`, by its id) or a file (`--file`), uploaded to the project unless an upload with its name is there
  already. `--after <n>` puts it after clip `n`; left out, at the end.
- `scene` changes a scene: `--trim <n>` cuts `--start` and `--end` seconds from clip `n`, `--move <n> --to <m>` moves
  a clip, `--remove <n>` removes one, `--title` renames the scene and `--ratio` sets it to 16:9 or 9:16. The changes
  are made in this order, each counting the clips as the scene is at that step. Flow saves the order and the trims a
  few seconds later; the job opens the scene again until it shows them.
- `--download` on `add-clip` downloads the scene at the end. A scene can also be downloaded at any time by its id
  with `download_media` (see [Media already in Flow](#media-already-in-flow)).

Clips are numbered from 1, left to right.

### Advanced options

- `--ratio 16:9`: Aspect ratio (image and video; default is model-dependent)
- `--resolution 720p`: Omni resolution, when Flow offers a choice (for example 360p or 720p)
- `--duration 4`: Video duration in seconds
- `--outputs 2`: Generate multiple outputs (1–4)
- `--start-frame path.jpg`: Starting frame for video continuation
- `--end-frame path.jpg`: Ending frame of a video. Flow accepts it only together with `--start-frame`: with an end
  frame alone it shows "A start frame is required when an end frame is provided" (seen with Veo 3.1 - Lite and Omni 1.2
  Flash, November 2026)
- `--ingredient path.jpg`: Reference image for style
- `--character "Character Name"`: Reference character, by its exact name
- `--character-project "Other project"`: The project the characters are taken from (default: the project of the job)
- `--no-wait`: Submit the job and exit immediately (by default, the CLI waits for the job to finish)
- `--json`: Output JSON instead of human-readable text
- `--out ~/Downloads`: Save results to a custom folder (default: configured output folder)
- `--upscale 4k`: Download quality: `original`, `1080p` (2K for images) or `4k`. Left out, FlowPilot downloads the best quality your Flow plan offers: 4K when the plan has it, else the 1080p/2K upscale, otherwise the original; when Flow never delivers that best quality, FlowPilot downloads the original after 3 minutes and says so. A quality asked for that the plan does not offer fails the job
- `--yes`: Accept the cost without the question; without a terminal, a job that spends credits needs it
- `--rename-in-flow`: Rename each result in Flow to `<project>-<file>`, the name of its file without the extension. It writes to your project, so it is off unless you ask for it. A rename that fails leaves the file downloaded, and the job says which results were not renamed

## Models and credits

Models and their credit costs as of October 2026:

**Video models:**

- **Omni 1.1 Flash**: 720p, durations 4/6/8/10 seconds, 7–15 credits (Flow sometimes also offers 360p, 4–7 credits; with a start/end frame only 720p and 4/6/8 seconds)
- **Veo 3.1 - Lite**: 720p, 8 seconds, 10 credits
- **Veo 3.1 - Fast**: 720p, 8 seconds, 20 credits
- **Veo 3.1 - Quality**: 720p, 8 seconds, 100 credits

All video models support audio.

**Image models:**

- **Nano Banana Pro**: 0 credits on Google AI Pro
- **Nano Banana 2.1**: 0 credits on Google AI Pro
- **Nano Banana 2 Lite**: 0 credits on Google AI Pro

### List available models

```bash
flowpilot models
```

This reads the list from Flow; FlowPilot keeps it for an hour. While a job is running it shows the list already read, or asks you to try again when the job ends.

### A model Flow no longer offers

Model names change: `Nano Banana 2` became `Nano Banana 2.1`. Asking for a model Flow does not offer fails the job
with a message that lists what your account can use, and `flowpilot doctor` says the same before you spend anything.

There is one automatic case. When the job uses the model configured as default (`defaultVideoModel` or
`defaultImageModel`) and Flow offers the **next version of the same name**, FlowPilot uses that one, tells you on
the job result, and updates your configuration so it happens once:

```
The configured model Nano Banana 2 is no longer offered by Flow, so this job used Nano Banana 2.1. The configuration has been updated.
```

Nothing else is guessed. A model asked for explicitly with `--model` is never replaced, because you asked for that
one by name: it fails and lists the available models. See [docs/known-issues.md](docs/known-issues.md).

### Credits

FlowPilot has no credit limit of its own: the only cap is your Google Flow balance, which Flow enforces. Before any
job that spends credits, the CLI tells you the cost and asks:

```
It costs 10 credits. Go ahead? [y/N]
```

The cost comes from the models Flow offers (`flowpilot models`), for the model, resolution and duration asked, times
the outputs. When the request leaves them out, Flow's own selection decides, and the question gives the range ("from 7
to 100 credits"). A job that costs nothing, like an image with a Nano Banana model, does not ask. Without a terminal,
a job that spends credits needs `--yes`. Through MCP the assistant has to tell you the cost and get a yes; the HTTP
API asks nothing and leaves it to the caller.

Check your spending:

```bash
flowpilot credits
```

It shows what FlowPilot spent this month and your real Google Flow balance, read from Flow's account panel. While a job is running, it shows the last balance read instead of touching the page. After each generation, the job result includes the balance left (`balance`).

FlowPilot reads the cost Flow shows before submitting, then reads the balance after the job. When it also knows the balance from before the job (the last one it read: after the previous job or from `flowpilot credits`), the difference is what the job really spent (`spent` in the job result). The monthly spending counts that figure when it is known and Flow's estimate otherwise; `flowpilot credits` also shows the estimates alone. The difference is all FlowPilot sees: credits you spend in Flow yourself, or with another installation, between the two readings are counted in it, and a balance that went up (new monthly credits, a top-up) leaves `spent` out.

## Jobs and the service

One Flow session runs at a time. Jobs run one at a time in a queue.

The CLI automatically starts the background service if it is not running. You can also manage it manually:

```bash
flowpilot service start
flowpilot service stop
flowpilot service status
```

### Manage jobs

List all jobs (newest first):

```bash
flowpilot jobs
```

Get details of a specific job:

```bash
flowpilot job <id>
```

Cancel a queued job:

```bash
flowpilot cancel <id>
```

A job that is already running or downloading cannot be cancelled: the command fails with `job_not_cancellable`.

Run a failed job again:

```bash
flowpilot retry <id>
```

The retry is a new job with the same request; `flowpilot job <id>` shows the failed one it retries. It spends the credits again, like a new job, and asks first like one. Only a failed job can be retried: any other fails with `job_not_retryable`.

### Media already in Flow

Images, videos and scenes already in a Flow project, from an earlier job, another tool or an upload, can be listed and
downloaded again without generating anything (a scene comes as one video), through the [HTTP API](docs/api.md) (`GET /media`,
`POST /media/download`) or the [MCP server](docs/mcp.md) (`list_media`, `download_media`). There is no CLI command for
it. The file is saved as `<project>-media-<id>`. On Google AI Pro the download costs no credits, upscale included (measured October 2026); other plans have not been checked.

### Service shutdown

Stop the service and close the browser window:

```bash
flowpilot service stop
```

The service also stops automatically after being idle for a configured number of minutes (default 30; set to 0 to disable).

## Configuration

All settings can be read and changed with `flowpilot config`:

```bash
flowpilot config get                    # Show all settings
flowpilot config get outputDir          # Show one setting
flowpilot config set outputDir ~/Videos # Change a setting
```

| Key                  | Default               | Meaning                                                                                                                                                   |
| -------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `outputDir`          | `Documents\FlowPilot` | Where to save generated files                                                                                                                             |
| `defaultVideoModel`  | (auto)                | Model for video jobs without `--model`                                                                                                                    |
| `defaultImageModel`  | (auto)                | Model for image jobs without `--model`                                                                                                                    |
| `outputs`            | 1                     | Outputs per job when none is requested (1–4)                                                                                                              |
| `locale`             | (auto)                | Language: `en` or `it`; auto-detect from system                                                                                                           |
| `port`               | 47820                 | HTTP API port                                                                                                                                             |
| `logLevel`           | info                  | Log level: debug, info, warn, error                                                                                                                       |
| `acceptUploadRights` | true                  | Auto-accept rights dialog for uploads                                                                                                                     |
| `idleMinutes`        | 30                    | Minutes before the service auto-stops (0 = never)                                                                                                         |
| `showBrowser`        | false                 | Show the automation window on the left half of the screen, to watch FlowPilot work: the Flow page only, without tabs or address bar (normally off-screen) |

With no `defaultVideoModel` or `defaultImageModel` the model already selected in Flow is used.

Changes to `idleMinutes`, `showBrowser` and `locale` take effect the next time the service starts (after `flowpilot stop` or an idle shutdown). `defaultVideoModel`, `defaultImageModel` and `outputs` are read every time a job is created. FlowPilot writes `defaultVideoModel` and `defaultImageModel` back when Flow retires the configured model and offers the next version of the same name; `outputs` and the language are only ever changed by you.

## Languages

FlowPilot is available in English and Italian.

The interface language is chosen from:

1. `flowpilot config set locale en` or `locale it`
2. Environment variable: `FLOWPILOT_LANG=en` or `FLOWPILOT_LANG=it`
3. System language (if Italian, uses Italian; otherwise English)

The first one wins: `FLOWPILOT_LANG` is used only when `locale` is not set. Values other than `en` and `it` are ignored rather than reported. It covers the CLI and the error messages the service returns over the HTTP API; log files stay in English.

## Use from other apps

### Local HTTP API

The local HTTP API on `http://127.0.0.1:47820` lets you integrate FlowPilot with other tools. Full reference: [docs/api.md](docs/api.md)

### MCP server for AI assistants

Run FlowPilot as an MCP server for Claude Code, Codex, Cursor and other AI assistants:

**Claude Code:**

```
claude mcp add flowpilot -- flowpilot mcp
```

Full reference: [docs/mcp.md](docs/mcp.md)

## Self-test and troubleshooting

Test the setup without spending credits:

```bash
flowpilot selftest
```

This checks that Flow's UI is responding and that selectors are correct.

### Flow's Agent mode

FlowPilot uses Flow's classic prompt box. If Flow's Agent mode is on, or its chat panel is open on the right, FlowPilot closes the panel and turns Agent mode off before reading models or running a job. If it cannot, it stops with the error `agent_mode_on`: turn Agent mode off in Flow and try again.

### If Flow's UI changes

All DOM selectors for Flow live in one file: `src/flow/selectors.ts`. If Flow changes its layout, FlowPilot will fail at a specific step. The selectors can be updated without changing any other code. [docs/flow-ui.md](docs/flow-ui.md) describes what FlowPilot drives on the page, how a job uses it, and what a layout change looks like from the outside.

### If Chrome was already open on the profile

If you opened Chrome yourself on the FlowPilot profile, FlowPilot closes it and reopens the same profile with a
debugging connection, and `doctor` says so once:

```
Chrome was already open on the profile, so FlowPilot closed it and reopened it with a debugging connection.
```

Tabs open in that window are lost. This is expected, not a failure.

### Things that do not work

[docs/known-issues.md](docs/known-issues.md) lists the limits worth knowing: one job at a time, media already in
Flow reachable only from the HTTP API and the MCP server, download quality, characters, the project grid shown newest
first, no automatic retry, Flow driven in English, and the idle shutdown.

### Logs

Logs are written to the data folder:

- **Windows**: `%LOCALAPPDATA%\FlowPilot\logs`
- **macOS**: `~/Library/Application Support/FlowPilot/logs`
- **Linux**: `~/.local/share/flowpilot/logs`

Logs are organized by day. A JSON summary is written next to every job result.

## Uploads and Google's rights confirmation

When a job uses reference files (start/end frame, ingredients) or creates a character from a file, Flow asks you to confirm that you have the rights to each uploaded file and that you comply with Google's Prohibited Use Policy. FlowPilot clicks "I agree" automatically by default, so that queued jobs can run unattended. By using reference files you make that declaration yourself.

To turn this off, run `flowpilot config set acceptUploadRights false`. Jobs with uploads then stop with an explanation.

## Disclaimer

FlowPilot is unofficial. It is not affiliated with or endorsed by Google. It automates your own Google Flow session in your own browser, and you are responsible for complying with Google's Terms of Service.

## License

The code and documentation are released under the MIT License, see `LICENSE`.

**Logos and names are excluded:** the FlowPilot logo, the Rocco logo and the name Rocco™ (files in `assets/brand/`) are not covered by the MIT License. All rights reserved; they may not be reused without permission. See `assets/brand/NOTICE.md`.

## Credits

FlowPilot started from and was inspired by [gflow-cli](https://github.com/swissmarley/gflow-cli) by swissmarley (MIT License), which showed how to drive Google Flow through a real, signed-in Chrome session. Parts of the browser session and Flow automation code are derived from it; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<p align="center"><img src="https://raw.githubusercontent.com/Rocco3D/FlowPilot/main/assets/brand/rocco-logo.png" alt="Rocco logo" height="40" align="absmiddle">&nbsp;<b>Rocco™</b></p>
