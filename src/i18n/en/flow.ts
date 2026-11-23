export default {
  "session.chromeNotFound":
    "Google Chrome was not found. Tried: {tried}. Install Chrome or set FLOWPILOT_CHROME_PATH to its executable.",
  "session.noDebugPort":
    "Chrome did not open a debugging port for the profile {profileDir}. Close every Chrome window using that profile and try again.",
  "session.connectFailed":
    "Could not connect to Chrome on port {port}. Run the login command, sign in, then try again. ({reason})",
  "session.statusConnected": "Chrome is running and FlowPilot is connected.",
  "session.statusRestarted":
    "Chrome was already open on the profile, so FlowPilot closed it and reopened it with a debugging connection.",
  "session.statusRunning":
    "Chrome is running on the profile but no debugging connection is available.",
  "session.statusStopped": "Chrome is not running on the profile.",
  "nav.projectNotFound": "No Flow project matches {project}.",
  "nav.projectNotOpened": "Flow did not open a project page.",
  "nav.noProjects": "Flow has no project yet.",
  "nav.projectNotRenamed": "Flow did not save the name {name} for the new project.",
  "nav.projectNotDeleted": "Flow still lists the project {name} after deleting it.",
  "nav.projectsUnavailable":
    'Flow shows "Error loading projects" on its home, even after reloading it. Try again in a minute.',
  "models.settingsNotOpen": "The Flow settings popover did not open.",
  "models.menuNotOpen": "The Flow model menu did not open.",
  "gen.settingsNotApplied": "Flow did not apply the requested settings: {details}.",
  "gen.settingsMismatch": "{field} should be {wanted} but is {actual}",
  "gen.optionNotAvailable":
    "Flow does not offer {field} {wanted} with the current settings. Available: {offered}.",
  "gen.noneOffered": "none",
  "gen.agentModeOn": "Flow's Agent mode is on and could not be turned off.",
  "gen.creditsUnreadable": "Could not read the credit cost from Flow.",
  "gen.referencesNotCleared":
    "Could not remove the references left in the prompt area by a previous job.",
  "gen.promptNotSet": "The prompt box is empty after typing the prompt.",
  "gen.submitNotReady": "The Start generation button did not become enabled.",
  "gen.timeout": "Flow did not finish the generation in {minutes} minutes.",
  "gen.rateLimited": "Flow reported unusual activity or a rate limit. Wait a while and try again.",
  "gen.creditsExhausted": "Flow reports that the account is out of credits.",
  "gen.blocked": "Flow refused the prompt (content policy).",
  "gen.failed": "Flow reported that the generation failed.",
  "gen.failedAfterSubmit":
    "{reason} The generation was submitted and credits were spent; it exists in Flow: {url}",
  "gen.failedAfterSubmitMedia":
    "{reason} The generation was submitted and credits were spent; it exists in Flow: {url}. Download by media id instead of generating again: {media}",
  "refs.fileNotFound": "Input file not found: {path}.",
  "refs.framesVideoOnly": "Start and end frames are only available for video.",
  "refs.framesExclusive": "Frames cannot be combined with ingredients or characters.",
  "refs.dialogNotOpen": "The Flow add media dialog did not open.",
  "refs.framePanelNotOpen": "The Flow frame picker did not open or did not close.",
  "refs.framePanelNoSearch":
    "The asset selection panel in Flow does not allow searching project assets.",
  "refs.searchFillFailed": "Could not enter the asset name in the Flow search box.",
  "refs.frameNotFilled": "The {slot} frame slot is still empty after selecting the image.",
  "refs.uploadFailed": "Flow did not accept the uploaded file {path}.",
  "refs.characterNotFound": "No saved Flow character is named {name}.",
  "refs.assetNotFound": "Asset '{name}' was not found in project assets.",
  "refs.notAttached": "Expected {expected} new references in the prompt area but found {found}.",
  "refs.rightsNotAccepted":
    "Flow asks to confirm the rights to the uploaded file {path}, but acceptUploadRights is off. Run: flowpilot config set acceptUploadRights true",
  "rename.failed": "Flow did not rename these results, whose files are saved anyway: {names}.",
  "download.viewerNotOpened": "Flow did not open the result viewer.",
  "download.tierLocked":
    "Flow does not let this account download the requested quality: it shows it disabled or asks for a plan upgrade.",
  "download.upscaleUnavailable":
    "The requested download quality ({quality}) could not be downloaded. The original is still in Flow at {url}.",
  "download.noSource": "Could not find the media file of a result.",
  "download.fileMissing": "The downloaded file {path} is missing or empty.",
  "download.mediaNotFound": "Flow shows no media with id {id} in project {project}.",
  "download.timeout": "Flow did not deliver the download ({quality}) within 3 minutes.",
  "download.originalInstead":
    "Flow never delivered the best quality of these files, so they were downloaded as originals: {files}.",
  "download.sceneTimeout": "Flow did not deliver the scene within 5 minutes.",
  "edit.notAVideo":
    "The media {id} is not a video: only a video can be edited, extended or continued.",
  "edit.composerMissing": "Flow did not show the edit composer of the video.",
  "edit.extendMenuMissing": "Flow did not show Extend in the Add clip menu of the video.",
  "edit.extendUnavailable": "Flow cannot extend this video: {reason}",
  "edit.extendNotStarted": "Flow did not open the scene of the extension.",
  "edit.notAtEnd": "Flow did not move the player to the last frame of the video.",
  "edit.frameNotSaved": "Flow did not save the last frame of the video in the project.",
  "edit.failedAfterSubmit":
    "{reason} The change was submitted and credits were spent; it exists in Flow: {url}. Download it by media id instead of changing the video again.",
  "edit.noSuchClip": "The scene has {count} clips: there is no clip {n}.",
  "edit.pickerNotOpened": `Flow did not open "Select media" from the clip's "+".`,
  "edit.clipNotInPicker": '"Select media" does not show the video {title}.',
  "edit.clipNotAdded": "Flow did not add the clip to the scene.",
  "edit.noThumbnail":
    'Flow did not show the thumbnail of the video, which tells it apart in "Select media".',
  "edit.wrongClip": "Flow selected another clip than clip {n}: nothing was added.",
  "edit.clipNotSelected": "Flow did not select clip {n} of the scene.",
  "edit.tooLong":
    "Flow edits at most {max} s of a video: choose the segment to edit with from and to (--from and --to).",
  "edit.segmentInvalid":
    "The video lasts {length} s: the segment from {from} s to {to} s must end within it and last at most {max} s.",
  "edit.segmentNotSet": "Flow did not trim the video to the segment asked.",
  "edit.videoNotInPanel": 'The "+" panel of the prompt box does not show the video {title}.',
  "edit.mediaIdMissing": "Could not determine the media ID of the edited video.",
  "edit.followUpNoSegment":
    "Follow-up edits do not support specifying time segments (--from/--to).",
  "edit.followUpNotSelected": "Could not select the latest history turn for follow-up edit.",
  "edit.noHistory": "No history steps found to continue from.",
  "scene.notFound": "Flow shows no scene with id {id} in project {project}.",
  "scene.noScale": "Could not read the time scale of the scene's timeline.",
  "scene.trimTooLong": "Clip {n} lasts {seconds} s: the trim would leave nothing of it.",
  "scene.notTrimmed": "Flow did not trim clip {n} by the seconds asked.",
  "scene.notMoved": "Flow did not move clip {from} to position {to}.",
  "scene.notRemoved": "Flow did not remove clip {n}.",
  "scene.notSaved": "Flow did not save the changes to the scene.",
  "character.notOpened": "Flow did not open the character editor.",
  "character.noImage": "Flow did not give the new character an image.",
  "character.versionNotShown": "Flow did not show the new version of the character's image.",
  "character.notSaved": "Flow does not list the character {name} in the project after saving it.",
  "character.ambiguous":
    "The project has more than one character named {name}: rename one of them in Flow.",
  "character.mediaNotFound": "The project has no image titled {title}.",
  "character.mediaAmbiguous":
    "The project has more than one image titled {title}: download the one you want and use it as the image to upload.",
  "character.voiceDialogNotOpen": 'The Flow dialog "Select a voice" did not open.',
  "character.voiceNotFound": "Flow offers no voice named {voice}.",
  "character.voiceNotSaved": "Flow did not let FlowPilot save the custom voice made from {voice}.",
  "character.voiceNotSet": "Flow does not show the voice {voice} on the character.",
  "balance.unreadable": "Could not read the credit balance from Flow's account panel.",
  "driver.notSignedIn": "Chrome is connected but not signed in to Flow. Run the login command.",
  "driver.jobRunning": "A job is using Flow right now: try again when it ends.",
  "driver.modelsCheckedLater": "A job is running: the configured models are checked once it ends.",
  "driver.fatal": "FlowPilot service failed: {reason}",
} as const;
