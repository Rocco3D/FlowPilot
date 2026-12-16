<p align="center"><img src="https://raw.githubusercontent.com/Rocco3D/FlowPilot/main/assets/brand/banner.png" alt="FlowPilot" width="100%"></p>

<p align="center"><a href="README.md">English</a> &nbsp;|&nbsp; <b>Italiano</b></p>

# FlowPilot

> [!WARNING]
> Dopo l'ultimo aggiornamento di Google Flow, FlowPilot non garantisce più un funzionamento corretto. Mi sono messo al lavoro per aggiornarlo con tutte le ultime novità di Flow e cercherò di pubblicare al più presto una versione aggiornata e funzionante. Grazie a tutti i partecipanti.

FlowPilot è un servizio locale che controlla Google Flow (generazione di immagini e video con intelligenza artificiale) attraverso il tuo Chrome già collegato, usando i tuoi crediti della sottoscrizione Flow. Puoi usarlo dalla CLI (`flowpilot`), da un'API HTTP locale (solo 127.0.0.1, protetta da token) e come server MCP per assistenti AI (Claude Code, Codex, Cursor e altri).

**Status:** beta

## Requisiti

- Windows 10/11, oppure macOS/Linux (supporto Windows di prima categoria)
- Node.js 22.12 o più recente
- Git
- Google Chrome
- Un account Google con accesso a Google Flow
- Crediti Google AI per la generazione di video (la generazione di immagini con i modelli Nano Banana è gratuita)

## Installazione

```bash
git clone https://github.com/Rocco3D/FlowPilot.git
cd FlowPilot
npm install
npm run build
npm link
```

Dopo l'installazione, `flowpilot` è disponibile nel tuo terminale. Non cancellare la cartella `FlowPilot`: il comando `flowpilot` funziona da lì.

Se hai installato FlowPilot con `npm install -g Rocco3D/FlowPilot`, esegui prima `npm uninstall -g flowpilot-cli`, poi installalo come indicato sopra.

### Aggiornamento

`flowpilot doctor` (e lo strumento MCP `doctor`) ti avvisa quando su GitHub è disponibile una versione più recente. Per aggiornare, esegui questi comandi nella cartella `FlowPilot`:

```bash
git pull
npm install
npm run build
```

Poi esegui `flowpilot service stop`: il comando `flowpilot` successivo avvia la nuova versione. Se usi FlowPilot da un assistente AI, riavvia anche l'assistente, così il suo server MCP usa la nuova versione.

Ogni aggiornamento alza la versione di 0.0.1 (per esempio da 0.1.0 a 0.1.1). Le modifiche sono elencate in [CHANGELOG.md](CHANGELOG.md).

## Primo accesso

Accedi con il tuo account Google:

```bash
flowpilot login
```

Si apre una finestra di Chrome ordinaria dove puoi accedere con Google. Se Flow mostra i termini da accettare, accettali. Chiudi la finestra quando hai finito, poi verifica la configurazione:

```bash
flowpilot doctor
```

Questo controlla che Chrome sia in esecuzione, che la connessione API funzioni e che tu sia collegato. Ti avvisa anche quando è disponibile una versione più recente di FlowPilot.

Con `flowpilot login --wait` il comando aspetta che chiudi la finestra, poi controlla l'accesso e stampa `Accesso effettuato: sì` o `no` (`signedIn` con `--json`); senza accesso esce con codice 1. Serve quando l'accesso lo avvia un altro programma, che deve sapere quando è finito.

## Genera

### Generazione di immagini

```bash
flowpilot image --prompt "Un paesaggio tranquillo al tramonto" --model "Nano Banana 2.1" --ratio 1:1
```

Per i modelli d'immagine che offrono livelli di ragionamento (come Nano Banana 3), passa `--thinking low|medium|high`:

```bash
flowpilot image --prompt "Un paesaggio tranquillo al tramonto" --model "Nano Banana 3" --thinking high --ratio 16:9
```

### Generazione di video

```bash
flowpilot video --prompt "Un gatto che cammina in un giardino soleggiato" --model "Veo 3.1 - Lite" --ratio 16:9
```

Leggi il prompt da un file invece di passarlo sulla linea di comando:

```bash
flowpilot video --prompt-file prompt.md --model "Veo 3.1 - Lite"
```

### Omni (generazione universale)

```bash
flowpilot video --prompt "Una cascata che scorre" --model "Omni 1.1 Flash" --resolution 720p --duration 4
```

### Progetti

Un job gira in un progetto Flow. In un terminale, un job senza `--project` né `--new-project` chiede se continuare il
progetto più recente o crearne uno nuovo, e Invio continua. Senza terminale (uno script, l'API HTTP) continua il
progetto più recente.

- `--project "Il mio progetto"`: Continua un progetto esistente, per nome o id
- `--new-project "Il mio progetto"`: Crea un progetto nuovo con questo nome; `--new-project` da solo tiene il nome che
  gli dà Flow (data e ora)

Il progetto più recente è il primo della griglia dei progetti di Flow, che Flow ordina per creazione, non per ultimo
uso. Elenca i progetti, dal più recente:

```bash
flowpilot projects
```

Mentre un job è in corso l'elenco fallisce con `job_running`: riprova quando il job finisce.

Elimina un progetto con tutti i suoi media. Non si può annullare:

```bash
flowpilot delete-project "Il mio progetto"
```

Il progetto si indica con il nome esatto o con l'id: un nome parziale non corrisponde mai, e se due progetti hanno lo
stesso nome FlowPilot si rifiuta e mostra i loro id. In un terminale chiede conferma, con il nome e l'id del progetto;
senza terminale serve `--yes`.

### Personaggi

Flow conserva i personaggi in ogni progetto, da usare nelle tue immagini e nei tuoi video: un ritratto, se vuoi un
corpo, una voce e _Character info_ (come si comporta il personaggio, che l'agente di Flow usa per scrivere le scene).
Se ne crea uno da una descrizione, da un file immagine o da un'immagine già nel progetto, con il suo titolo:

```bash
flowpilot character "Nino" --description "An old boatman with a grey moustache, a striped shirt and a straw hat"
flowpilot character "Gatto" --image gatto.jpg
flowpilot character "Lettore" --from-media "Character reading book by lighth…"
```

Lo stesso comando senza `--description`, `--image` o `--from-media` modifica il personaggio con quel nome esatto. Le
altre opzioni valgono in entrambi i casi:

- `--change "give him a red scarf"`: Modifica il ritratto attuale; il risultato diventa il ritratto
- `--body "full body, standing in a rowing boat"`: Genera il corpo, o lo modifica se c'è già
- `--info "Grumpy but kind, hums old songs"`: _Character info_
- `--voice Puck`: Una voce dell'elenco di Flow (30 voci) o una voce personalizzata del progetto
- `--voice-line "Hop on, the river is calm today."` e `--voice-style "Slow and husky"`: Crea una voce personalizzata da `--voice`, salvata nel progetto come `Puck custom`
- `--model "Nano Banana Pro"`: Modello d'immagine delle generazioni

Il job scarica ritratto e corpo così come li dà Flow (JPEG o WebP), con il nome
`<progetto>-character-<nome>-portrait` e `-body`, salva il personaggio e controlla che il progetto lo elenchi. Un
ritratto o un corpo generato è sempre 16:9; un file o un'immagine del progetto mantiene la sua forma. Un personaggio
nuovo va in un progetto come una generazione (`--project`, `--new-project`, o la domanda nel terminale); una modifica
cerca il personaggio in `--project`, altrimenti nel progetto più recente.

Su Google AI Pro i personaggi costano 0 crediti (misurato a ottobre 2026). Flow non mostra un costo per loro: il job
registra quanto dice di aver speso il saldo.

Elenca i personaggi di un progetto:

```bash
flowpilot characters --project "Il mio progetto"
```

Usa un personaggio in una generazione con `--character "Nino"`; aggiungi `--character-project "Altro progetto"` per
prenderlo da un altro progetto.

### Modificare, estendere e continuare un video

Un video già in Flow si modifica con il suo id: il `mediaId` del risultato di un job (`flowpilot job <id> --json`),
oppure l'id dell'elenco dei media dell'[API HTTP](docs/api.md) o del [server MCP](docs/mcp.md). `--project` indica il
progetto del video; se omesso, il più recente.

```bash
flowpilot edit <id> --prompt "A small green caterpillar crawls out of the apple"
flowpilot edit <id> --prompt "Make the apple green" --from 4 --to 9
flowpilot edit <id> --prompt "Put the hat on the apple" --ingredient hat --download
flowpilot edit <id> --prompt "Now make it rain" --follow-up
flowpilot extend <id> --prompt "A hand enters the frame and picks up the apple"
flowpilot continue <id> --prompt "The apple slowly collapses on itself" --model "Omni 1.1 Flash" --duration 4
```

- `edit` modifica il video con Omni 1.1 Flash, come descrive la guida di Flow: il video entra nel prompt box da "+",
  il tratto si sceglie nella finestra di taglio, poi si invia il prompt. Flow crea un video nuovo nel progetto (il suo
  id è nel risultato del job), che viene scaricato solo con `--download` (`--upscale` ne sceglie la qualità). Funziona
  con i video generati e con quelli caricati. Flow modifica
  al più 10 s: `--from` e `--to` scelgono il tratto, in secondi dall'inizio del video (`--from` omesso vale 0, `--to`
  omesso 10 s dopo o la fine); un video più lungo senza tratto fallisce con `edit_too_long` prima di spendere
  qualcosa. Un video tagliato nel visualizzatore di Flow, per Flow, è solo la parte tagliata.
  `--ingredient` allega al prompt della modifica, dopo il video, un'immagine già nel progetto, con il suo nome o il suo
  id; si può ripetere, al più 3 volte, e non carica mai un file. `--follow-up` modifica il video nel suo
  visualizzatore partendo dal turno più recente della sua cronologia, come richiesta che segue la precedente; accetta
  `--ingredient` ma non `--from` né `--to`, e un video senza cronologia fallisce con `no_history`.
- `extend` aggiunge una clip di 8 s con Veo 3.1 Lite dopo un video, facendo una scena dei due, oppure dopo l'ultima
  clip di una scena, con l'id della scena. Flow estende solo le clip fatte con Veo; per le altre il job fallisce con
  `extend_unavailable` prima di spendere qualcosa. L'estensione di un video singolo scarica la scena come un solo
  video; quella di una scena la scarica solo con `--download`, così una scena può crescere clip dopo clip senza un file
  ogni volta. Flow esporta una scena in una sola qualità (720p nelle nostre prove): non c'è `--upscale`. Il job stampa
  l'id della scena.
- `continue` salva nel progetto l'ultimo fotogramma del video ("Saved frame from `<titolo>`"), lo scarica accanto ai
  risultati come `<id del job>-frame` e lo carica come fotogramma iniziale di un video nuovo, generato come tutti gli
  altri: qualsiasi modello video, `--ratio`, `--duration`, `--resolution` e `--upscale` funzionano come in
  `flowpilot video`. Funziona con ogni video.

Flow mostra il costo di una modifica solo con il video nel suo prompt box: il job lo legge lì e lo registra (20
crediti per ogni modifica di 4 e 5 s su Google AI Pro, ottobre 2026), e FlowPilot chiede prima di partire senza una
cifra. Flow mostra il costo di un'estensione sul pulsante del suo compositore: il job lo legge e lo registra (10
crediti con Veo 3.1 Lite su Google AI Pro, ottobre 2026), e FlowPilot chiede prima con le cifre della guida di Flow (10,
o 5 sui piani Ultra). Il job registra quanto dice di aver speso davvero il saldo.

### Scene

Una scena è una sequenza di clip che Flow riproduce e scarica come un solo video. Se ne crea una da un video, si
aggiungono clip, poi si modifica; niente di tutto questo costa crediti, e non si scarica niente finché non lo chiedi.

```bash
flowpilot scene-new <id del video>
flowpilot add-clip <id della scena> --media <id del video>
flowpilot add-clip <id della scena> --file clip.mp4 --after 1
flowpilot scene <id della scena> --trim 2 --start 1 --end 0.5
flowpilot scene <id della scena> --move 3 --to 1 --title "Apertura" --ratio 16:9
```

- `scene-new` fa una scena di un video e ne stampa l'id.
- `add-clip` aggiunge una clip a una scena, o a un video, che diventa una scena dei due: un video del progetto
  (`--media`, con il suo id) o un file (`--file`), caricato nel progetto a meno che non ci sia già un caricamento con il
  suo nome. `--after <n>` la mette dopo la clip `n`; se omesso, in fondo.
- `scene` modifica una scena: `--trim <n>` toglie `--start` e `--end` secondi alla clip `n`, `--move <n> --to <m>`
  sposta una clip, `--remove <n>` ne toglie una, `--title` rinomina la scena e `--ratio` la mette a 16:9 o 9:16. Le
  modifiche si fanno in quest'ordine, e ognuna conta le clip come è la scena in quel momento. Flow salva l'ordine e i
  tagli qualche secondo dopo; il job riapre la scena finché non li mostra.
- `--download` su `add-clip` scarica la scena alla fine. Una scena si può scaricare anche in qualsiasi momento con il
  suo id, con `download_media` (vedi [Media già in Flow](#media-già-in-flow)).

Le clip si contano da 1, da sinistra a destra.

### Opzioni avanzate

- `--ratio 16:9`: Proporzioni (immagini e video; il default dipende dal modello)
- `--resolution 720p`: risoluzione di Omni, quando Flow offre una scelta (per esempio 360p o 720p)
- `--duration 4`: Durata del video in secondi
- `--outputs 2`: Genera più output (1–4)
- `--start-frame path.jpg`: Frame iniziale per il continuo del video
- `--end-frame path.jpg`: Frame finale di un video. Flow lo accetta solo insieme a `--start-frame`: con il solo frame
  finale mostra "A start frame is required when an end frame is provided" (visto con Veo 3.1 - Lite e Omni 1.2 Flash,
  novembre 2026)
- `--ingredient path.jpg`: Immagine di riferimento per lo stile
- `--character "Nome Personaggio"`: Personaggio di riferimento, con il suo nome esatto
- `--character-project "Altro progetto"`: Il progetto da cui prendere i personaggi (default: il progetto del job)
- `--no-wait`: Invia il job e esci subito (per default, la CLI attende che il job finisca)
- `--json`: Restituisci JSON invece di testo leggibile
- `--out ~/Downloads`: Salva i risultati in una cartella personalizzata (default: cartella output configurata)
- `--upscale 4k`: Qualità del download: `original`, `1080p` (2K per le immagini) o `4k`. Se non indicata, FlowPilot scarica la qualità migliore che il tuo piano Flow offre: 4K se il piano la include, altrimenti l'upscale 1080p/2K, altrimenti l'originale; se Flow non consegna mai quella qualità, FlowPilot scarica l'originale dopo 3 minuti e lo dice. Una qualità chiesta che il piano non offre fa fallire il job
- `--yes`: Accetta il costo senza la domanda; senza terminale, un job che spende crediti lo richiede
- `--rename-in-flow`: Rinomina ogni risultato in Flow come `<progetto>-<file>`, il nome del suo file senza estensione. Scrive nel tuo progetto, quindi è spenta se non la chiedi. Una rinomina che non riesce lascia il file scaricato, e il job dice quali risultati non sono stati rinominati

## Modelli e crediti

I modelli e i loro costi in crediti a ottobre 2026:

**Modelli video:**

- **Omni 1.1 Flash**: 720p, durate 4/6/8/10 secondi, 7–15 crediti (a volte Flow offre anche 360p, 4–7 crediti; con primo/ultimo fotogramma solo 720p e 4/6/8 secondi)
- **Veo 3.1 - Lite**: 720p, 8 secondi, 10 crediti
- **Veo 3.1 - Fast**: 720p, 8 secondi, 20 crediti
- **Veo 3.1 - Quality**: 720p, 8 secondi, 100 crediti

Tutti i modelli video supportano l'audio.

**Modelli di immagini:**

- **Nano Banana Pro**: 0 crediti su Google AI Pro
- **Nano Banana 2.1**: 0 crediti su Google AI Pro
- **Nano Banana 2 Lite**: 0 crediti su Google AI Pro

### Elenco dei modelli disponibili

```bash
flowpilot models
```

Questo legge l'elenco da Flow; FlowPilot lo tiene per un'ora. Mentre un job è in corso mostra l'elenco già letto, oppure chiede di riprovare quando il job finisce.

### Un modello che Flow non offre più

I nomi dei modelli cambiano: `Nano Banana 2` è diventato `Nano Banana 2.1`. Chiedere un modello che Flow non offre
fallisce il job con un messaggio che elenca quelli disponibili, e `flowpilot doctor` lo dice prima che tu spenda
qualcosa.

C'è un caso automatico. Se il job usa il modello configurato come predefinito (`defaultVideoModel` o
`defaultImageModel`) e Flow offre la **versione successiva dello stesso nome**, FlowPilot usa quella, te lo dice nel
risultato del job e corregge la configurazione, così succede una volta sola:

```
Il modello configurato Nano Banana 2 non è più offerto da Flow, quindi questo job ha usato Nano Banana 2.1. La configurazione è stata aggiornata.
```

Nient'altro viene inventato. Un modello chiesto esplicitamente con `--model` non viene mai sostituito, perché quello
l'hai chiesto tu con quel nome: fallisce e elenca i modelli disponibili. Vedi [docs/known-issues.md](docs/known-issues.md).

### Crediti

FlowPilot non ha limiti di crediti propri: l'unico tetto è il saldo Google Flow, che fa valere Flow. Prima di ogni job
che spende crediti, la CLI ti dice il costo e chiede:

```
Costa 10 crediti. Procedo? [s/N]
```

Il costo viene dai modelli che offre Flow (`flowpilot models`), per il modello, la risoluzione e la durata chiesti,
moltiplicato per i risultati. Quando la richiesta non li indica decide quello che è già selezionato in Flow, e la
domanda dà l'intervallo ("da 7 a 100 crediti"). Un job che non costa niente, come un'immagine con un modello Nano
Banana, non chiede. Senza terminale, un job che spende crediti vuole `--yes`. Da MCP l'assistente deve dirti il costo e
avere un sì; l'API HTTP non chiede niente e lascia la scelta al chiamante.

Controlla il tuo consumo:

```bash
flowpilot credits
```

Mostra quanto ha speso FlowPilot questo mese e il saldo reale dei tuoi crediti Google Flow, letto dal pannello dell'account di Flow. Mentre è in corso un job mostra l'ultimo saldo letto, senza toccare la pagina. Dopo ogni generazione, il risultato del job contiene il saldo rimasto (`balance`).

FlowPilot legge il costo che Flow mostra prima dell'invio, poi legge il saldo dopo il job. Quando conosce anche il saldo di prima (l'ultimo che ha letto: dopo il job precedente o da `flowpilot credits`), la differenza è quanto il job ha speso davvero (`spent` nel risultato del job). Il consumo del mese conta questa cifra quando è nota, altrimenti la stima di Flow; `flowpilot credits` mostra anche le sole stime. FlowPilot vede solo la differenza: i crediti che spendi in Flow da solo, o con un'altra installazione, fra le due letture vi sono compresi, e un saldo salito (nuovi crediti del mese, una ricarica) lascia fuori `spent`.

## Job e il servizio

Una sola sessione Flow è in esecuzione alla volta. I job vengono eseguiti uno alla volta in una coda.

La CLI avvia automaticamente il servizio di background se non è già in esecuzione. Puoi anche gestirlo manualmente:

```bash
flowpilot service start
flowpilot service stop
flowpilot service status
```

### Gestisci i job

Elenca tutti i job (i più recenti per primi):

```bash
flowpilot jobs
```

Ottieni i dettagli di un job specifico:

```bash
flowpilot job <id>
```

Annulla un job in coda:

```bash
flowpilot cancel <id>
```

Un job già in esecuzione o in download non si può annullare: il comando fallisce con `job_not_cancellable`.

Rifai un job fallito:

```bash
flowpilot retry <id>
```

Il nuovo tentativo è un job nuovo con la stessa richiesta; `flowpilot job <id>` mostra quale job fallito rifà. Spende di nuovo i crediti, come un job nuovo, e come quello chiede prima. Si può rifare solo un job fallito: qualunque altro fallisce con `job_not_retryable`.

### Media già in Flow

Le immagini, i video e le scene già presenti in un progetto Flow (una scena arriva come un solo video), da un job
precedente, da un altro strumento o da un caricamento,
si possono elencare e scaricare di nuovo senza generare niente, dall'[API HTTP](docs/api.md)
(`GET /media`, `POST /media/download`) o dal [server MCP](docs/mcp.md) (`list_media`, `download_media`). Non c'è un
comando della CLI. Il file viene salvato come `<progetto>-media-<id>`. Con Google AI Pro il download non costa crediti,
upscale compreso (misurato a ottobre 2026); gli altri piani non sono stati verificati.

### Arresto del servizio

Ferma il servizio e chiudi la finestra del browser:

```bash
flowpilot service stop
```

Il servizio si ferma anche automaticamente dopo essere rimasto inattivo per un numero configurato di minuti (default 30; impostato a 0 per disabilitare).

## Configurazione

Tutte le impostazioni possono essere lette e cambiate con `flowpilot config`:

```bash
flowpilot config get                    # Mostra tutte le impostazioni
flowpilot config get outputDir          # Mostra un'impostazione
flowpilot config set outputDir ~/Video  # Cambia un'impostazione
```

| Chiave               | Default               | Significato                                                                                                                                                                                   |
| -------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `outputDir`          | `Documents\FlowPilot` | Dove salvare i file generati                                                                                                                                                                  |
| `defaultVideoModel`  | (auto)                | Modello per i job video senza `--model`                                                                                                                                                       |
| `defaultImageModel`  | (auto)                | Modello per i job image senza `--model`                                                                                                                                                       |
| `outputs`            | 1                     | Output per job quando non ne sono richiesti (1–4)                                                                                                                                             |
| `locale`             | (auto)                | Lingua: `en` o `it`; rilevamento automatico dal sistema                                                                                                                                       |
| `port`               | 47820                 | Porta dell'API HTTP                                                                                                                                                                           |
| `logLevel`           | info                  | Livello di log: debug, info, warn, error                                                                                                                                                      |
| `acceptUploadRights` | true                  | Accetta automaticamente la finestra di dialogo dei diritti per i caricamenti                                                                                                                  |
| `idleMinutes`        | 30                    | Minuti prima che il servizio si fermi automaticamente (0 = mai)                                                                                                                               |
| `showBrowser`        | false                 | Mostra la finestra di automazione sulla metà sinistra dello schermo, per vedere FlowPilot lavorare: solo la pagina di Flow, senza schede né barra degli indirizzi (normalmente fuori schermo) |

Senza `defaultVideoModel` o `defaultImageModel` viene usato il modello già selezionato in Flow.

Le modifiche a `idleMinutes`, `showBrowser` e `locale` valgono dal prossimo avvio del servizio (dopo `flowpilot stop` o una chiusura automatica). `defaultVideoModel`, `defaultImageModel` e `outputs` vengono lette a ogni job creato. FlowPilot riscrive `defaultVideoModel` e `defaultImageModel` quando Flow ritira il modello configurato e offre la versione successiva dello stesso nome; `outputs` e la lingua li cambi solo tu.

## Lingue

FlowPilot è disponibile in inglese e italiano.

La lingua dell'interfaccia è scelta da:

1. `flowpilot config set locale en` oppure `locale it`
2. Variabile d'ambiente: `FLOWPILOT_LANG=en` oppure `FLOWPILOT_LANG=it`
3. Lingua del sistema (se italiano, usa l'italiano; altrimenti inglese)

Vince la prima: `FLOWPILOT_LANG` viene usata solo se `locale` non è impostata. Valori diversi da `en` e `it` vengono ignorati, non segnalati come errori. Vale per la CLI e per i messaggi di errore che il servizio restituisce via API HTTP; i file di log restano in inglese.

## Usa da altre app

### API HTTP locale

L'API HTTP locale su `http://127.0.0.1:47820` ti permette di integrare FlowPilot con altri strumenti. Riferimento completo: [docs/api.md](docs/api.md)

### Server MCP per assistenti AI

Esegui FlowPilot come server MCP per Claude Code, Codex, Cursor e altri assistenti AI:

**Claude Code:**

```
claude mcp add flowpilot -- flowpilot mcp
```

Riferimento completo: [docs/mcp.md](docs/mcp.md)

## Auto-test e risoluzione dei problemi

Prova la configurazione senza spendere crediti:

```bash
flowpilot selftest
```

Questo controlla che l'interfaccia di Flow risponda e che i selettori siano corretti.

### Modalità Agent di Flow

FlowPilot usa la casella del prompt classica di Flow. Se in Flow è attiva la modalità Agent, o è aperto il suo pannello di chat a destra, FlowPilot chiude il pannello e spegne la modalità Agent prima di leggere i modelli o eseguire un job. Se non ci riesce, si ferma con l'errore `agent_mode_on`: spegni la modalità Agent in Flow e riprova.

### Se l'interfaccia di Flow cambia

Tutti i selettori DOM per Flow si trovano in un solo file: `src/flow/selectors.ts`. Se Flow cambia il suo layout, FlowPilot fallirà a un passo specifico. I selettori possono essere aggiornati senza cambiare nessun altro codice. [docs/flow-ui.md](docs/flow-ui.md) descrive cosa controlla FlowPilot nella pagina, come la usa un job e cosa si vede da fuori quando il layout cambia.

### Se Chrome era già aperto con il profilo

Se hai aperto tu Chrome sul profilo di FlowPilot, FlowPilot lo chiude e riapre lo stesso profilo con una connessione di
debug, e `doctor` lo dice una volta:

```
Chrome era già in esecuzione sul profilo, quindi FlowPilot lo ha chiuso e riaperto con una connessione di debug.
```

Le schede aperte in quella finestra si perdono. È il comportamento previsto, non un errore.

### Cosa non funziona

[docs/known-issues.md](docs/known-issues.md) elenca i limiti da conoscere: un job alla volta, media già in Flow
raggiungibili solo dall'API HTTP e dal server MCP, qualità del download, personaggi, la griglia del progetto ordinata
dal più recente, nessun retry automatico, Flow pilotato in inglese e la chiusura per inattività.

### Log

I log vengono scritti nella cartella dati:

- **Windows**: `%LOCALAPPDATA%\FlowPilot\logs`
- **macOS**: `~/Library/Application Support/FlowPilot/logs`
- **Linux**: `~/.local/share/flowpilot/logs`

I log sono organizzati per giorno. Un riepilogo JSON viene scritto accanto a ogni risultato di job.

## Caricamenti e conferma dei diritti di Google

Quando un job usa file di riferimento (frame iniziale/finale, ingredienti) o crea un personaggio da un file, Flow ti chiede di confermare che hai i diritti per ogni file caricato e che rispetti la Politica di uso proibito di Google. FlowPilot fa clic su "Accetto" automaticamente per default, così che i job in coda possono essere eseguiti senza supervizione. Usando file di riferimento stai facendo quella dichiarazione personalmente.

Per disattivare questo, esegui `flowpilot config set acceptUploadRights false`. I job con caricamenti si fermeranno con una spiegazione.

## Disclaimer

FlowPilot è ufficioso. Non è affiliato con o approvato da Google. Automatizza la tua stessa sessione Google Flow nel tuo stesso browser, e sei responsabile del rispetto dei Termini di servizio di Google.

## Licenza

Il codice e la documentazione sono rilasciati con licenza MIT, vedi `LICENSE`.

**Loghi e nomi esclusi:** il logo di FlowPilot, il logo di Rocco e il nome Rocco™ (file in `assets/brand/`) non sono coperti dalla licenza MIT. Tutti i diritti riservati; non possono essere riutilizzati senza permesso. Vedi `assets/brand/NOTICE.md`.

## Riconoscimenti

FlowPilot è partito da [gflow-cli](https://github.com/swissmarley/gflow-cli) di swissmarley (licenza MIT) e ne ha preso ispirazione: è il progetto che ha mostrato come controllare Google Flow attraverso una vera sessione di Chrome già collegata. Parte del codice della sessione del browser e dell'automazione di Flow deriva da lì; vedi [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<p align="center"><img src="https://raw.githubusercontent.com/Rocco3D/FlowPilot/main/assets/brand/rocco-logo.png" alt="Rocco logo" height="40" align="absmiddle">&nbsp;<b>Rocco™</b></p>
