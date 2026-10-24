export default {
  "http.unauthorized": "Missing or invalid API token",
  "http.badHost":
    "Unexpected Host header: the request must target 127.0.0.1 or localhost on the service port",
  "http.notFound": "Not found",
  "http.badJson": "Request body is not valid JSON",
  "http.bodyTooLarge": "Request body is too large (limit 1 MB)",
  "http.valueRequired": 'Request body must be {"value": string}',
  "http.projectAndNewProject": "Use only one of project and newProject",
  "http.confirmRequired": 'Deleting cannot be undone: send {"confirm": true}',
  "http.extendNoUpscale": "An extension has no upscale: Flow exports the scene in one quality only",
  "http.addClipOneSource": "Use exactly one of media and file",
  "http.sceneNothing": "Say what to change: trim, move, remove, title or ratio",
  "http.sceneTrimNothing": "trim needs start or end, the seconds to cut",
  "http.characterOneSource": "Use only one of description, image and fromMedia",
  "http.characterNewProject":
    "newProject only goes with a new character (description, image or fromMedia)",
  "http.characterNothing":
    "Say what to do: description, image or fromMedia for a new character, or change, body, info or voice for an existing one",
  "http.characterVoiceLine": "voiceLine and voiceStyle need voice, the voice they start from",
} as const;
