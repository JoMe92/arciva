import type { Texts } from '../../shared/i18n'

const texts: Texts = {
  Send: 'Senden',
  // features/agent/OpenAgentButton.tsx
  'Assistant, working': 'Assistent, arbeitet',
  'Assistant, finished': 'Assistent, fertig',
  Assistant: 'Assistent',
  'Set up the assistant': 'Assistent – Einrichtung öffnen',
  // features/agent/AskAssistant.tsx
  'Arciva says: “{problem}” What does this mean, and what can I do?':
    'Arciva meldet: „{problem}“ Was bedeutet das, und was kann ich tun?',
  // features/agent/AnswerText.tsx
  // features/agent/AgentPhotos.tsx
  'To open the photos, close “{dialog}” first.':
    'Um die Fotos zu öffnen, schließe zuerst „{dialog}“.',
  // components/CopyButton.tsx
  'The text is selected. Copy it from here.': 'Der Text ist markiert. Kopiere ihn von hier.',
  // features/agent/AgentPanel.tsx
  'What can I do here, and what should I choose?':
    'Was kann ich hier machen, und was soll ich wählen?',
  'How do I show photos to a client?': 'Wie zeige ich Fotos einem Kunden?',
  'Questions about this dialog': 'Fragen zu diesem Dialog',
  'To go there, close “{dialog}” first.': 'Um dorthin zu gehen, schließe zuerst „{dialog}“.',
  '{n} steps': '{n} Schritte',
  '{n} step': '{n} Schritt',
  'Make these photos a bit brighter': 'Mach diese Fotos etwas heller',
  'Develop them in the style of Saul Leiter': 'Entwickle sie im Stil von Saul Leiter',
  'Create a new project with these photos': 'Erstelle ein neues Projekt mit diesen Fotos',
  'What works in this photo, and what does not?': 'Was ist an diesem Foto gelungen und was nicht?',
  'Develop this photo so that it looks its best, and tell me what you changed':
    'Hol bei diesem Foto das Beste heraus und sag mir, was du geändert hast',
  'Why does it have this rating?': 'Warum hat es diese Bewertung?',
  'How should I crop it?': 'Wie soll ich es zuschneiden?',
  'Develop it in the style of Saul Leiter': 'Entwickle es im Stil von Saul Leiter',
  'What could I do better when I take a photo like this?':
    'Was kann ich beim Fotografieren besser machen, wenn ich so ein Foto aufnehme?',
  'Correct exposure and horizon of all photos here':
    'Korrigiere Belichtung und Horizont bei allen Fotos hier',
  'Choose the ten best photos and give them 5 stars':
    'Wähle die zehn besten Fotos aus und gib ihnen 5 Sterne',
  'Export the photos with 4 stars or more, 2048 pixels wide':
    'Exportiere die Fotos ab 4 Sternen, 2048 Pixel breit',
  'Sort all photos without a project into projects by subject':
    'Sortiere alle Fotos ohne Projekt nach Motiv in Projekte',
  'Show me my ten best photos': 'Zeig mir meine zehn besten Fotos',
  'How do I get a blurred background?': 'Wie bekomme ich einen unscharfen Hintergrund?',
  'What can I do with Arciva, and how do I start?':
    'Was kann ich mit Arciva machen, und wie fange ich an?',
  'Give my photo the look of this picture': 'Gib meinem Foto den Look dieses Bildes',
  'New chat': 'Neuer Chat',
  'Half of the screen': 'Halber Bildschirm',
  Chats: 'Chats',
  'Loading the chats…': 'Chats werden geladen…',
  'Loading the conversation…': 'Der Chatverlauf wird geladen…',
  'Could not load the chats. {message}': 'Die Chats konnten nicht geladen werden. {message}',
  'Could not load the conversation. {message}':
    'Der Chatverlauf konnte nicht geladen werden. {message}',
  'One earlier request is not shown.': 'Eine ältere Anfrage wird nicht angezeigt.',
  '{n} earlier requests are not shown.': '{n} ältere Anfragen werden nicht angezeigt.',
  'This chat is in the archive.': 'Dieser Chat ist im Archiv.',
  'The assistant is working in another chat.': 'Der Assistent arbeitet in einem anderen Chat.',
  'Go to that chat': 'Zu diesem Chat',
  'Start a new chat?': 'Neuen Chat anfangen?',
  'Delete and start anew': 'Löschen und neu anfangen',
  'This server keeps one chat only, so a new chat deletes this one. What the assistant changed in your photos stays, and can then no longer be undone from the chat.':
    'Dieser Server kennt nur einen Chat, deshalb löscht ein neuer Chat diesen. Was der Assistent an deinen Fotos geändert hat, bleibt und lässt sich dann nicht mehr über den Chat rückgängig machen.',
  'This answer is too old to be undone.': 'Diese Antwort ist zu alt, um sie rückgängig zu machen.',
  'Close assistant': 'Assistenten schließen',
  'About: {label}': 'Es geht um: {label}',
  'Questions about this photo': 'Fragen zu diesem Foto',
  'Attached pictures': 'Angehängte Bilder',
  'Example {value}': 'Beispiel {value}',
  'Remove example {value}': 'Beispiel {value} entfernen',
  'Attach an example picture': 'Beispielbild anhängen',
  'Your request': 'Deine Anfrage',
  'Drop the example picture here': 'Beispielbild hier ablegen',
  'Ask or hand over a task': 'Frage oder Aufgabe eingeben',
  'Hand me a task: find, sort, develop or export photos. Attach a picture whose look you like, or name a photographer, and I bring your photo there. Ask me anything about photography or about how this works.':
    'Gib mir eine Aufgabe: Fotos suchen, sortieren, entwickeln oder exportieren. Häng ein Bild an, dessen Look dir gefällt, oder nenne einen Fotografen oder eine Fotografin, und ich bringe dein Foto in diese Richtung. Frag mich alles rund um Fotografie oder wie das hier funktioniert.',
  'You can undo every change, and your original files stay as they are.':
    'Du kannst jede Änderung rückgängig machen, und deine Originale bleiben, wie sie sind.',
  'I ask before I move anything to the trash. I cannot delete anything for good.':
    'Bevor ich etwas in den Papierkorb lege, frage ich dich. Endgültig löschen kann ich nichts.',
  'Your requests, and small versions of photos and pictures I look at, go to {company} and count towards your plan.':
    'Deine Anfragen und kleine Versionen der Fotos und Bilder, die ich ansehe, gehen an {company} und werden auf deinen Tarif angerechnet.',
  'Not sent. {problem}': 'Nicht gesendet. {problem}',
  'Download {name}': '{name} herunterladen',
  'Stopped.': 'Angehalten.',
  'Checked: {value}': 'Nachgeschlagen: {value}',
  'Show me': 'Zeig es mir',
  'Open settings': 'Einstellungen öffnen',
  '(you said no)': '(von dir abgelehnt)',
  '(did not work)': '(fehlgeschlagen)',
  'Thinking…': 'Denkt nach…',
  'Undone. One change stays, because it was changed again since.':
    'Rückgängig gemacht. Eine Änderung bleibt, weil dort seitdem noch etwas geändert wurde.',
  'Undone. {n} changes stay, because they were changed again since.':
    'Rückgängig gemacht. {n} Änderungen bleiben, weil dort seitdem noch etwas geändert wurde.',
  'Undone.': 'Rückgängig gemacht.',
  'Undo removes the project “{value}”, with everything you did in it since.':
    'Dabei wird das Projekt „{value}“ entfernt, mit allem, was du seitdem darin gemacht hast.',
  'Undo removes the {length} new projects, with everything you did in them since.':
    'Dabei werden die {length} neuen Projekte entfernt, mit allem, was du seitdem darin gemacht hast.',
  'Undoing…': 'Wird rückgängig gemacht…',
  // features/agent/AgentChats.tsx
  'In this project': 'In diesem Projekt',
  'Without a project': 'Ohne Projekt',
  'Working… ¦ the assistant': 'Arbeitet…',
  'Move to a project…': 'In ein Projekt verschieben…',
  'Back to the chats': 'Zurück zu den Chats',
  'Archived chats': 'Archivierte Chats',
  'All chats are in the archive.': 'Alle Chats sind im Archiv.',
  'The archive is empty.': 'Das Archiv ist leer.',
  'No chats yet. Your first request begins one.':
    'Noch keine Chats. Deine erste Anfrage beginnt einen.',
  'Rename chat': 'Chat umbenennen',
  'Project of the chat': 'Projekt des Chats',
  'Delete chat': 'Chat löschen',
  'No project': 'Kein Projekt',
  'This only says where the list shows the chat. A request is always about the page that is open.':
    'Das legt nur fest, wo die Liste den Chat zeigt. Eine Anfrage bezieht sich immer auf die Seite, die gerade offen ist.',
  'Its requests and example pictures are deleted. What the assistant changed in your photos stays, and can then no longer be undone from this chat.':
    'Seine Anfragen und Beispielbilder werden gelöscht. Was der Assistent an deinen Fotos geändert hat, bleibt und lässt sich dann nicht mehr über diesen Chat rückgängig machen.',
  // features/agent/AgentPhotos.tsx
  'Show {more} more photos': '{more} weitere Fotos anzeigen',
  'Open {name}': '{name} öffnen',
  // features/agent/Pointer.tsx
  'Press {name}': 'Drücke auf „{name}“',
  // features/agent/ResizeHandle.tsx
  'Resize assistant': 'Breite des Assistenten ändern',
  'Drag to resize, double-click to reset': 'Ziehen ändert die Breite, Doppelklick setzt sie zurück',
  // features/agent/usePictures.ts
  'Up to {MAX_PICTURES} pictures fit into a request.':
    'In eine Anfrage passen bis zu {MAX_PICTURES} Bilder.',
  // features/ai/AiSettings.tsx
  AI: 'KI',
  'Describes every imported photo, turns it upright and suggests a rating, which you can take over or ignore. You can then search for what photos show, and tell an assistant what to do.':
    'Beschreibt jedes importierte Foto, dreht es aufrecht und schlägt eine Bewertung vor, die du übernehmen oder ignorieren kannst. Danach kannst du nach dem suchen, was auf den Fotos zu sehen ist, und einem Assistenten Aufgaben geben.',
  '{program} is not installed on the server. This page continues once it is.':
    '{program} ist auf dem Server nicht installiert. Sobald es installiert ist, geht es hier weiter.',
  'Signed in to {program}.': 'Bei {program} angemeldet.',
  'A small version of each photo, and what you ask, is sent to {company} and counts towards your plan. For the search, descriptions and questions go to {search_service}.':
    'Eine kleine Version jedes Fotos und deine Fragen werden an {company} geschickt und auf deinen Tarif angerechnet. Für die Suche gehen Beschreibungen und Fragen an {search_service}.',
  'A small version of each photo, and what you ask, is sent to {company} and counts towards your plan.':
    'Eine kleine Version jedes Fotos und deine Fragen werden an {company} geschickt und auf deinen Tarif angerechnet.',
  'Arciva sends smaller copies to {company} through {program}. Analysis counts towards your plan. There is no reliable estimate for time or usage. If you reach your limit, analysis pauses and resumes automatically.':
    'Arciva sendet über {program} verkleinerte Kopien an {company}. Die Analyse wird auf deinen Tarif angerechnet. Dauer und Verbrauch lassen sich vorab nicht verlässlich schätzen. Erreichst du dein Limit, pausiert die Analyse und läuft später automatisch weiter.',
  'Analyze {value} from before': '{value} nachträglich analysieren',
  'An earlier version kept no reasons. Your own stars stay.':
    'Eine frühere Version hat keine Begründungen gespeichert. Deine eigenen Sterne bleiben.',
  'Judge {value} again, with reasons': '{value} neu beurteilen, mit Begründung',
  '{done} of {total} analyzed': '{done} von {total} analysiert',
  'Program for photos and chat': 'Programm für Fotos und Chat',
  'Photos and requests go to {company}.': 'Fotos und Anfragen gehen an {company}.',
  'Photos and chat use {program}. Turn off AI to change programs.':
    'Für Fotos und Chat nutzt du {program}. Schalte die KI aus, um das Programm zu wechseln.',
  'If you continue an earlier chat, {company} will also receive previous messages from it.':
    'Wenn du einen früheren Chat fortsetzt, erhält {company} auch bisherige Nachrichten daraus.',
  'For search, your questions and photo descriptions also go to {company}.':
    'Für die Suche gehen deine Fragen und Fotobeschreibungen auch an {company}.',
  'Turn off AI': 'KI ausschalten',
  'Turn on AI': 'KI einschalten',
  On: 'An',
  '{value} analyzed.': '{value} analysiert.',
  'New photos are analyzed on import.': 'Neue Fotos werden beim Import analysiert.',
  'Analyzed photos': 'Analysierte Fotos',
  'Photos wait and continue by themselves.': 'Die Fotos warten, danach geht es von selbst weiter.',
  '{value} could not be analyzed.': 'Analyse fehlgeschlagen: {value}.',
  // features/ai/AnalysisPaused.tsx
  '{n} photo waits for the AI. {value}': '{n} Foto wartet auf die KI. {value}',
  '{n} photos wait for the AI. {value}': '{n} Fotos warten auf die KI. {value}',
  'AI settings': 'KI-Einstellungen',
  // features/ai/AnalysisStatus.tsx
  'The AI looks at {waiting}': 'Die KI sieht sich {waiting} an',
  'AI {waiting}': 'KI {waiting}',
  'AI analysis': 'KI-Analyse',
  'Descriptions, keywords and suggested stars appear one after another. You can go on working. Nothing is lost if you close Arciva.':
    'Beschreibungen, Stichwörter und vorgeschlagene Sterne erscheinen nach und nach. Du kannst weiterarbeiten. Wenn du Arciva schließt, geht nichts verloren.',
  // features/ai/MeaningSearchBar.tsx
  'Looking for photos that fit…': 'Passende Fotos werden gesucht…',
  'Best matches first': 'Beste Treffer zuerst',
  'No photo fits.': 'Kein Foto passt.',
  'Search without: {label}': 'Suchen ohne: {label}',
  '{n} older photo fits as well. The filters show all of them.':
    '{n} älteres Foto passt auch. Mit den Filtern siehst du alle.',
  '{n} older photos fit as well. The filters show all of them.':
    '{n} ältere Fotos passen auch. Mit den Filtern siehst du alle.',
  '{problem} These photos were found by what they look like.':
    '{problem} Diese Fotos wurden anhand ihres Aussehens gefunden.',
  '{n} photo is not analyzed yet and cannot be found this way. Analyze them in Settings.':
    '{n} Foto ist noch nicht analysiert und lässt sich so nicht finden. In den Einstellungen kannst du es analysieren.',
  '{n} photos are not analyzed yet and cannot be found this way. Analyze them in Settings.':
    '{n} Fotos sind noch nicht analysiert und lassen sich so nicht finden. In den Einstellungen kannst du sie analysieren.',
  'Search for words': 'Nach Wörtern suchen',
  // features/ai/MeaningSearchState.tsx
  'The search did not work': 'Die Suche hat nicht geklappt',
  'This can take a minute or two.': 'Das kann ein, zwei Minuten dauern.',
  'Searching…': 'Suche läuft…',
  // features/ai/RatingReasons.tsx
  Technique: 'Technik',
  Composition: 'Bildaufbau',
  Subject: 'Motiv',
  'Your stars are the suggestion of the AI, which was accepted.':
    'Deine Sterne sind der übernommene Vorschlag der KI.',
  'The assistant gave these stars.': 'Diese Sterne hat der Assistent vergeben.',
  'The reasons could not be loaded.': 'Die Begründung konnte nicht geladen werden.',
  'Why {n} star?': 'Warum {n} Stern?',
  'Why {n} stars?': 'Warum {n} Sterne?',
  '{score} of 100': '{score} von 100',
  'Counts {value} of the score': 'Macht {value} der Punktzahl aus',
  'Could make it better': 'Das könnte es verbessern',
  'An earlier version judged this photo and kept no reasons.':
    'Eine frühere Version hat dieses Foto beurteilt und keine Begründung gespeichert.',
  'Improve this photo as the AI suggests': 'Verbessere dieses Foto so, wie die KI es vorschlägt',
  'Tell me more about the rating of this photo': 'Erzähl mir mehr über die Bewertung dieses Fotos',
  'Ask the assistant': 'Assistenten fragen',
  'Sends the photo to {company} once more. Your own stars stay.':
    'Schickt das Foto noch einmal an {company}. Deine eigenen Sterne bleiben.',
  'Is judged again…': 'Wird neu beurteilt…',
  'Judge again': 'Neu beurteilen',
  'Judged by {judge} on {value}. Only a suggestion: your own rating counts.':
    'Beurteilt von {judge} am {value}. Nur ein Vorschlag: Es zählt deine eigene Bewertung.',
  'Judged by {judge}. Only a suggestion: your own rating counts.':
    'Beurteilt von {judge}. Nur ein Vorschlag: Es zählt deine eigene Bewertung.',
  // features/ai/SearchSettings.tsx
  'Your key ends in <0>{end}</0>.': 'Dein Schlüssel endet auf <0>{end}</0>.',
  'Your plan is only used if {service} gives no answer.':
    'Dein Tarif wird nur gebraucht, wenn {service} nicht antwortet.',
  'Uses your plan, which photos and the assistant need as well.':
    'Nutzt deinen Tarif, den auch die Fotos und der Assistent brauchen.',
  'Uses your plan for {name}.': 'Nutzt deinen Tarif bei {name}.',
  'Not installed on the server.': 'Auf dem Server nicht installiert.',
  'Needs a key, see step 1.': 'Braucht einen Schlüssel, siehe Schritt 1.',
  '{service} bills about 1 US cent per search (December 2026).':
    '{service} berechnet etwa 1 US-Cent pro Suche (Dezember 2026).',
  '{service} bills each search.': '{service} berechnet jede Suche.',
  'With the key of this server.': 'Mit dem Schlüssel dieses Servers.',
  '{chooser} is not ready, see step 2.': '{chooser} ist nicht bereit, siehe Schritt 2.',
  'Ready, with {chooser}': 'Bereit, mit {chooser}',
  'No photo has a description yet': 'Noch kein Foto hat eine Beschreibung',
  'Not ready yet': 'Noch nicht bereit',
  'A search has two steps. Neither needs a key, and no photo is sent for it.':
    'Eine Suche hat zwei Schritte. Keiner braucht einen Schlüssel, und kein Foto wird dafür verschickt.',
  '1. Find candidates': '1. Vorauswahl treffen',
  'Picks up to {count} photos that could fit. All ways that are on count together.':
    'Sucht bis zu {count} Fotos heraus, die passen könnten. Alle eingeschalteten Wege zählen zusammen.',
  'Up to {count} descriptions are all read in step 2. Only with more of them, the {count} that fit best are picked first.':
    'Bis zu {count} Beschreibungen werden in Schritt 2 alle gelesen. Erst bei mehr werden vorher die {count} herausgesucht, die am besten passen.',
  'Search words': 'Suchwörter',
  'The words of your question are looked up in the descriptions.':
    'Die Wörter deiner Frage werden in den Beschreibungen gesucht.',
  'With more than {count} described photos, {chooser} is asked first, to turn your question into search words.':
    'Bei mehr als {count} beschriebenen Fotos wird zuerst {chooser} gefragt und macht aus deiner Frage Suchwörter.',
  'Look of the photos': 'Aussehen der Fotos',
  'Compared on your server, free and without sending anything. Also finds photos without a description.':
    'Wird auf deinem Server verglichen, kostenlos und ohne etwas zu verschicken. Findet auch Fotos ohne Beschreibung.',
  'You can turn it on below, with {name}.': 'Einschalten kannst du es weiter unten mit {name}.',
  'It starts by itself, once the server has loaded its model and looked at photos.':
    'Es beginnt von selbst, sobald der Server sein Modell geladen und Fotos angesehen hat.',
  'Comparison by {service}': 'Vergleich durch {service}',
  'Optional: searches work without it.': 'Optional: Die Suche geht auch ohne.',
  '{service} compares the meaning of your question with every description, in place of search words.':
    '{service} vergleicht die Bedeutung deiner Frage mit jeder Beschreibung, anstelle von Suchwörtern.',
  '{service} compares the meaning of your question with every description. With more than {count} of them, {chooser} is then asked once per search instead of twice.':
    '{service} vergleicht die Bedeutung deiner Frage mit jeder Beschreibung. Bei mehr als {count} davon wird {chooser} dann pro Suche einmal statt zweimal gefragt.',
  '{service} bills you about 7 US cents once for 10,000 photos, and next to nothing per search (December 2026).':
    '{service} berechnet dir einmalig etwa 7 US-Cent für 10.000 Fotos und pro Suche fast nichts (Dezember 2026).',
  '{service} bills you for it.': '{service} stellt dir das in Rechnung.',
  'Descriptions and questions are sent there, never photos.':
    'Beschreibungen und Fragen werden dorthin geschickt, aber nie Fotos.',
  '{problem} Until then, searches work without it.':
    '{problem} Bis dahin geht die Suche auch ohne.',
  'Search by itself': 'Automatisch suchen',
  'When no photo has the words you typed. Each time is billed.':
    'Wenn zu keinem Foto die eingegebenen Wörter passen. Jedes Mal wird berechnet.',
  'Remove the key? Searches then work without {service}, and it cannot be shown again.':
    'Schlüssel entfernen? Die Suche läuft dann ohne {service}, und er lässt sich nicht wieder anzeigen.',
  'Replace key…': 'Schlüssel ersetzen…',
  'Add {service} key…': '{service}-Schlüssel hinzufügen…',
  'Remove key…': 'Schlüssel entfernen…',
  'Remove key': 'Schlüssel entfernen',
  '2. Choose the photos': '2. Fotos auswählen',
  'An AI reads description, date and stars of the candidates and decides which photos fit.':
    'Eine KI liest Beschreibung, Datum und Sterne der Vorauswahl und entscheidet, welche Fotos passen.',
  'Sign in to {name}': 'Bei {name} anmelden',
  'Sign in': 'Anmelden',
  'The key is provided by this server.': 'Den Schlüssel stellt dieser Server bereit.',
  '{prepared} of {described} descriptions prepared':
    '{prepared} von {described} Beschreibungen vorbereitet',
  'Prepared descriptions': 'Vorbereitete Beschreibungen',
  'Until nearly all are prepared, searches work as without a key.':
    'Bis fast alle vorbereitet sind, läuft die Suche wie ohne Schlüssel.',
  'This connection is not encrypted. Others in the network could read the key. Open Arciva with HTTPS or on the computer it runs on.':
    'Diese Verbindung ist nicht verschlüsselt. Andere im Netzwerk könnten den Schlüssel mitlesen. Öffne Arciva über HTTPS oder auf dem Computer, auf dem es läuft.',
  '{service} key': '{service}-Schlüssel',
  'Best create <0>a key only for Arciva</0>, with a spend limit.':
    'Erstelle am besten <0>einen Schlüssel nur für Arciva</0>, mit einem Ausgabenlimit.',
  'It is stored encrypted and never shown again.':
    'Er wird verschlüsselt gespeichert und nie wieder angezeigt.',
  'After saving, {described} descriptions are sent to {service} once, and later those of new photos.':
    'Nach dem Speichern werden einmalig {described} Beschreibungen an {service} geschickt, später auch die von neuen Fotos.',
  'After saving, the descriptions of your photos are sent to {service}.':
    'Nach dem Speichern werden die Beschreibungen deiner Fotos an {service} geschickt.',
  'Checking…': 'Wird geprüft…',
  'Check and save': 'Prüfen und speichern',
  // features/ai/SignIn.tsx
  'This uses your own subscription for {program}. Arciva itself costs nothing extra.':
    'Das läuft über dein eigenes Abo für {program}. Arciva selbst kostet nichts extra.',
  'How to install Claude Code or Codex': 'Claude Code oder Codex installieren',
  'Codex keeps your sign-in on this server. Only continue if you trust its owner.':
    'Codex speichert deine Anmeldung auf diesem Server. Fahre nur fort, wenn du dem Betreiber vertraust.',
  'Sign in with ChatGPT': 'Mit ChatGPT anmelden',
  'Requesting code…': 'Code wird angefordert…',
  'Sign in to Codex with a device code. Turn on device code login in your ChatGPT security settings first.':
    'Melde dich mit einem Gerätecode bei Codex an. Aktiviere dafür zuerst die Anmeldung per Gerätecode in den Sicherheitseinstellungen von ChatGPT.',
  'Use a terminal': 'Terminal verwenden',
  'Enter this code on the OpenAI page. Only use a code you requested here. Never share it.':
    'Gib diesen Code auf der Seite von OpenAI ein. Verwende nur einen Code, den du hier selbst angefordert hast. Gib ihn nicht weiter.',
  'Copy code': 'Code kopieren',
  'Open OpenAI sign-in': 'Anmeldung bei OpenAI öffnen',
  'Cancel sign-in': 'Anmeldung abbrechen',
  'This code is no longer active. Request a new one.':
    'Dieser Code ist abgelaufen. Fordere einen neuen an.',
  'Copy this command.': 'Kopiere diesen Befehl.',
  'On the computer that runs Arciva, open <0>Terminal</0>, or <1>PowerShell</1> on Windows. Paste the command and press Enter.':
    'Öffne auf dem Computer, auf dem Arciva läuft, das <0>Terminal</0> oder unter Windows die <1>PowerShell</1>. Füge den Befehl ein und drücke die Eingabetaste.',
  'Open the link it shows, sign in, and come back here.':
    'Öffne den Link, der dort erscheint, melde dich an und komm hierher zurück.',
  'Copy command': 'Befehl kopieren',
  'Could not check your sign-in.': 'Deine Anmeldung konnte nicht geprüft werden.',
  'Waiting for your sign-in…': 'Wartet auf deine Anmeldung…',
  'Is somebody else running this server? Send them the command, and sign in together. Your login stays with {program}. Arciva never sees it. <0>All steps with explanations</0>':
    'Betreibt jemand anderes diesen Server? Dann schick den Befehl dorthin, und meldet euch gemeinsam an. Deine Zugangsdaten bleiben bei {program}. Arciva bekommt sie nie zu sehen. <0>Alle Schritte mit Erklärungen</0>',
  // features/ai/limitReset.ts
  'It ends at {time}.': 'Es endet um {time} Uhr.',
  'It ends on {day}, at {time}.': 'Es endet am {day} um {time} Uhr.',
  // features/ai/suggestions.tsx
  'AI suggests {n} star and a pick': 'KI schlägt {n} Stern und „Behalten“ vor',
  'AI suggests {n} stars and a pick': 'KI schlägt {n} Sterne und „Behalten“ vor',
  'AI suggests {n} star': 'KI schlägt {n} Stern vor',
  'AI suggests {n} stars': 'KI schlägt {n} Sterne vor',
  '· Pick': '· Behalten',
  'AI rating used for {changed}.': 'KI-Bewertung übernommen für {changed}.',
  'No rating was changed.': 'Keine Bewertung geändert.',
  'Your own rating stays for {kept}.': 'Deine eigene Bewertung bleibt bei {kept}.',
  '{without_project} must be added to a project before a rating.':
    'Noch in keinem Projekt und deshalb nicht bewertet: {without_project}.',
  // features/galleries/GalleryFields.tsx
  'for {days} days from now': 'ab jetzt {days} Tage',
  'for a year from now': 'ab jetzt ein Jahr',
  'The link works': 'Der Link gilt',
  'until {keptEnd}': 'bis zum {keptEnd}',
  'for a year': 'ein Jahr',
  'for {days} days': '{days} Tage',
  'until I delete the gallery': 'bis ich die Galerie lösche',
  'After you save, anyone who can open the link can see the photos without a password.':
    'Nach dem Speichern kann jeder, der den Link öffnen kann, die Fotos ohne Passwort sehen.',
  'Use at least {min} characters. Spaces at the start and end do not count. Visitors will need the new password to open the gallery.':
    'Verwende mindestens {min} Zeichen. Leerzeichen am Anfang und Ende zählen nicht. Besucher brauchen das neue Passwort, um die Galerie zu öffnen.',
  'Save and remove password': 'Speichern und Passwort entfernen',
  'Password for visitors (optional)': 'Passwort für Besucher (optional)',
  'Use at least {min} characters, excluding spaces at the start and end. Send the password separately from the link and do not use one of your own.':
    'Verwende mindestens {min} Zeichen ohne die Leerzeichen am Anfang und Ende. Schick das Passwort getrennt vom Link und nimm keines, das du selbst benutzt.',
  'Offer a download button': 'Herunterladen anbieten',
  'Let visitors choose photos': 'Besucher dürfen Fotos auswählen',
  'Number of photos to choose (optional)': 'Gewünschte Anzahl Fotos (optional)',
  // features/galleries/GalleryLink.tsx
  'Send to…': 'Senden an…',
  'This device could not share the link. Try again or copy the link.':
    'Dieses Gerät konnte den Link nicht teilen. Versuche es erneut oder kopiere den Link.',
  'Everybody with the link can see the photos, unless you set a password. Others can only open it if they can reach {host}.':
    'Alle mit dem Link können die Fotos sehen, außer du legst ein Passwort fest. Öffnen lässt sich der Link nur, wo {host} erreichbar ist.',
  'Copied.': 'Kopiert.',
  'The link is selected. Copy it from here.': 'Der Link ist markiert. Kopiere ihn von hier.',
  'The secret key of the server has changed. The link still works, but cannot be shown any more. For a new one, delete this gallery and share the photos again.':
    'Der geheime Schlüssel des Servers hat sich geändert. Der Link funktioniert noch, kann aber nicht mehr angezeigt werden. Wenn du einen neuen brauchst, lösche diese Galerie und teile die Fotos noch einmal.',
  // features/galleries/GallerySelectionDialog.tsx
  '{value} marked as picks in the project.': 'Im Projekt als „Behalten“ markiert: {value}.',
  '{title}: selection': '{title}: Auswahl',
  'The project “{title}” has the selected photos.':
    'Die ausgewählten Fotos sind im Projekt „{title}“.',
  'Visitors can change their selection again.': 'Besucher können ihre Auswahl wieder ändern.',
  'Selection of the visitors': 'Auswahl der Besucher',
  'Loading the backup…': 'Sicherung wird geladen…',
  'Loading the selection…': 'Auswahl wird geladen…',
  '{value} selected of {selection_limit} expected. The visitors have sent their selection.':
    '{value} ausgewählt, {selection_limit} erwartet. Die Besucher haben ihre Auswahl gesendet.',
  '{value} selected of {selection_limit} expected. The visitors have not sent their selection yet, so it can still change.':
    '{value} ausgewählt, {selection_limit} erwartet. Die Besucher haben ihre Auswahl noch nicht gesendet, sie kann sich also noch ändern.',
  '{value} selected. The visitors have sent their selection.':
    '{value} ausgewählt. Die Besucher haben ihre Auswahl gesendet.',
  '{value} selected. The visitors have not sent their selection yet, so it can still change.':
    '{value} ausgewählt. Die Besucher haben ihre Auswahl noch nicht gesendet, sie kann sich also noch ändern.',
  'Mark as picks in the project': 'Im Projekt als „Behalten“ markieren',
  'Make a new project': 'Neues Projekt erstellen',
  'Let visitors change it again': 'Änderungen wieder erlauben',
  'Selected photos and notes': 'Ausgewählte Fotos und Notizen',
  'Photo {number}': 'Foto {number}',
  'Not selected': 'Nicht ausgewählt',
  // features/galleries/ShareGalleryDialog.tsx
  'Gallery shared': 'Galerie geteilt',
  'Share {count}': '{count} teilen',
  'Create link': 'Link erstellen',
  'A gallery can have up to {MAX_PHOTOS} photos. Select fewer.':
    'Eine Galerie kann bis zu {MAX_PHOTOS} Fotos enthalten. Wähle weniger aus.',
  // features/moving/CatalogCard.tsx
  'Sending the catalog…': 'Katalog wird gesendet…',
  'Sent of the catalog': 'Vom Katalog gesendet',
  'Reading the catalog…': 'Katalog wird gelesen…',
  'A large catalog takes a few minutes. You can choose the folder with your photos already.':
    'Ein großer Katalog dauert ein paar Minuten. Du kannst schon den Ordner mit deinen Fotos auswählen.',
  Rated: 'Bewertet',
  Flagged: 'Markiert',
  'Color labels': 'Farbmarkierungen',
  'With keywords': 'Mit Stichwörtern',
  Edited: 'Bearbeitet',
  'Virtual copies': 'Virtuelle Kopien',
  'What stays behind': 'Was nicht mitkommt',
  'Now choose the folder with the photos.': 'Wähle jetzt den Ordner mit den Fotos.',
  'The catalog has them here:': 'Laut Katalog liegen sie hier:',
  // features/moving/apps.ts
  'Close Lightroom Classic, so that the catalog is complete.':
    'Schließe Lightroom Classic, damit der Katalog vollständig ist.',
  'Choose the catalog. Its name ends with .lrcat, and it is usually in the folder “Lightroom” of your pictures.':
    'Wähle den Katalog. Sein Name endet auf .lrcat, und meist liegt er bei deinen Bildern im Ordner „Lightroom“.',
  'Choose the folder with your photos.': 'Wähle den Ordner mit deinen Fotos.',
  'Ratings, flags, color labels, keywords, captions, collections, virtual copies and edits.':
    'Bewertungen, Markierungen, Farbmarkierungen, Stichwörter, Bildunterschriften, Sammlungen, virtuelle Kopien und Bearbeitungen.',
  'Lightroom (cloud, mobile)': 'Lightroom (Cloud, mobil)',
  'Open Lightroom on a computer. The app for phones cannot export everything at once.':
    'Öffne Lightroom auf einem Computer. Die App fürs Handy kann nicht alles auf einmal exportieren.',
  'Select all photos of an album and export them as “Original + Settings”, each album into a folder of its own.':
    'Wähle alle Fotos eines Albums aus und exportiere sie als „Original + Einstellungen“, jedes Album in einen eigenen Ordner.',
  'Choose the folder with these folders.': 'Wähle den Ordner, in dem diese Ordner liegen.',
  'Ratings, keywords and edits. Each folder can become a project.':
    'Bewertungen, Stichwörter und Bearbeitungen. Aus jedem Ordner kann ein Projekt werden.',
  'Close Capture One, so that the catalog is complete.':
    'Schließe Capture One, damit der Katalog vollständig ist.',
  'Choose the catalog. The file ends with .cocatalogdb and is in the folder of the catalog. On a Mac, drag the whole catalog here.':
    'Wähle den Katalog. Die Datei endet auf .cocatalogdb und liegt im Ordner des Katalogs. Zieh auf einem Mac den ganzen Katalog hierher.',
  'Choose the folder with your photos, unless they are inside the catalog.':
    'Wähle den Ordner mit deinen Fotos, falls sie nicht im Katalog selbst liegen.',
  'Ratings, color tags, keywords, descriptions, albums, variants, exposure, white balance, curves and crop.':
    'Bewertungen, Farbmarkierungen, Stichwörter, Beschreibungen, Alben, Varianten, Belichtung, Weißabgleich, Kurven und Zuschnitt.',
  'Select your photos on a Mac and choose File, Export, Export Unmodified Original.':
    'Wähle deine Fotos auf einem Mac aus und klicke auf Ablage, Exportieren, Unbearbeitetes Original exportieren.',
  'Switch on “Export IPTC as XMP”, so that titles and keywords come along. Export each album into a folder of its own.':
    'Schalte „IPTC als XMP exportieren“ ein, damit Titel und Stichwörter mitkommen. Exportiere jedes Album in einen eigenen Ordner.',
  'Choose the folder with the exported photos.': 'Wähle den Ordner mit den exportierten Fotos.',
  'Keywords and captions. Photos that you edited there arrive as they were taken. Export the edited versions as well if you need them.':
    'Stichwörter und Bildunterschriften. Fotos, die du dort bearbeitet hast, kommen so an, wie sie aufgenommen wurden. Exportiere auch die bearbeiteten Versionen, wenn du sie brauchst.',
  'Request your photos at takeout.google.com and download them.':
    'Fordere deine Fotos auf takeout.google.com an und lade sie herunter.',
  'Unpack all ZIP files into the same folder.': 'Entpacke alle ZIP-Dateien in denselben Ordner.',
  'Choose the folder “Google Photos” in it.': 'Wähle darin den Ordner „Google Fotos“.',
  'Albums, descriptions, people as keywords, and favorites as picked photos.':
    'Alben, Beschreibungen, Personen als Stichwörter und Favoriten als behaltene Fotos.',
  'Nothing to prepare: darktable writes an XMP file next to each photo.':
    'Nichts vorzubereiten: darktable legt neben jedem Foto eine XMP-Datei an.',
  'Ratings, color labels and tags. Edits stay behind.':
    'Bewertungen, Farbmarkierungen und Tags. Bearbeitungen kommen nicht mit.',
  'Export the photos you edited as JPEG or TIFF, because no other app can read edits of Luminar.':
    'Exportiere die bearbeiteten Fotos als JPEG oder TIFF, denn keine andere App kann Bearbeitungen aus Luminar lesen.',
  'Choose the folder with your photos, with originals and exports.':
    'Wähle den Ordner mit deinen Fotos, mit Originalen und Exporten.',
  'Photos and folders, and edits as finished photos.':
    'Fotos und Ordner, Bearbeitungen als fertige Fotos.',
  'Write ratings and keywords into the files or XMP files, with the metadata commands of PhotoLab.':
    'Schreibe Bewertungen und Stichwörter in die Dateien oder in XMP-Dateien, mit den Metadaten-Befehlen von PhotoLab.',
  'Export the photos you edited as JPEG or TIFF, because no other app can read edits of DxO.':
    'Exportiere die bearbeiteten Fotos als JPEG oder TIFF, denn keine andere App kann Bearbeitungen aus DxO lesen.',
  'Ratings, color labels and keywords, and edits as finished photos.':
    'Bewertungen, Farbmarkierungen und Stichwörter, Bearbeitungen als fertige Fotos.',
  'Let ON1 save its metadata in XMP files, which its settings offer.':
    'Lass ON1 die Metadaten in XMP-Dateien speichern. Das geht in den Einstellungen von ON1.',
  'Export the photos you edited as JPEG or TIFF, because no other app can read edits of ON1.':
    'Exportiere die bearbeiteten Fotos als JPEG oder TIFF, denn keine andere App kann Bearbeitungen aus ON1 lesen.',
  'Another app': 'Andere App',
  'Let the app write ratings and keywords into the photos or into XMP files, if it can.':
    'Lass die App Bewertungen und Stichwörter in die Fotos oder in XMP-Dateien schreiben, falls sie das kann.',
  'What is in the photos and in XMP files next to them.':
    'Was in den Fotos und in XMP-Dateien daneben steht.',
  'Masks and local adjustments': 'Masken und lokale Bearbeitungen',
  Retouching: 'Retusche',
  'Corrected perspective': 'Korrigierte Perspektive',
  'Added haze': 'Hinzugefügter Dunst',
  'Edits that could not be read': 'Nicht lesbare Bearbeitungen',
  'Smart collections': 'Smart-Sammlungen',
  // features/things/InThisPhoto.tsx
  'Arciva will look at this photo soon.': 'Arciva sieht sich dieses Foto bald an.',
  'This photo could not be looked at.': 'Dieses Foto konnte nicht untersucht werden.',
  'Nothing was found.': 'Nichts gefunden.',
  'Arciva has not looked at this photo yet. You can start this in the settings.':
    'Arciva hat sich dieses Foto noch nicht angesehen. In den Einstellungen kannst du das starten.',
  'Photos that look like this': 'Ähnliche Fotos',
  'In this photo': 'Auf diesem Foto',
  'Mark something': 'Etwas markieren',
  '{name}, a suggestion': '{name}, ein Vorschlag',
  // features/things/MarkDialog.tsx
  'What is it?': 'Was ist es?',
  'Animal or thing': 'Tier oder Ding',
  Person: 'Person',
  'Looking for its outline. This takes a few seconds…':
    'Der Umriss wird gesucht. Das dauert ein paar Sekunden…',
  'Click on it in the photo. What is framed was found already.':
    'Klick oder tippe es im Foto an. Was einen Rahmen hat, wurde schon gefunden.',
  'Choose a place in the photo. The keyboard takes its middle.':
    'Wähle eine Stelle im Foto. Mit der Tastatur ist es die Mitte.',
  // features/things/NameForm.tsx
  'Which one is this?': 'Welches Tier oder Ding ist das?',
  Anna: 'Anna',
  'My red bicycle': 'Mein rotes Fahrrad',
  'You have this name already. Both become one.':
    'Diesen Namen gibt es schon. Beide werden zusammengelegt.',
  'Save name': 'Namen speichern',
  // features/things/RecognitionSettings.tsx
  'Find animals and things': 'Tiere und Dinge finden',
  'For example every photo with a bicycle, or with this bicycle. The search by meaning then also finds photos by what they look like.':
    'Zum Beispiel jedes Foto mit einem Fahrrad oder mit genau diesem Fahrrad. Die Suche nach Bedeutung findet Fotos dann auch anhand ihres Aussehens.',
  'All animals and things that were found, and their names, will be deleted.':
    'Alle gefundenen Tiere und Dinge und ihre Namen werden gelöscht.',
  'Recognise people': 'Personen erkennen',
  'Arciva remembers what faces look like, which is biometric data. If you take photos for others, you usually need the consent of the people in them.':
    'Arciva merkt sich, wie Gesichter aussehen. Das sind biometrische Daten. Wenn du für andere fotografierst, brauchst du meist die Einwilligung der Personen auf den Fotos.',
  'What Arciva knows about faces, and the names of people, will be deleted.':
    'Was Arciva über Gesichter weiß und die Namen der Personen werden gelöscht.',
  'Finds what is in new photos, and where else it is. This happens on your server, or on computers that its owner has connected as helpers. Nothing is sent to anybody else. The first time, it loads about 740 MB of models from the internet.':
    'Findet, was auf neuen Fotos zu sehen ist und wo es sonst noch vorkommt. Das geschieht auf deinem Server oder auf Computern, die der Inhaber als Helfer verbunden hat. Sonst wird nichts verschickt. Beim ersten Mal werden etwa 740 MB an Modellen aus dem Internet geladen.',
  '{lost} This cannot be undone.': '{lost} Das lässt sich nicht rückgängig machen.',
  'Turn off and delete': 'Ausschalten und löschen',
  '{done} of {total} done': '{done} von {total} erledigt',
  '{value} done.': '{value} erledigt.',
  'New photos are looked at after the import.': 'Neue Fotos werden nach dem Import untersucht.',
  'Photos that were looked at': 'Untersuchte Fotos',
  '{problem} Photos wait and continue by themselves.':
    '{problem} Die Fotos warten, danach geht es von selbst weiter.',
  '{value} could not be looked at.': 'Untersuchung fehlgeschlagen: {value}.',
  'Runs in the background. On a small computer, a large library takes days.':
    'Läuft im Hintergrund. Auf einem kleinen Computer dauert eine große Mediathek Tage.',
  'Look at {older} from before': '{older} nachträglich untersuchen',
  // features/things/ThingDialog.tsx
  'Arciva thinks that this is {name}. Is that right?': 'Arciva meint, das ist {name}. Stimmt das?',
  'This is not {name}': 'Das ist nicht {name}',
  'Tell the assistant the names': 'Dem Assistenten die Namen nennen',
  'It then finds “Anna by the lake” in the chat. Your chosen AI provider receives the names with your request. Face data stays in Arciva.':
    'Dann findet er im Chat „Anna am See“. Der gewählte KI-Anbieter erhält die Namen mit deiner Anfrage. Gesichtsdaten bleiben in Arciva.',
  'Runs on the graphics card: {name}': 'Läuft auf der Grafikkarte: {name}',
  'It does not appear in this photo any more. Mark it to get it back.':
    'Erscheint dann nicht mehr auf diesem Foto. Markiere es, um es zurückzuholen.',
  // features/things/names.ts
  Animal: 'Tier',
  Thing: 'Ding',
  // features/things/shownFilters.ts
  'In the photo': 'Auf dem Foto',
  Anything: 'Alles',
  'Who or which': 'Wer oder was',
  'Anyone and anything': 'Alle und alles',
  'Somebody or something': 'Jemand oder etwas',
}

export default texts
