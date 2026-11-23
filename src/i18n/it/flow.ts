export default {
  "session.chromeNotFound":
    "Google Chrome non è stato trovato. Tentato: {tried}. Installa Chrome o imposta FLOWPILOT_CHROME_PATH al suo eseguibile.",
  "session.noDebugPort":
    "Chrome non ha aperto una porta di debug per il profilo {profileDir}. Chiudi tutte le finestre di Chrome che usano quel profilo e riprova.",
  "session.connectFailed":
    "Non riesco a connettermi a Chrome sulla porta {port}. Esegui il comando di accesso, accedi, poi riprova. ({reason})",
  "session.statusConnected": "Chrome è in esecuzione e FlowPilot è collegato.",
  "session.statusRestarted":
    "Chrome era già in esecuzione sul profilo, quindi FlowPilot lo ha chiuso e riaperto con una connessione di debug.",
  "session.statusRunning":
    "Chrome è in esecuzione sul profilo ma non è disponibile alcuna connessione di debug.",
  "session.statusStopped": "Chrome non è in esecuzione sul profilo.",
  "nav.projectNotFound": "Nessun progetto Flow corrisponde a {project}.",
  "nav.projectNotOpened": "Flow non ha aperto una pagina di progetto.",
  "nav.noProjects": "Flow non ha ancora nessun progetto.",
  "nav.projectNotRenamed": "Flow non ha salvato il nome {name} per il nuovo progetto.",
  "nav.projectNotDeleted": "Flow elenca ancora il progetto {name} dopo averlo eliminato.",
  "nav.projectsUnavailable":
    'Flow mostra "Error loading projects" nella home, anche dopo averla ricaricata. Riprova fra un minuto.',
  "models.settingsNotOpen": "Il popover delle impostazioni di Flow non si è aperto.",
  "models.menuNotOpen": "Il menu del modello di Flow non si è aperto.",
  "gen.settingsNotApplied": "Flow non ha applicato le impostazioni richieste: {details}.",
  "gen.settingsMismatch": "{field} dovrebbe essere {wanted} ma è {actual}",
  "gen.optionNotAvailable":
    "Flow non offre {field} {wanted} con le impostazioni attuali. Disponibili: {offered}.",
  "gen.noneOffered": "nessuno",
  "gen.agentModeOn": "La modalità Agent di Flow è attiva e non è stato possibile disattivarla.",
  "gen.creditsUnreadable": "Non riesco a leggere il costo dei crediti da Flow.",
  "gen.referencesNotCleared":
    "Impossibile rimuovere i riferimenti lasciati nell'area del prompt da un job precedente.",
  "gen.promptNotSet": "La casella del prompt è vuota dopo aver digitato il prompt.",
  "gen.submitNotReady": "Il pulsante Avvia generazione non è diventato abilitato.",
  "gen.timeout": "Flow non ha completato la generazione in {minutes} minuti.",
  "gen.rateLimited":
    "Flow ha segnalato un'attività insolita o un limite di velocità. Attendi un po' e riprova.",
  "gen.creditsExhausted": "Flow segnala che l'account è senza crediti.",
  "gen.blocked": "Flow ha rifiutato il prompt (politica sui contenuti).",
  "gen.failed": "Flow ha segnalato che la generazione non è riuscita.",
  "gen.failedAfterSubmit":
    "{reason} La generazione è stata inviata e i crediti sono stati spesi; esiste in Flow: {url}",
  "gen.failedAfterSubmitMedia":
    "{reason} La generazione è stata inviata e i crediti sono stati spesi; esiste in Flow: {url}. Scaricala con l'identificativo del media invece di generarla di nuovo: {media}",
  "refs.fileNotFound": "File di input non trovato: {path}.",
  "refs.framesVideoOnly": "I fotogrammi iniziale e finale sono disponibili solo per i video.",
  "refs.framesExclusive": "I fotogrammi non si possono combinare con ingredienti o personaggi.",
  "refs.dialogNotOpen": "La finestra Flow per aggiungere i media non si è aperta.",
  "refs.framePanelNotOpen": "Il selettore di fotogrammi di Flow non si è aperto o non si è chiuso.",
  "refs.framePanelNoSearch":
    "Il pannello di selezione degli asset in Flow non consente la ricerca degli asset del progetto.",
  "refs.searchFillFailed": "Impossibile digitare il nome dell'asset nel campo di ricerca di Flow.",
  "refs.frameNotFilled":
    "Lo slot del fotogramma {slot} è ancora vuoto dopo aver scelto l'immagine.",
  "refs.uploadFailed": "Flow non ha accettato il file caricato {path}.",
  "refs.characterNotFound": "Nessun personaggio Flow salvato si chiama {name}.",
  "refs.assetNotFound": "L'asset '{name}' non è stato trovato tra gli asset del progetto.",
  "refs.notAttached":
    "Mi aspettavo {expected} nuovi riferimenti nell'area del prompt ma ne ho trovati {found}.",
  "refs.rightsNotAccepted":
    "Flow chiede di confermare i diritti sul file caricato {path}, ma acceptUploadRights è disattivato. Esegui: flowpilot config set acceptUploadRights true",
  "rename.failed":
    "Flow non ha rinominato questi risultati, i cui file sono comunque salvati: {names}.",
  "download.viewerNotOpened": "Flow non ha aperto il visualizzatore dei risultati.",
  "download.tierLocked":
    "Flow non permette a questo account di scaricare la qualità richiesta: la mostra disattivata o chiede di passare a un piano superiore.",
  "download.upscaleUnavailable":
    "Non sono riuscito a scaricare la qualità richiesta ({quality}). L'originale è ancora in Flow all'indirizzo {url}.",
  "download.noSource": "Non riesco a trovare il file multimediale di un risultato.",
  "download.fileMissing": "Il file scaricato {path} manca o è vuoto.",
  "download.mediaNotFound": "Flow non mostra nessun media con id {id} nel progetto {project}.",
  "download.timeout": "Flow non ha consegnato il download ({quality}) entro 3 minuti.",
  "download.originalInstead":
    "Flow non ha mai consegnato la qualità migliore di questi file, quindi sono stati scaricati come originali: {files}.",
  "download.sceneTimeout": "Flow non ha consegnato la scena entro 5 minuti.",
  "edit.notAVideo":
    "Il media {id} non è un video: solo un video si può modificare, estendere o continuare.",
  "edit.composerMissing": "Flow non ha mostrato il compositore di modifica del video.",
  "edit.extendMenuMissing": "Flow non ha mostrato Extend nel menu Add clip del video.",
  "edit.extendUnavailable": "Flow non può estendere questo video: {reason}",
  "edit.extendNotStarted": "Flow non ha aperto la scena dell'estensione.",
  "edit.notAtEnd": "Flow non ha portato il player sull'ultimo fotogramma del video.",
  "edit.frameNotSaved": "Flow non ha salvato nel progetto l'ultimo fotogramma del video.",
  "edit.failedAfterSubmit":
    "{reason} La modifica è stata inviata e i crediti sono stati spesi; esiste in Flow: {url}. Scaricala con l'identificativo del media invece di modificare di nuovo il video.",
  "edit.noSuchClip": "La scena ha {count} clip: non c'è la clip {n}.",
  "edit.pickerNotOpened": 'Flow non ha aperto "Select media" dal "+" della clip.',
  "edit.clipNotInPicker": '"Select media" non mostra il video {title}.',
  "edit.clipNotAdded": "Flow non ha aggiunto la clip alla scena.",
  "edit.noThumbnail":
    'Flow non ha mostrato la miniatura del video, che lo distingue in "Select media".',
  "edit.wrongClip": "Flow ha selezionato una clip diversa dalla {n}: non è stato aggiunto niente.",
  "edit.clipNotSelected": "Flow non ha selezionato la clip {n} della scena.",
  "edit.tooLong":
    "Flow modifica al più {max} s di un video: scegli il tratto da modificare con from e to (--from e --to).",
  "edit.segmentInvalid":
    "Il video dura {length} s: il tratto da {from} s a {to} s deve finire entro la sua durata e durare al più {max} s.",
  "edit.segmentNotSet": "Flow non ha tagliato il video al tratto richiesto.",
  "edit.videoNotInPanel": 'Il pannello "+" del prompt box non mostra il video {title}.',
  "edit.mediaIdMissing": "Impossibile determinare l'ID media del video modificato.",
  "edit.followUpNoSegment":
    "Le modifiche follow-up non supportano la specifica di segmenti temporali (--from/--to).",
  "edit.followUpNotSelected":
    "Impossibile selezionare l'ultimo turno della cronologia per la modifica follow-up.",
  "edit.noHistory": "Nessun passaggio della cronologia trovato da cui proseguire.",
  "scene.notFound": "Flow non mostra nessuna scena con id {id} nel progetto {project}.",
  "scene.noScale": "Non riesco a leggere la scala dei tempi della timeline della scena.",
  "scene.trimTooLong": "La clip {n} dura {seconds} s: il taglio non ne lascerebbe niente.",
  "scene.notTrimmed": "Flow non ha tagliato la clip {n} dei secondi richiesti.",
  "scene.notMoved": "Flow non ha spostato la clip {from} in posizione {to}.",
  "scene.notRemoved": "Flow non ha tolto la clip {n}.",
  "scene.notSaved": "Flow non ha salvato le modifiche alla scena.",
  "character.notOpened": "Flow non ha aperto l'editor del personaggio.",
  "character.noImage": "Flow non ha dato un'immagine al nuovo personaggio.",
  "character.versionNotShown":
    "Flow non ha mostrato la nuova versione dell'immagine del personaggio.",
  "character.notSaved": "Flow non elenca il personaggio {name} nel progetto dopo averlo salvato.",
  "character.ambiguous":
    "Il progetto ha più di un personaggio di nome {name}: rinominane uno in Flow.",
  "character.mediaNotFound": "Il progetto non ha nessuna immagine intitolata {title}.",
  "character.mediaAmbiguous":
    "Il progetto ha più di un'immagine intitolata {title}: scarica quella che vuoi e usala come immagine da caricare.",
  "character.voiceDialogNotOpen": 'La finestra di Flow "Select a voice" non si è aperta.',
  "character.voiceNotFound": "Flow non offre nessuna voce di nome {voice}.",
  "character.voiceNotSaved":
    "Flow non ha permesso a FlowPilot di salvare la voce personalizzata fatta da {voice}.",
  "character.voiceNotSet": "Flow non mostra la voce {voice} sul personaggio.",
  "balance.unreadable":
    "Non riesco a leggere il saldo dei crediti dal pannello dell'account di Flow.",
  "driver.notSignedIn":
    "Chrome è collegato ma non ha effettuato l'accesso a Flow. Esegui il comando di accesso.",
  "driver.jobRunning": "C'è un job in corso su Flow: riprova quando finisce.",
  "driver.modelsCheckedLater":
    "C'è un job in corso: i modelli configurati si controllano quando finisce.",
  "driver.fatal": "Il servizio FlowPilot è fallito: {reason}",
} as const;
