# Known issues and limits

What FlowPilot cannot do, and what it does when the Flow page changes underneath it. Everything here is something
a user can run into; the work still on the list lives in the repository issues.

## Flow's December 2026 redesign

Flow changed its pages again in December 2026, and FlowPilot does not yet follow every change:

- Listing, creating and changing characters (`flowpilot characters` and `character`, `GET /characters`,
  `POST /characters` and their MCP tools) fails with an internal error: the project's side bar now shows icons only,
  and FlowPilot does not find its _Characters_ button.
- `delete-project` once reported a project as deleted while Flow kept it. Check with `flowpilot projects`, and
  delete it again if it is still listed.
- Video jobs and the commands on videos already in Flow have not been tried since the redesign.

## Flow renames or retires models

This is the one that breaks jobs most often. Model names are not stable: `Nano Banana 2` became `Nano Banana 2.1`,
and a model can disappear from the menu for a given account, plan or region.

When a job asks for a model Flow does not offer, the job fails with `option_not_available` and the message lists
every model that is actually available:

```
Flow does not offer model Nano Banana 2 with the current settings. Available: Nano Banana Pro, Nano Banana 2 Lite, Nano Banana 2.1.
```

`flowpilot models` prints the list Flow offers (read again after an hour), and is the fastest way to find a name to put in the
configuration.

A model Flow is about to retire shows a note under its name in the menu, such as `Leaving Dec 5`. The note is not part
of the name: `flowpilot models` lists the model without it, and `--model` with that name keeps working until Flow
removes it.

There is one automatic case. When the model a job uses is the one configured as default (`defaultVideoModel` or
`defaultImageModel`) and Flow offers the **next version of the same name**, FlowPilot uses that one, says so on the
job result (`note`), updates the configuration once (unless it was changed while the job ran or could not be
written, which the note also says) and writes both steps to the log. `Nano Banana 2` becomes
`Nano Banana 2.1` this way. Nothing else is guessed: `Nano Banana 2` does not become `Nano Banana Pro`, a model
without a version is not replaced, and a model asked for explicitly with `--model` is never replaced, because you
asked for that one by name.

`flowpilot doctor` reports the same thing before you spend anything: the configured model, that Flow no longer offers
it, and the successor it will use.

## One session, one job at a time

FlowPilot drives one Chrome window with one Flow session, and jobs run one at a time in a queue. A second job
submitted while one is running waits; it does not run in parallel. This is deliberate: Flow only drives one composer
at a time, and two jobs sharing the page would read each other's results.

The consequence to know: two jobs cannot shorten each other's waiting time, and a long video blocks every image
queued after it.

While a job is using the page, the commands that read Flow do not touch it: `doctor` answers without the model
check and says so, `models` shows the list already read, or fails with `job_running` when there is none yet, and
`selftest` fails with `job_running`. Run them again when the job ends. A job asked for while one of them is reading
Flow waits for it to finish; for `doctor` that is about half a minute the first time, a few seconds after.

## Media already in Flow

A job downloads the results it produced, which it finds at the top of the project's grid, where Flow shows the newest
first. Anything else already in a Flow project, a video made yesterday or an image you uploaded, is reached through
the HTTP API (`GET /media`, `POST /media/download`) or the MCP tools (`list_media`, `download_media`): the list gives
each media's id, and the download fetches it without generating anything. There is no CLI
command for it.

What to know:

- The list opens each media in Flow's viewer to read its id, so it takes about two seconds per media, and it waits
  for a running job first. Behind a long video the MCP server waits up to 45 minutes for it, but the assistant's own
  client may stop waiting sooner; asking again works.
- An image has two ids in Flow: the one in its viewer address, which the list gives and a finished job records, and
  the one the error of a failed job lists. The download accepts both, and the file name uses the one you asked with:
  `<project>-media-<id>`.
- Flow reuses titles, so the list can show two media with the same title. Use the id.

There is no automatic retry. A failed job stays failed and the queue moves on to the next one; once you know why it
failed, run it again with `flowpilot retry <id>` (`POST /jobs/:id/retry`, `retry_job`). The retry is a new job with
the same request, and it spends the credits again.

## Download quality

Without `upscale`, FlowPilot downloads the best quality your Flow plan offers: it reads Flow's download menu and
takes 4K when the plan has it, else the 1080p/2K upscale, otherwise the original. An upscale that asks for a plan
upgrade, or that Flow shows disabled, counts as missing. `original` asks for the file as generated. Downloading costs no credits on Google AI Pro, the
2K and 1080p upscales included (measured October 2026). Other plans have not been checked.

What has been measured, on the owner's plan in October 2026 only: the 2K and 1080p upscales cost no credits, 4K is
disabled, and Flow makes the upscale on request, so a download takes about 10 seconds longer for an image and up to a
minute for a video. Other plans may label, price or offer these qualities differently.

Flow sometimes offers an upscale it never delivers: the 2K of an image saved from a character's history (_Save to
projects_) never arrives, from FlowPilot or by hand. Without a quality asked for, FlowPilot waits 3 minutes, then
downloads the original and says so in the job's `note`, so such a download takes about 3 minutes longer.

A quality you ask for is the only one tried: if Flow does not offer it, shows it disabled, or offers it only after a
plan upgrade, the job fails (`download_tier_locked`, `upscale_unavailable`) instead of downloading another one, and if
Flow does not deliver it within 3 minutes, with `download_timeout`. A file
you uploaded to Flow has no quality to choose and is downloaded as it is. FlowPilot downloads from Flow's viewer; when the viewer cannot
be opened, the job fails with `viewer_not_opened`: the media stays in Flow and can be downloaded later.

A downloaded file counts only when it is on disk and not empty; otherwise the job fails with `download_failed`. When
an image job fails after finding its results in Flow (for example while downloading them), the error lists their ids (a video tile in Flow carries
no id), so they can be downloaded instead of generated again; otherwise `GET /media` or `list_media` finds them.

## Characters

- **No cost before the job.** Flow shows no cost in the character pages. On Google AI Pro characters cost no credits (measured October 2026, with the three Nano Banana
  models); the job records what the balance says it spent. Other plans have not been checked.
- **16:9 only.** A generated portrait or body is always 16:9; Flow offers no other shape there. An uploaded file or a
  project image keeps its shape.
- **A project image is chosen by title.** Flow's _Add from project_ dialog shows only titles, and Flow reuses them: a
  title two images share is refused (`media_ambiguous`). Download the image and create the character with `image`.
- **By name.** A character is found by its exact name in its project; two characters with the same name are refused
  (`character_ambiguous`): rename one of them in Flow.
- **A custom voice is named by Flow**, "`<voice>` custom": the name cannot be chosen.
- **A failed job can leave a character behind.** A job that fails after Flow created the character, for example on a
  voice that does not exist, leaves it in the project, with what the job did up to that point.
- **Some editor features are not driven**: _Create my avatar_ (a selfie video), the voice preview on its own, the
  sample prompts of _New character_ and its _Format_ button, deleting, copying and renaming characters.

## Editing, extending and continuing a video

- **The cost of an edit is known only during the job.** Flow shows it once the video is in its prompt box; the job
  reads and records it, and the question of the CLI has no figure. Edits of 4 and 5 s cost 20 credits on Google AI Pro
  (October 2026).
- **The cost of an extension is known only during the job.** Flow shows it in a tooltip of the composer's generate
  button; the job reads and records it, and the question of the CLI gives the figures of Flow's help (10 credits with
  Veo 3.1 Lite, 5 on Ultra plans). On Google AI Pro an extension cost 10 (October 2026).
- **A trim made in Flow's viewer stays on the video.** Flow then treats the video as the trimmed part only, also when
  it is edited: the segment of an edit counts from the start of that part.
- **Only Veo clips can be extended.** Flow refuses the others ("Only Veo-generated videos can be extended"), and the
  job fails with `extend_unavailable` before anything is spent. `continue` works for every video.
- **Scenes.** Flow makes a scene from a video's viewer only by adding a second clip: `scene-new` adds the video after
  itself and removes the copy. "Select media" shows the videos by title only; FlowPilot tells them apart by the
  thumbnail of the video's viewer. A file is added by its name: an upload with the same name already in the project
  is used instead of uploading the file again. Flow saves the order and the trims of a scene a few seconds after they
  are made; a move is checked by the lengths of the clips, so swapping two clips of the same length cannot be checked.
- **An edit changes the newest version.** Flow keeps the versions of a video in its history and edits the newest; the
  edited version is saved as a media of its own, so the video it came from keeps all its versions too.
- **The upscale of an edit is not ready at once.** Right after the edited version is saved, Flow does not deliver its
  1080p upscale: without a quality asked for, the job downloads the original after 3 minutes and says so in `note`. A
  later download of the same media gets the upscale.
- **A scene comes in one quality.** Flow exports a scene in one quality only (720p in our tests), so an extension has
  no `upscale`, and downloading a scene by id with an `upscale` other than "original" fails.
- **What stays in the project.** An edit leaves the new version in the history of the video and its saved copy; an
  extension or a clip added leaves a scene; a file added leaves its upload; a continuation leaves the saved frame ("Saved frame from `<title>`") and the uploaded copy
  of it used as the start frame.
- **A failed edit** has not been seen yet: how Flow shows it is not known. A job that fails after the submit says that
  credits were spent and gives the address of the video in Flow.

## The project grid must show the newest first

A job takes its results from the top of the project's grid, because in a project with many media Flow draws only part
of the grid and keeps changing which part, so older media keep appearing on the page. If the grid is sorted
otherwise (Flow's _Filtering and sorting options_), the new result is not at the top and the job ends with
`generation_timeout`, although Flow made it: download it with `POST /media/download` or `download_media`.

## A result Flow made but did not show

Once, in October 2026, an image job ended with `generation_timeout` after 15 minutes although Flow had generated the
image: it was in the project, but FlowPilot never saw it appear on the page. Image jobs ran fine on the next five
attempts, and the cause is not known. If it happens, the credits are already spent and the media is in Flow:
download it with `POST /media/download` or `download_media` instead of generating it again.

## Flow's Agent mode must be off

Flow's Agent mode replaces the prompt composer FlowPilot drives. When it is on, or its chat panel is open, FlowPilot
closes the panel and turns Agent mode off with the _Flow Agent_ switch before reading models or running a job. The
switch holds for the whole Flow account, so Agent mode stays off in every project until you turn it on again. When it cannot, the job stops with
`agent_mode_on` instead of touching a page that is not the one it was written for: turn it off in Flow, then run the
job again. `flowpilot selftest` checks it without spending credits.

## Flow is driven in English

Flow follows the Google account language, and the selectors expect the English interface, so FlowPilot opens Flow with
`hl=en`. The language of FlowPilot's own messages is separate and is set by the `locale` configuration key or the
`FLOWPILOT_LANG` environment variable.

## The service stops when idle

The service shuts down after `idleMinutes` without traffic (30 by default, `0` disables it) and closes the Chrome it
opened. The CLI and the MCP server start it again on the next command, so nothing has to be kept running by hand;
the first command after the pause takes a few seconds longer while Chrome starts.

Every CLI command and MCP tool call that talks to the service gives up if the service does not answer (60 seconds for the plain requests,
300 for the ones that drive Chrome, 45 minutes for the media and character lists, which wait for a running job) and says so, instead
of waiting forever.

## Chrome on the FlowPilot profile

If you open Chrome yourself on the FlowPilot profile, FlowPilot will not use that window: Chrome only opens a
debugging port when it starts, and a second launch on the same profile only opens a tab in the window already
running. FlowPilot closes that Chrome, reopens the same profile with a debugging port, and tells you it did:

```
Chrome was already open on the profile, so FlowPilot closed it and reopened it with a debugging connection.
```

Tabs open in that window are lost. `flowpilot doctor` reports the same thing, so run it after opening the profile by
hand to see what FlowPilot did about it.

## Credits are Flow's decision

FlowPilot has no credit limit of its own: the only cap is the account's balance, which Flow enforces. The CLI tells the
cost before a job that spends credits and asks; it reckons it from the models Flow lists, and when the request leaves
the model, resolution or duration to Flow's own selection it can only give a range. FlowPilot reads the cost Flow shows
for the chosen settings and records it. After the job it reads the balance, and when it knows the balance from before
(the last one it read, after the previous job or from `flowpilot credits`) it records the difference as what the job
spent; the monthly total counts that figure. The
difference is all FlowPilot sees: credits spent in Flow by hand, or by another installation, between the two readings
are counted as spent by the job. The first job after the service starts has no balance from before, unless
`flowpilot credits` read one, and a balance that went up (new monthly credits, a top-up) is not counted. Flow is what charges the account, and it can change prices and plans: the costs in the
README are the ones observed in October 2026, not a promise. `flowpilot credits` shows what has been spent and the
balance.

## References and uploads

Reference images, start frames and end frames are uploaded through the Flow page, so they are subject to Flow's own
limits on number, size and format. Google's rights confirmation dialog is accepted automatically
(`acceptUploadRights`, on by default); if you turn it off, FlowPilot cancels the dialog and the job fails with
`upload_rights_not_accepted`.
