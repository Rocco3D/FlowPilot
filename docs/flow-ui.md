# What FlowPilot drives in Flow

FlowPilot has no Flow API: it opens the Flow web interface in your own signed-in Chrome and works on the page like a
person would. This is what it touches, what it assumes about it, and what to check when Google changes the layout.

## The pages

- **Home** (`https://flow.google.com/?hl=en`): where the sign-in state is read from. Signed in means the _New project_
  button or the prompt box is visible, not signed in means the _Sign in_ button is. The home can open on its _Quick
  Flows_ tab, which hides _New project_ and the projects: FlowPilot then switches to the _Projects_ tab, and Flow
  remembers that choice in the Chrome profile.
- **Project grid**: projects are found by their `/project/<uuid>` links, once the page's loading indicator is gone, in Flow's order, which is by creation, not by
  last use. A job without a project opens the first project on the grid, or creates one when the grid is empty. A job
  with a new project clicks _New project_ and, when a name is given, types it in the project title. When the home shows
  _Error loading projects_, FlowPilot reloads it, at most twice, instead of reading an empty grid; Flow shows that
  message when the home is reloaded right after a deletion.
- **Deleting a project**: _Delete project_ on the project's card, then _Delete project_ in Flow's confirmation dialog
  ("Are you sure you want to delete this project?"). Flow drops the card from the open home, which FlowPilot waits for
  without reloading the page.
- **Project page** (the composer): where a job runs.
- **Media viewer** (`/project/<project>/edit/<id>`): one media of the project, opened by clicking it or straight from
  its address. It has a _Download media_ button, a rail with the thumbnails of the media around the one open, and controls
  that tell the type: _Save frame_ for a video, the cropping button for an image. A media's versions are in its
  history, each with a _More options_ menu (_Save to projects_, _Download_) shown while the pointer is on the version.
  A video's viewer has an edit composer (_Describe how to edit this video…_, Omni 1.1 Flash, no cost shown), the
  player's _Skip to next clip_, which parks it on the last frame, and _Add clip_, whose _Extend (Veo 3.1 - Lite)_ item
  turns the composer into _What happens next?_; Flow disables it for videos not made with Veo, with the reason in its
  tooltip.
- **Scene viewer** (`/project/<project>/scene/<id>`): a timeline of clips, where a clip still being generated is a
  placeholder, and _Download scene_, which joins the clips into one video. The selected clip shows a "+" (_Add clip_,
  with _Add clip_ and _Extend (Veo 3.1 - Lite)_) and trim handles on both ends; a clip is moved by dragging it and
  removed from its right-click menu (_Delete_). The scene's title is editable and _Toggle aspect ratio_ switches it
  between 9:16 and 16:9. _Add clip_ opens _Select media_: the project's videos by title, _Upload media_ and _Add
  media_. A video's id opened as a scene makes Flow show "Something went wrong".
- **New character** (`/project/<project>/character`): a description field (_Describe your character…_), the image
  model button, _Start generation_, _Upload_ and _Add from project_ (a _Select media_ dialog that shows the project's
  images by title only). The project sidebar's _Characters_ button opens it when the project has no characters;
  otherwise it shows only the characters on the grid.
- **Character editor** (`/project/<project>/character/<id>`): the name, the voice button (_Select a voice_, or the
  voice with _Remove_), _Character info_, the image shown with _Download image_ above it, the _Portrait_ and _Body_ tabs
  (_Create body_ while there is no body), the field _What do you want to change?_, the history of the versions of the
  tab open, and _Done_, which goes back to the project.

`hl=en` is forced on every Flow URL. Flow follows the Google account language, and the selectors expect the English
interface.

## The elements

Every selector lives in `src/flow/selectors.ts`, with a description of what it locates and a list of fallbacks. Each one
is a CSS selector plus visible text, an accessible name, or a placeholder, because Flow rebuilds its DOM often.

What a job needs on the project page:

| Element                                                                                                                       | Used for                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Project title field (`Editable text`)                                                                                         | Naming a new project; Flow then shows the name in the tab title             |
| Prompt box                                                                                                                    | Clearing the composer, typing the prompt                                    |
| Submit button                                                                                                                 | Starting the generation, and waiting for it to become available again       |
| Settings trigger                                                                                                              | The summary line of the current settings (`Video · 720p · 8s crop_16_9 x1`) |
| Mode buttons                                                                                                                  | Video or image mode                                                         |
| Model dropdown (_Select model family_) and menu items                                                                         | Reading the available models and choosing one                               |
| Output chips (`x1`–`x4`), resolution chips (`720p`, `1080p`), duration chips (`4s`), thinking chips (`Low`, `Medium`, `High`) | Reading and setting the options currently in effect                         |
| Ratio chips (video), _Aspect ratio_ menu (image), _Length_ slider                                                             | Setting the ratio and the length                                            |
| Credit line (`Use N credits`)                                                                                                 | The cost, read before submitting                                            |
| Add media dialog, ingredient chips, frame slots                                                                               | Reference images, characters, start and end frames                          |
| Viewer _Download media_ button                                                                                                | Downloading each result                                                     |
| Quality menu (`1K Original size`, `2K Upscaled`, `720p Original size`, `1080p Upscaled`, `4K Upscaled`)                       | Choosing the download quality                                               |
| Viewer thumbnail rail                                                                                                         | Listing the media of a project                                              |
| Result _More options_ menu, _Rename_ item, title field being edited                                                           | Renaming a result in Flow, when the job asks for it                         |
| Ingredients panel _Characters_ tab and its _Select project_ picker                                                            | Characters, from the project of the job or from another one                 |

What a character job needs on the character pages: the fields, buttons and tabs listed above, the image model menu,
the _Select media_ dialog, the _Select a voice_ dialog (search, the voices, _Sample dialogue_, _Customize performance_,
_Preview_, _Save new voice_, _Add to character_), the history versions (`data-media-id`) and the progress of a
generation (`47%`).

## How a job runs

1. Open the project page, make sure Agent mode is off, and clear the composer.
2. Read the settings that are in effect, apply what the request asks for, then read them again and compare. Any
   difference stops the job with `settings_not_applied` **before** anything is submitted.
3. Read the cost and check it against your limits.
4. Upload the references, type the prompt, submit.
5. Wait for the results at the top of the grid, where Flow shows the newest first: the job is done when the first
   results, as many as it asked for, are all missing from what was on the page before submitting, matched by their
   `data-media-id` or, for a video, which has none, by its thumbnail address. Only the top counts because in a large
   project Flow draws just part of the grid and draws other older results later: they are new to the page, not to the
   project. A grid sorted otherwise than newest first is not supported: the job ends with `generation_timeout`.
6. Open each result in the viewer and download it from _Download media_ at the quality asked for, or by default at
   the best the plan offers (4K, else the 1080p/2K upscale, else the original), write a JSON summary next to it,
   record what was spent.

A character job opens _New character_ to create the character, or the editor of the character from its tile, then
writes the name, _Character info_ and the voice, generates the changes to the portrait and the body and makes each new
version the character's, downloads the images with _Download image_, saves with _Done_ and loads the project again to
check that the character is there by its name.

An edit follows Flow's help: on the project page it sets Omni 1.1 Flash, opens "+" (_Add ingredients to the prompt
box_), searches the video by title and recognises it by its preview, which plays the video's thumbnail id. A click on
an option selects it and shows its trimming window; a click on the selected one adds it at once, untrimmed, so the
selected one is never clicked. The trimming window (`flow-video-trimmer-timeline`) opens on the first 10 s of the
video: its box (`.timeline-trim-box`) stays at the left and the strip of frames moves under it, so the segment starts
at the box's offset in the strip; the handles `.timeline-handle-start` and `.timeline-handle-end` move its start and
its end. _Add to prompt_ adds the video, and the settings then say _Length based on ingredient_ and show the cost. The
prompt is sent with _Generate_, and Flow makes a new video on the grid, downloaded as a job's result. An extension selects the last clip, opens its "+", _Extend_, submits and waits in the scene
viewer for the new clip. A clip added opens the "+" of the clip it follows, _Add clip_, picks the video in _Select
media_ (or uploads the file) and presses _Add media_. A continuation parks the player on the last frame, presses _Save
frame_, downloads the saved image from its viewer, opened from the grid, and runs a video job with it as the start
frame. A change to a scene drags clips and trim handles with the mouse, then opens the scene again until Flow shows
the change saved.

Step 2 is the reason FlowPilot is careful about the model: the model actually in effect is compared with the one
asked for, so a request that silently ran with another model is a failure, not a result.

## What the page does that matters

- **The _Flow Agent_ switch** next to the composer turns Agent mode on for the whole account, not one project. While
  it is on, the classic settings are hidden: FlowPilot turns it off, and it stays off.
- **A model Flow is retiring** has a note under its name in the model menu (`Leaving Dec 5`), in its own element.
  FlowPilot reads the name without it, the way the model dropdown shows it once the model is selected.
- **The length of a video** is set in one of three ways, depending on the model: duration chips, a _Length_ slider
  (Omni 1.2 Flash, 3 to 10 seconds), or nothing at all for a model with a single length, such as Veo 3.1 - Lite
  (8 seconds), whose length shows only in the settings trigger. A length the model does not have fails with
  `option_not_available`, which names the lengths it has.
- **The ratio of an image** is chosen from the _Aspect ratio_ menu, which lists more ratios than FlowPilot reads back
  from the settings trigger: FlowPilot accepts 16:9, 9:16, 4:3, 1:1 and 3:4, and `flowpilot models` lists only those.
- **A video that fails** shows "Sorry, this video failed to generate." inside its own tile, not in a banner: a new
  tile with that text ends the job with `generation_failed`.
- **The quality menu ignores the mouse** on its upscaled items: a click does nothing. FlowPilot selects the item from
  the keyboard, which works for every item.
- **A quality the plan does not include** is marked _Upgrade_, shown disabled, or missing. FlowPilot never picks it:
  without a quality asked for, it takes the next one down.
- **A file you uploaded** has no quality menu: _Download media_ downloads it as it is.
- **The grid unmounts** the media that scroll out of view, and a video tile carries no media id. The media list walks
  the viewer's rail instead, one thumbnail after the other, because the rail renders only the thumbnails around the
  media open. Each id comes from the viewer's address.
- **Right after a generation**, the viewer opened from the media's address keeps _Download media_ disabled; opened by
  clicking the result on the grid, it has the button enabled at once. A job opens its results by clicking them.
- **An image has two ids**: the one in its viewer address, which the media list gives and a job records, and the one
  on its image in the project grid (`data-media-id`), which the error of a failed job lists. The viewer opens from
  either.
- **A character's tile on the grid** opens its editor, not the viewer: the media list skips it.
- **The character editor saves a version when it is clicked in the history**, at once, but only when it is not the
  version shown. A new version is shown but not saved, so FlowPilot clicks another version first, then the new one.
  Name, _Character info_ and voice are saved by Flow as they are written.
- **The buttons over the character's image** take a click only while the pointer is on the image.
- **A custom voice** can be saved only after _Preview_ has made a sample: _Save new voice_ shows at once but stays
  disabled until then. Flow names it "`<voice>` custom".
- **The project picker of the ingredients panel ignores the mouse** on its options, like the quality menu: FlowPilot
  picks the project from the keyboard.
- **A generated portrait or body is always 16:9.** An uploaded file or a project image keeps its shape.
- **The 2K upscale of an image saved from a character's history** is offered but never delivered: without a quality
  asked for, FlowPilot downloads the original after 3 minutes and says so in the job's `note`.
- **The timeline draws its clips again** while it loads their frames: a click meanwhile lands on another clip.
  FlowPilot waits for the frames and checks which clip is selected before using its "+".
- **A mouse click on an item of a clip's "+" menu** also reaches the timeline under the menu and selects the first
  clip, which the new clip would then follow: FlowPilot clicks those items in the page instead.
- **In _Select media_ a click selects a video and a second click on the selected one adds it at once.** The preview of
  the selected video plays `/video/<id>`, where the id is the thumbnail of that video in its viewer: that is how
  FlowPilot tells apart videos with the same title. An upload shows at once as _Uploading_, and _Add media_ pressed
  before it is done adds nothing.
- **The version and the saved frame menus** (_More options_ of a version in the history) show only while the pointer
  is on the version's image or video.
- **A page loaded again without `hl=en`** comes back in the account's language: FlowPilot loads Flow addresses with
  `hl=en`, never with a plain reload.

## What it does not do

- **Agent mode**: not driven. The _Flow Agent_ switch is turned off, and if it cannot be the job fails with
  `agent_mode_on`.
- **Renaming results in Flow** without being asked: Flow reuses titles and makes them unreadable, and a job renames its
  results to `<project>-<file>` only with `renameInFlow`. On the grid, the _More options_ button of a result shows
  only while the pointer is on its tile; _Rename_ turns its title into a field, and the new title is saved with Enter.
- **Batch jobs**: one job per project page state, one at a time.

## When Flow changes

Run the self-test:

```bash
flowpilot selftest
```

It spends no credits. It checks the sign-in state, opens a project, checks that Agent mode is off, reads the model
menu, and waits for each selector to be visible, reporting each one by name:

```json
{
  "ok": false,
  "checks": [{ "name": "selector:modelMenuItems", "ok": false, "detail": "..." }]
}
```

A failing `selector:<name>` line means that element cannot be found any more: the fix is in `selectors.ts`, adding a
fallback that matches the new markup. `flowpilot doctor` is the lighter check: Chrome, the connection, the sign-in,
the version, and whether the configured models are still offered.
