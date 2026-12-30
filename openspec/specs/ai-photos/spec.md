# ai-photos Specification

## Purpose
What an AI does with the photos of an account, and who decides about it.

## Requirements

### Requirement: Unlock with a subscription
The settings SHALL offer the AI functions to each account. They SHALL need Claude Code or Codex on the server, and a sign-in managed by that program and completed on the provider’s page. Arciva SHALL NOT ask for, receive or store the credentials, and SHALL notice the sign-in without a reload. No photos, descriptions or requests to the assistant SHALL be sent before the user has switched the functions on, next to a note on who receives what.

While the AI functions are off, users SHALL be able to choose an installed program (Claude Code or Codex) for photos and chat in the settings on every device. The choice SHALL apply to their account across devices, with the server default until a choice is made. Choosing a program SHALL NOT enable the AI. The settings SHALL show which programs are installed and who receives the photos. Checking the AI state SHALL NOT require starting both programs.

#### Scenario: Choose before signing in
- **WHEN** a user chooses Codex on a server with Claude Code as the default
- **THEN** the settings name OpenAI and offer the sign-in for that account in Codex
- **AND** after activation Codex analyzes its photos while other accounts keep their choice

#### Scenario: Change while enabled
- **WHEN** a user tries to change the program while the AI is on
- **THEN** the server refuses the change and keeps the existing program

#### Scenario: Outdated settings
- **WHEN** the app tries to enable AI with a program different from the one now selected for the account
- **THEN** the server refuses to enable it

#### Scenario: Not signed in
- **WHEN** a user opens the settings and has not signed in
- **THEN** a command for the sign-in is available and can be copied

#### Scenario: Sign in to Codex on a phone
- **WHEN** a user starts a Codex sign-in in the settings for photos and chat or for search
- **THEN** the user can open the OpenAI device page and enter the one-time code there without using a terminal
- **AND** the sign-in alone changes neither the chosen program nor permission to send photos

#### Scenario: Cancel or expire
- **WHEN** the user cancels or the code expires
- **THEN** Arciva stops waiting and allows a new attempt
- **AND** another account cannot retrieve or cancel the pending attempt

#### Scenario: Signed in
- **WHEN** the user has completed the sign-in while the settings are open
- **THEN** the functions can be switched on

#### Scenario: Two accounts
- **WHEN** one of two accounts signed in
- **THEN** the photos of the other account are not analyzed

### Requirement: Switch off at once
From the moment a user switches the functions off, nothing of this account SHALL be sent any more, also by work that has begun. Right before each request to a provider, the server SHALL check that the functions are still on: for a photo after it was turned and read, for each step of a search, for descriptions that are prepared for the comparison, and for each answer of a tool of the assistant. Switching off SHALL end the running request of the assistant, and the chat SHALL say why. What a provider has received before SHALL NOT count as sent afterwards, as it cannot be called back. Other accounts SHALL NOT notice anything. A problem that the server notes at the same time SHALL NOT switch the functions on again.

#### Scenario: Photo that is being prepared
- **WHEN** a user switches the functions off while the server turns or reads a photo for the analysis
- **THEN** the photo is not sent, also if the functions are switched on again right away

#### Scenario: Search that runs
- **WHEN** a user switches the functions off while a search has understood the question, but not yet read the descriptions
- **THEN** no description is sent, and photos are only found by their look

#### Scenario: Assistant that works
- **WHEN** a user switches the functions off on another device while the assistant works
- **THEN** the program ends, the chat says that the AI functions were switched off, and what was changed until then stays and can be undone

#### Scenario: Two accounts
- **WHEN** one of two accounts switches the functions off
- **THEN** photos, searches and requests of the other account go on

### Requirement: Analyze imported photos
While the functions are on, each imported photo SHALL get a detailed English description of what can be seen: subject, objects, surroundings, readable text, light, colors and mood, with smaller things in the background too. It SHALL NOT invent details. The AI SHALL see the photo after the server has turned it upright by itself, and SHALL only turn photos the server left as they were. The description SHALL be written to the metadata of the file, or to the sidecar of a RAW file, and SHALL be found by the search. Imports SHALL NOT wait for the analysis. Several photos SHALL be analyzed at the same time, as many as configured, and the next one SHALL start as soon as one is done.

Before a user starts the analysis of earlier photos, the settings SHALL show how many photos are included. A visible note above the button, also available as its accessible description, SHALL name the program and the company that receives smaller copies, explain that the analysis counts towards the plan and say that it pauses and resumes automatically at the limit. If the time or usage cannot be estimated reliably, the note SHALL say so.

#### Scenario: Import
- **WHEN** a sideways photo is imported
- **THEN** it can be opened at once, and is upright and described a little later without a reload

#### Scenario: One answer takes long
- **WHEN** many photos wait and the answer for one of them takes long
- **THEN** the others are analyzed in the meantime

#### Scenario: Photos from before
- **WHEN** a user switches the functions on
- **THEN** older photos are only analyzed after the user asks for it

#### Scenario: Earlier photos and retries
- **WHEN** Codex handles photos, another program handles search, two photos have never been analyzed and one failed
- **THEN** the button offers to analyze three photos
- **AND** before the user presses it, the explanation names Codex and OpenAI, says the analysis counts towards the plan and that the time and usage are unknown

### Requirement: Show that photos are analyzed
While photos wait for the analysis, the header SHALL say so and how many are left, on every page that has it. It SHALL wait until the photos themselves are prepared, and MUST NOT cover the page by itself.

#### Scenario: After an import
- **WHEN** 60 photos are prepared and the analysis has 40 of them to do
- **THEN** the header says that the AI has 40 left

### Requirement: One analysis for RAW and JPEG
The RAW and the JPEG file of one shot SHALL only be sent to the AI once, in a project or not. Both SHALL get the same description, search words and suggested rating with its reasons. Two files belong together if they are in the same account and have the same name and capture time, and no other JPEG or RAW file fits. Photos that are only in folders for exports SHALL be analyzed on their own. If both wait, the JPEG SHALL be sent, and the RAW file only if that fails. Judging one of them again SHALL judge both again, with one request. A result without reasons SHALL NOT be taken over.

#### Scenario: Both files are imported
- **WHEN** a RAW and a JPEG file of the same shot are imported
- **THEN** only the JPEG is sent, and both files get its result

#### Scenario: The other file comes later
- **WHEN** a file is imported whose other file was analyzed before
- **THEN** it gets that result, and nothing is sent

#### Scenario: Same name, other shot
- **WHEN** a RAW and a JPEG file have the same name but were taken on different days
- **THEN** each is analyzed

### Requirement: Suggested ratings
The AI SHALL only suggest ratings from 1 to 5 stars. A suggestion SHALL look different from a rating of the user, SHALL NOT be written to files as the rating and SHALL disappear once the user has rated, picked or rejected the photo. The user SHALL be able to take over the suggestions of one or many selected photos in one step, and to undo it. Existing ratings SHALL stay.

#### Scenario: Several photos
- **WHEN** a user selects three photos, one of them rated, and uses the AI ratings
- **THEN** two photos get the suggested rating and the rated one keeps its own

### Requirement: Reasons of a rating
The AI SHALL say what a photo seems to aim for, and judge it by that: grain, blur, few colors or an unusual crop SHALL NOT count against a photo they suit, nor SHALL its number of pixels. Each suggestion SHALL be stored with the points and a reason for technique, composition and subject, how much each counts, what could make the photo better, and which program judged it and when. An answer without reasons SHALL NOT be accepted. Users SHALL see all of this at the photo, and the assistant SHALL answer from it and SHALL NOT guess reasons that are missing. It SHALL be stored whether stars were taken over from a suggestion or given by the assistant, and why; stars of the user have no such note. All of this SHALL be written to the metadata of the stored file, or the sidecar of a RAW file, in fields of its own, and SHALL NOT be in exported files.

#### Scenario: Why one star
- **WHEN** a user asks the assistant why a photo has a suggestion of one star
- **THEN** the answer names the stored reasons for technique, composition and subject

#### Scenario: Judged by an earlier version
- **WHEN** a photo has a suggestion without reasons
- **THEN** the user is told so, and can have it judged again, alone or together with all others

#### Scenario: Second look fails
- **WHEN** a photo is judged again and the program gives no answer
- **THEN** the first suggestion stays

### Requirement: Filter by stars
The star filters of library, smart albums and projects SHALL count the suggested stars of a photo as long as its suggestion is shown, and otherwise only the stars of the user. The assistant SHALL be able to count only the stars of the user.

#### Scenario: Suggested and own stars
- **WHEN** a user filters by four stars and up
- **THEN** unrated photos with four or five suggested stars are shown as well, and a photo the user gave two stars is not, whatever the AI suggests

### Requirement: Suggested picks
A pick SHALL only be suggested for photos fit for a portfolio: with a high score, and among the best of all analyzed photos of the account. An import without a pick is fine. The library SHALL be able to show only these photos.

#### Scenario: Better photos arrive
- **WHEN** better photos are imported into a large library
- **THEN** photos that no longer belong to the best lose the suggestion, while picks of the user stay

### Requirement: Search by meaning
Library and projects SHALL find photos for a question in any language, by what the descriptions mean, with the best matches first. Other filters SHALL still count. It SHALL start when the user asks for it, and by itself when no photo has the typed words and either only the look of the photos counts, or a text service chooses the photos and the user allows it. The user SHALL be able to return to the search for words. While there is no answer, library and projects MUST NOT show photos or a number of photos, and MUST NOT load the list of all photos.

#### Scenario: Other language, other words
- **WHEN** a user searches by meaning for "Schmiererei an der Wand"
- **THEN** photos described as graffiti are found

#### Scenario: Small detail
- **WHEN** a photo has a long description and the user searches by meaning for something at its end
- **THEN** that part of the description counts as well

#### Scenario: Words
- **WHEN** a user types "graffiti" and photos have that word
- **THEN** they are shown at once, and the search by meaning is offered

#### Scenario: Not all photos are analyzed
- **WHEN** a user searches by meaning while 575 photos are not analyzed
- **THEN** the results say that these photos cannot be found this way

#### Scenario: No photo has the words
- **WHEN** a search for words finds nothing
- **THEN** the empty page offers the search by meaning

#### Scenario: The search runs
- **WHEN** a search by meaning has no answer yet, in the library or in a project
- **THEN** the middle of the page says so in place of the photos, and offers to cancel it

#### Scenario: The search fails
- **WHEN** a search by meaning ends with an error
- **THEN** the middle of the page names the reason, and offers to try again and to search for words, instead of showing all photos

### Requirement: A search outlasts the connection
A search by meaning SHALL go on when the connection of whoever asked ends. The server SHALL remember an answer that a model chose for ten minutes, for the same account, question, project, conditions taken back, settings of the search and day. The same question at the same time SHALL only be searched once. Failures, and answers that say why no model chose, MUST NOT be remembered. The apps SHALL ask again by themselves when the connection ended, once they are in front again and have a network.

#### Scenario: Another app in between
- **WHEN** a user leaves the app on a phone during a search, and returns
- **THEN** the search goes on, and its answer is shown without asking the AI again

#### Scenario: Twice at once
- **WHEN** the same question of an account arrives a second time while the search runs
- **THEN** both get the answer of the one search

#### Scenario: Another account
- **WHEN** another account asks the same question
- **THEN** it gets an answer from its own photos

#### Scenario: Failed search
- **WHEN** a search failed and the user tries again
- **THEN** it is searched again

### Requirement: Where the time of a search goes
The log SHALL name the duration of each step of a search by meaning: comparing the look, the preselection, and each answer of an AI on its own, with the program or service that gave it. It MUST NOT contain the question or what is in the descriptions. If more descriptions are there than the AI reads and no embeddings are used, the AI SHALL turn the question into words while the photos are read and compared.

#### Scenario: Slow search
- **WHEN** a search by meaning was slow
- **THEN** the log tells whether the preselection or an AI took the time

#### Scenario: Failed answer
- **WHEN** an AI gives no answer
- **THEN** the log names the step and how long it took until then

### Requirement: Fast preselection
Finding and ordering the descriptions that a model reads SHALL take less than a second on the reference machine with 54,000 photos, without the time of an AI. The server SHALL prepare the words of each description once for this, in small steps beside the other work. A new or changed description, caption or metadata, a photo in the trash and a deleted photo SHALL count at once, also before the words are prepared. The order SHALL NOT depend on whether the words are prepared.

#### Scenario: Update with a large library
- **WHEN** a new version starts with descriptions that are not prepared
- **THEN** a search finds the same photos as later, only slower, until all are prepared

#### Scenario: Changed caption
- **WHEN** a user changes the caption of a photo and searches for a word of it
- **THEN** the photo is found, and no longer by the caption before

### Requirement: Search by the look
While things are recognised, the search by meaning SHALL also compare the question with what the photos look like, on the server itself. This SHALL work without the AI functions, and SHALL find photos without a description. Photos that are not close enough SHALL be left out. With descriptions, the look SHALL help to choose the candidates, and photos without a description SHALL follow those that were chosen, unless the question says what must not be there. A search SHALL NOT wait for a model to be downloaded.

#### Scenario: No AI
- **WHEN** a user without the AI functions searches for "rotes Fahrrad"
- **THEN** photos that look like a red bicycle are found, and nothing is sent

#### Scenario: The AI cannot answer
- **WHEN** the limit of the plan is reached during a search
- **THEN** the photos found by their look are shown, and the search says why

#### Scenario: Two accounts
- **WHEN** a user searches
- **THEN** photos of other accounts are neither found nor compared

### Requirement: Conditions in a question
Dates, a number of stars and names of recognised people in a question SHALL limit the photos before the search by meaning, in English and German. The search SHALL show each condition it has read, and the user SHALL be able to take each back. Conditions SHALL NOT be part of what is sent to an AI. A question with nothing but conditions SHALL NOT be sent to an AI.

#### Scenario: Date and name
- **WHEN** a user searches for "Anna am Strand, Sommer 2024"
- **THEN** only photos of Anna from June to August 2024 are ranked by "am Strand", and both conditions are shown

#### Scenario: Misread
- **WHEN** a user removes a condition
- **THEN** its words are part of the question again

#### Scenario: Too many
- **WHEN** more photos meet the conditions than can be listed
- **THEN** the newest are shown, and the search says how many more there are

### Requirement: Who prepares and who answers a search
Each account SHALL choose, apart from each other, whether a text service prepares the search with embeddings of the descriptions, and who chooses the photos: Claude Code, Codex or the text service. Only what is ready SHALL be selectable: a program after the sign-in, the service with a key. Without a separate choice, the program for photos and chat of this account SHALL choose the photos, or the text service if the server has a key for it and the user has none. Programs SHALL use a small model for it by default. The analysis of photos and the assistant SHALL NOT depend on this choice.

#### Scenario: Embeddings of the service, choice of Claude Code
- **WHEN** a user has a key for the text service and lets Claude Code choose
- **THEN** the service gets descriptions and questions for embeddings, and Claude Code reads the candidates

#### Scenario: Not signed in
- **WHEN** a user is not signed in to Codex
- **THEN** Codex cannot be chosen, and the settings offer the sign-in

#### Scenario: Limit of the plan
- **WHEN** Claude Code chooses the photos and the limit of its plan is reached
- **THEN** the search says so, and the paid service is not asked instead

### Requirement: Settings explain the search
The settings of the search by meaning SHALL say whether a search by description is ready and with what, SHALL say that it needs no key, and SHALL show its two steps apart from each other: the ways in which candidates are found, each with whether it is on for the account, and who chooses the photos. The ways SHALL be the search words that the chosen program or service makes from the question, the look of the photos, and the comparison of the meaning by the text service. For the look, the settings SHALL tell apart that it is compared, that the server is not ready for it yet, and that the user has not turned it on, and SHALL say where to turn it on. For the comparison by the text service, the settings SHALL say that it is optional, that it saves the request for search words if there are more descriptions than the AI reads, that the service bills it, and what is sent there. For each choice of who chooses the photos, they SHALL say who pays for it.

#### Scenario: No key
- **WHEN** a user without a key opens the settings
- **THEN** the search words are shown as on, the look as on if it is compared, and the comparison by the text service as off and optional

#### Scenario: The chosen program is signed out
- **WHEN** the program that chooses the photos is not signed in any more
- **THEN** the settings say that it is not ready, and do not show the search words as on

#### Scenario: Look not turned on
- **WHEN** a user has not turned on the recognition of things
- **THEN** the look is shown as off, with the name of the switch that turns it on

#### Scenario: Descriptions are still prepared
- **WHEN** a user has a key and the text service has not prepared nearly all descriptions yet
- **THEN** the settings show how many are prepared, and say that searches work as without a key until then

#### Scenario: Older server
- **WHEN** the app is newer than its server, which does not say whether the look is compared
- **THEN** the settings leave the look out instead of guessing

### Requirement: Own key for the text service
Users SHALL be able to enter, replace and remove a key in the settings. It SHALL be tried before it is saved, stored encrypted, used only for their account, and never be sent back or written to a log; only its last four characters SHALL be shown. The settings SHALL warn if the connection is not encrypted, and SHALL say why the service refuses a key. An own key SHALL replace that of the server. The address of the service SHALL only be set by the server. No restart SHALL be needed.

#### Scenario: Wrong key
- **WHEN** a user enters a key that the service refuses
- **THEN** the settings say so, and nothing is saved

#### Scenario: Two accounts
- **WHEN** one of two accounts has a key
- **THEN** descriptions of the other account are not sent to the service

#### Scenario: No credit left
- **WHEN** the service refuses a key that worked before
- **THEN** the settings say why, and searches work without the service

### Requirement: Text service for the search
Only descriptions, dates, ratings and questions SHALL be sent to a text service, never photos. If the chosen service fails, the program for photos and chat of the account SHALL answer.

#### Scenario: The service fails
- **WHEN** the text service gives no answer to a search by meaning
- **THEN** Claude Code or Codex answers it

### Requirement: Work of the user stays
The analysis SHALL NOT replace a description that exists, and SHALL NOT turn a photo the user has turned or edited.

#### Scenario: Edited during the import
- **WHEN** a user edits a sideways photo before the analysis is done
- **THEN** the photo is not turned

### Requirement: The program is not available
Photos SHALL wait while the user is signed out, the limit of the plan is reached or the program gets no answer, and the settings and the library SHALL say why. For a limit, they SHALL name which one it is and when it ends, if the program says so, and the settings SHALL say that the photos continue by themselves. Photos SHALL continue shortly after that time, and SHALL be tried in between, as a limit can end earlier. Only limits of the plan SHALL be shown as such. One photo SHALL be enough to find out whether there are answers again. A photo that fails three times for another reason SHALL be given up until the user asks again.

#### Scenario: Limit of the plan
- **WHEN** the limit is reached during an import
- **THEN** the photos are imported, and analyzed once there are answers again

#### Scenario: End of the limit
- **WHEN** the weekly limit of Claude Code is reached and photos wait
- **THEN** settings and library name the weekly limit with the day and time it ends, in the time zone of the user

#### Scenario: Search at the limit
- **WHEN** a user searches by meaning while the limit is reached, and the look of the photos finds nothing
- **THEN** the search says so, with the time it ends if known, and can be tried again
