export default {
  "http.unauthorized": "Token API mancante o non valido",
  "http.badHost":
    "Header Host non previsto: la richiesta deve puntare a 127.0.0.1 o localhost sulla porta del servizio",
  "http.notFound": "Non trovato",
  "http.badJson": "Il corpo della richiesta non è JSON valido",
  "http.bodyTooLarge": "Il corpo della richiesta è troppo grande (limite 1 MB)",
  "http.valueRequired": 'Il corpo della richiesta deve essere {"value": string}',
  "http.projectAndNewProject": "Usa solo uno fra project e newProject",
  "http.confirmRequired": `L'eliminazione non si può annullare: invia {"confirm": true}`,
  "http.extendNoUpscale": "Un'estensione non ha upscale: Flow esporta la scena in una sola qualità",
  "http.addClipOneSource": "Usa esattamente uno fra media e file",
  "http.sceneNothing": "Indica cosa cambiare: trim, move, remove, title o ratio",
  "http.sceneTrimNothing": "trim vuole start o end, i secondi da togliere",
  "http.characterOneSource": "Usa solo uno fra description, image e fromMedia",
  "http.characterNewProject":
    "newProject va solo con un personaggio nuovo (description, image o fromMedia)",
  "http.characterNothing":
    "Indica cosa fare: description, image o fromMedia per un personaggio nuovo, oppure change, body, info o voice per uno esistente",
  "http.characterVoiceLine": "voiceLine e voiceStyle richiedono voice, la voce da cui partono",
} as const;
