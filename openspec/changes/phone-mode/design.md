# Phone mode

## A day with Arciva

On the beach in June, Kim takes three pictures with the phone. On the train home, Kim opens Arciva. The pictures appear under **Heute**. The line above them says **3 warten auf WLAN**. Kim closes the app. At home the phone sends them to Kim’s account on the family server. No one has to open Arciva again, choose files or name a project.

A month later Kim opens **Suchen**, picks June and finds the pictures by date. This works even if nobody added keywords or switched on recognition. Kim opens one, shares it and goes back to the same day. Under **Aufräumen**, Kim compares two similar pictures of a canoe from May and puts one in Arciva’s trash. It stays in the gallery of the phone. Making room on the phone is a separate choice.

When the phone breaks, Kim signs in on a new one. The beach pictures are there before the new phone has sent a single file. Its own backup is still off. This is the test of whether Arciva can take the place of the photo service Kim used before.

## One choice in Settings

Under **Settings → General**, use a switch labelled **Handymodus** with the hint “Öffnet deine Fotos mit Suche und Aufräumen. Die Sicherung bleibt, wie sie ist.” The switch takes effect immediately. Leave Settings open so the person can change their mind. **Done** takes them to Photos when turning it on and the full library when turning it off. Preserve any open work in a project until the person leaves it.

- Off on a new installation and when updating from a version without this choice. Keep an existing preference on later updates. A link on the empty Android start page can open this setting. Never infer it from screen size or enable it after a login.
- One local preference per server and account on this installation. The same person can keep projects on a tablet and use Phone mode on a phone. List the key prefix with account settings in `STAYS` in [movedSettings.ts](../../../frontend/src/shared/movedSettings.ts). Read it only after authentication. With no saved choice use the full view.
- Keep Settings, help and log out in **⋮**. Keep security notices, app lock and the account name at logout. Going back to the full view reveals the same projects, ratings and tools. Both views work on the same library.
- First release for the Android app connected to a server. An installed website cannot run the phone backup. The app without a server has its own local library. Leave those starts alone. Extend to iPhone once the same checks for background work, access to originals and deletion have passed there.

## Photos

A sketch for a phone held upright. The first two rows stay put. Day headings move with the photos.

```text
  Arciva    Fotos                    Kamera   ⋮
  ↑  3 warten auf WLAN                        ›
  Heute                              Auswählen
  ┌─────────────┬─────────────┬─────────────┐
  │ Hund        │ Meer        │ Hund        │
  │ Auf dem     │ Auf dem     │ Auf dem     │
  │ Handy       │ Handy       │ Handy       │
  └─────────────┴─────────────┴─────────────┘
  Gestern
  ┌─────────────┬─────────────┬─────────────┐
  │ Erdbeeren   │ Fahrrad     │ Café        │
  └─────────────┴─────────────┴─────────────┘
       Fotos         Suchen       Aufräumen
```

Show the account library by capture date, newest first. Show all origins. A picture from a previous phone might have no origin at all. The phone mark records how a picture arrived. The original may since have left the phone. Keep the choice **Only phone photos** in Search. Give each view its own filters and scroll position. A remembered RAW filter or sort order in the full library must never hide a new photo here.

**Kamera** opens the camera app of the phone. It saves to the gallery as usual. On return refresh the gallery through the existing library. Never upload the result separately. If the camera is unavailable, leave the button out. If the camera album lies outside the backup, say so in the backup line and offer to review the albums. Opening or cancelling the camera changes no rule. Taking pictures with the phone locked or from the home screen works just as well.

Use a full-width grid with at least three columns. A day label belongs to the first row of the day, even across pages. Keep the handle to jump through months. Show a mark with words for what waits or failed. Keep the cloud for pictures that need a download and the existing limits for mobile data. An offline preview alone says nothing about the original.

A tap opens the photo. Keep swipe, zoom, the position in the header and tap to hide the controls. Put **Teilen**, **Info** and **Papierkorb** within thumb reach, with the last separate. **Teilen** uses the existing export and share sheet. Info includes the date and what is known about the copy in Arciva. A photo that is only on this phone shows what it waits for and a way to the backup. Omit actions it cannot perform. Holding or **Auswählen** begins selection. Offer sharing and trash only where they work for the whole selection. Never silently leave out half of it.

## Back up the phone

The line under the title opens **Sicherung** in one tap. A fresh account with no photos gets the same action once in the empty view. A returning account without a rule sees all its earlier photos and the setup link above them.

1. **Sicherung einrichten…** names the signed-in account and server. Explain why Arciva needs access to all photos to find new ones while closed. Ask Android for access only here. If refused, keep the library available and explain how to allow access later.
2. Show **Kamera** selected when identified, with the number of photos and videos. Offer **Weitere Alben**. Leave screenshots and messengers out until chosen. If there is no known camera album, ask for a choice. Never silently select the whole gallery.
3. Default to existing and future files and unmetered Wi-Fi. Offer **Nur ab heute** and **Auch mit mobilen Daten**. Show what will be left out. A large first upload can take days. It can go on with the app closed. The phone decides when background work can run.
4. **Sicherung starten** saves one rule without a project. Cancel before this step sends nothing. Keep any question about AI separate. The usual backup keeps going after leaving Phone mode. Pausing in **Sicherung** keeps both copies.
5. Where rules already exist, show their albums, network and state. Continue with the existing rule editor under **Details**. Never replace several rules with a camera default. When somebody else backs up this phone, explain before taking over that their backup will pause. Reuse the explicit confirmation after changing server or account.

### What the line may promise

Start from [useBackup](../../../frontend/src/features/phone/useBackup.ts) and its account check. Read the following table from the top. Show one leading state, with all further problems and each rule behind the line. Never show a previous account’s numbers while waiting. The texts are examples for German.

| Situation | Line | On tap |
| --- | --- | --- |
| No fresh answer or a failed status request | Sicherung wird geprüft… / Stand unbekannt | Retry, keep the last known time labelled as such if it belongs to this account |
| No own rules, or only an offer of albums | Sicherung einrichten… | Start the steps above |
| Rules off or waiting for confirmation | Sicherung pausiert | Show destination and how to resume |
| Access lost, session expired, wrong server or library unreadable | Fotozugriff fehlt / Anmeldung nötig / Sicherung angehalten | Name the cause and the next step. Keep pending files |
| Server cannot be reached | Server nicht erreichbar | Keep the queue, show when known what waits, and retry automatically |
| Still counting | Sicherung wird geprüft… | Show the albums already chosen |
| Failed or too large | 2 Dateien nicht gesichert | List failures and size limits separately. Retry failures without promising that retry changes a limit |
| A file is being sent | Sicherung läuft · 3 ausstehend | Show current transfer, counts by rule and any other waits |
| Work waiting | 3 warten auf WLAN | Show the actual reason per rule. With several reasons say “3 ausstehend”. Retry respects the network and monthly limit |
| Camera excluded or a date limit applies | Kamera nicht ausgewählt / Sicherung ab 12. Juni | Show albums, files left out and the date. Offer to change them |
| No eligible files | Noch keine Aufnahmen | Check albums and dates |
| Nothing waiting in the selected albums | Keine ausstehenden Uploads | Show scope, last run if known and exclusions. List any outstanding edits separately |

Use file counts for the backup, tile counts for search. Never add global and per-rule totals. The [queue](../../../mobile/android/app/src/main/kotlin/io/github/jome92/arciva/backup/BackupQueue.kt) can include manual imports. Only attribute a wait to Wi-Fi if every pending file is accounted for by rules waiting for it. A just-saved rule with provisional zeroes is still being checked. If an older app lacks detail, use its existing backup screen.

[Sender](../../../mobile/android/app/src/main/kotlin/io/github/jome92/arciva/backup/Sender.kt) also finishes files deliberately deleted in Arciva. A completed queue or a cached preview is insufficient evidence that a particular file is safe to remove. Reserve “Auf dem Server” for a known server copy. Never use a count, origin, time or tile to authorise deletion.

## Search

Start with a search field and a short set of ways in. Keep the results in Search so that **Fotos** is always an unfiltered way home.

| What I remember | Way in | Limit |
| --- | --- | --- |
| “It was in May” | Choose a year and month, or type “Mai 2026”. Narrow to a day | Use capture date. Keep the dates of the camera when a time zone is missing |
| “It was a screenshot” | Screenshots, documents, received pictures or videos | Use existing kinds and file types. A screenshot from an unselected album may never have reached Arciva |
| “Near the lake” | Open the map and show photos in that area | Only where coordinates are known. Keep the map provider chosen by the operator |
| “The dog” | Search titles, captions, keywords and things already found. Offer people and things when available | Never turn on recognition or send a picture for analysis by opening Search |

Combine words and filters and show the count and removable filters. Call the reset **Filter zurücksetzen**. With no matches offer to clear the filters. If a query leaves out local photos, say “Noch nicht gesicherte Fotos fehlen in dieser Suche” and link back to Photos. Without a connection keep loaded results, show the gap and retry. Never present an unanswered query as zero matches. Closing a picture returns to the same results and position.

## Clean up

Lead with **Fotos durchsehen**. Show counts and sizes where available. Start with **Ähnliche Fotos** and **Screenshots** including the shortcut **Älter als ein Jahr**. Offer received pictures and notes where present. Documents may be the only copy of a receipt. Keep them searchable and out of the first suggestions. A category is a way to look, never a decision. Show AI suggestions with their reason only when allowed for phone photos. All core steps work with AI off.

Open a group to review at full size. In a series, let the person compare detail and choose which pictures stay. Begin with nothing marked for removal. Use **Behalten**, **Weiter** and **In den Papierkorb** with buttons as well as gestures. Keeping ends AI suggestions for this photo. Skipping makes no decision. Neither changes its kind. Undo follows the last decision. Only show phone groups for this account, across its phones, and make that scope visible.

| Action | In Arciva | In the gallery of this phone | Recovery |
| --- | --- | --- | --- |
| In den Papierkorb | Leaves library and projects, including a paired file | Local file stays if present. Automatic backup respects the deletion | Undo immediately or restore under **Aufräumen → Papierkorb** until expiry. Show the retention period reported by the server |
| Speicher auf dem Handy freigeben… | Verified original stays in Arciva | Remove the checked local copies after confirmation | Open or download again from Arciva. No local undo promised |
| Only on the phone, still waiting | Nothing to put in the server trash | Keep it out of both operations | Show why it waits. Let the person use the system gallery for a local decision |

After a move say “Im Papierkorb von Arciva. Auf dem Handy wurde nichts gelöscht.” If refused, restore the item and selection and offer retry. Name the effect on projects before a decision. After restoring, the same photo and edits return. The server’s trash policy still applies. A file removed for good is never sent back automatically.

Keep **Speicher auf dem Handy freigeben…** in a section of its own on Android 11 and later. Start at older than 30 days. Show the estimated count and bytes, destination and warning that Arciva may hold the last copy afterwards. Check each original again with the signed-in server just before removal. Skip files in the trash, missing, changed, unverifiable or with pending edits. If the server is unreachable, keep them. Honour Android’s confirmation and report the actual result, including a cancelled later batch.

Someone may also want to get rid of the screenshot on the phone. The trash explains that they can remove it in the gallery of the phone. Leave manual emptying of the trash and the existing option “Also what I deleted in Arciva” in the full view. Mixing these files into the space estimate would include possible last copies.

## Moving in and getting a picture back

After the first upload, offer **Sicherung prüfen** in the backup details. Show failures, files over the size limit and exclusions. Guide the person through a check they can do themselves.

1. Pick a recent picture and find it on another device signed in to the same account. Play a video there too if one was sent. This checks access to those items alone.
2. To recover the files as taken, point to [Download all originals](../../../docs/user-guide/exporting.md#download-all-originals) on a computer. Show the size before downloading. This archive contains the whole library and can be large. Sharing an edited JPEG serves a different purpose.
3. On a replacement phone, log in to browse the library. Choose separately which albums to send from this phone. No bulk download or upload starts on login.

Before switching, account for older albums that only the previous service holds. Point to the [existing move](../../../docs/user-guide/switching.md) for exports from Google Photos and Apple Photos. For OneDrive or Amazon Photos, use [ordinary folder import](../../../docs/user-guide/importing.md) for original files already downloaded to a computer. Files already on the server follow the usual duplicate checks. Do not ask for provider credentials, stop another service or remove its files. The Arciva server itself still needs an independent backup.

## Where the change fits

| Area | Reuse and change |
| --- | --- |
| Start and navigation | In [App.tsx](../../../frontend/src/app/App.tsx) choose the default start after authentication. Use a distinct path for each of the three places. Keep explicit project, share, login and other deep links intact. Share [AppNav](../../../frontend/src/components/AppNav.tsx) and the existing layout breakpoints. Return from a subpage to its caller, including with Android Back |
| Photos and Search | Give [ImageHubBrowser](../../../frontend/src/features/hub/ImageHubBrowser.tsx) a simpler set of controls. Reuse its paging, change feed, photo ID changes, date jumps, selection, viewer and sharing. Isolate filters from the full library and from the global source preference. Keep only visible rows and neighbours mounted. No second index |
| Backup | Use [the existing contract](../phone-photos/contract.md) and [ThisPhone](../../../frontend/src/pages/ThisPhone.tsx). Share one query. Refresh on entry, return to the foreground and after changes. Keep detailed polling on the open status page. Avoid repeatedly scanning a large gallery while browsing |
| Camera | Add a capability to the Android bridge to launch the system camera. Return to the same view on cancel or failure. Use the normal gallery observer for newly saved media |
| Clean up | Reuse [SortOut](../../../frontend/src/pages/SortOut.tsx), the similar groups with phone scope, [OneByOne](../../../frontend/src/features/hub/components/OneByOne.tsx), trash and [FreeSpaceDialog](../../../frontend/src/components/FreeSpaceDialog.tsx) with a path limited to backed-up files. Hide unsupported actions on older servers. Keep recovery reachable independently of suggestions |

Follow [the design rules](../../../docs/design-system/rules.md) for the header and menu (SCREEN-1, SCREEN-2), navigation (NAV-1 to NAV-5), selection (SEL-3 to SEL-7), undo and loss (UNDO-1, UNDO-2, BTN-3), changing state (LAY-17, SAVE-3) and touch sizes (BTN-7). At 360 × 640 the first pictures start in the top 30 percent. Below 500 px height put navigation on the left and collapse the backup line into the header. On wider Android screens put navigation at the top. All actions keep an accessible name and keyboard path.
