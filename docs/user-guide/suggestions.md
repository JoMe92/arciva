# Suggestions and AI

Arciva helps with the decisions that take the most time: how to correct a photo, which of ten similar shots to keep, and how good a photo is. These are always suggestions. You decide, and you can undo everything.

| Function | Where it runs |
| --- | --- |
| [Automatic corrections](#automatic-corrections) | On your server |
| [Best of similar photos](#best-of-similar-photos) | On your server |
| [Photos that lie on their side](#photos-that-lie-on-their-side) | On your server |
| [People and things](#people-and-things) | On your server, or on [your computers that help it](../helpers.md) |
| [Descriptions and suggested ratings](#descriptions-and-suggested-ratings) | Claude or ChatGPT |
| [Suggested deletions](#suggested-deletions) | Claude or ChatGPT |
| [Search by meaning](#search-by-meaning) | On your server, better with Claude or ChatGPT |
| [Assistant](#assistant) | Claude or ChatGPT |

The first four need nothing else, and no photo leaves your own computers. People and things are off until you turn them on in the settings, and what needs Claude or ChatGPT until you [switch on the AI](#switch-on-the-ai).

## Automatic corrections

Arciva measures the brightness, the colours and the lines of a photo and suggests values that suit it. Two photos therefore get different corrections.

![The menu Auto with exposure, white balance, straighten and all corrections](images/auto.webp "Auto works on the open photo or on all selected ones.")

1. Open a photo, or select several.
2. Choose **Auto**, then **Exposure**, **White balance**, **Straighten** or **All corrections**.
3. A message tells you what was corrected. **Undo** takes it back.

![A dark photo before the correction](images/auto-before.webp "Before") ![The same photo after the correction](images/auto-after.webp "After All corrections: exposure and white balance")

![A lighthouse with a tilted horizon](images/straight-before.webp "Before") ![The lighthouse with a level horizon](images/straight-after.webp "After Straighten")

The result is ordinary slider values in the **Edit** tab. Change them as you like. If Arciva finds nothing to improve, it leaves the photo alone.

**Straighten** goes by upright walls, posts and horizons, and turns a photo by at most 7.5 degrees. If the lines contradict each other, as in a view up a tower, or a horizon disappears in the haze, it changes nothing. A crop of your own is replaced by **Straighten**, and stays with **All corrections**.

Automatic corrections do not know what you intended. A silhouette or a foggy morning may become too bright. Use **Undo** in that case.

## Best of similar photos

**Library → Similar photos** groups shots that show nearly the same and marks one as **Suggested**. The comparison runs in the background, and the page says [how far it is](library.md#similar-photos). Photos that you rated or picked come first, then those with more to show, for example a higher resolution.

![Groups of similar photos, one photo in each marked as suggested](images/similar.webp "Nothing is removed until you choose it.")

Open a photo to look closely. **Mark the others** selects all photos of a group but the suggested one. **Move to trash** then moves all selected photos to the trash, where you can restore them. **Keep all** leaves the photos as they are, and the group does not come back until another photo joins it.

## Photos that lie on their side

Some files lost the note about how the camera was held. Soon after the import, a small model on your server finds the top of such a photo and turns it upright. If it is not sure, the photo stays as it is, and the file never changes.

For photos you already have, select them and choose **Turn upright**. Only those that need it are turned, and **Undo** takes it back.

## People and things

Arciva can find out what is in your photos, and in which others the same person, animal or thing is: not just any bicycle, but this one.

Recognition runs on your Arciva server or on computers its owner has connected as [helpers](../helpers.md). It works independently of sending photos to an AI provider for descriptions.

1. Open **Settings → AI**, go to **People and things**, and turn on **Find animals and things**, **Recognise people**, or both.
2. The server looks at new photos after each import. For those you already have, choose **Look at … photos from before**. On a small computer, this takes hours or, for a large library, days, unless [a faster one helps](../helpers.md). You can go on working, and new photos come first.

After an update, Arciva can regroup faces it has already found. To find faces it missed, for example behind somebody on a group photo, choose **Look at … photos from before** when the button comes back. Arciva keeps your names, confirmations and refusals.

**Find a kind.** Search for `bicycle`, `dog` or `car`, also in German, or choose **Filters → In the photo**. Several kinds mean that all of them are in the photo.

**Find the same one.** Open a photo and choose **Info**. Below **In this photo** are the people and things that were found. Tap one, then **Where else?**. The result is in two parts: **Probably the same** and **Similar**. Select photos and say **The same** or **Not the same**. Each answer makes the next results better, because the same car looks different from the front and from the side. **Compare with everything** also searches among other kinds, if the kind was not recognised in another photo.

While **Where else?** compares photos, the seconds below the bar tell you how long you have waited. The results appear together. If the comparison fails, choose **Try again**.

![A window with a thing from a photo and the button Where else](images/things.webp "A thing that was found in a photo")

**Give a name.** "Anna" or "My red bicycle" then works in the search, in **Filters → Who or which**, and in [smart albums](library.md#smart-albums). If you give the same name twice, both become one. A name with a question mark is a guess: tap it to say **Yes** or **This is not Anna**.

**Library → People and things** shows everybody and everything with a name. When three clear faces in separate photos look enough like one another, they appear together below **Who is this?**. If a face fits two people equally well, Arciva leaves it for you to identify under **Unknown faces**.

**Correct a person.** Tap somebody there to see all photos. Below **Please check** is what Arciva only thinks, the least certain first. Select the wrong ones and choose **Not this person**, or **This is somebody else…** to say who it is. Faces that look like the wrong ones leave with them, and a message says how many. The date below a face opens the whole photo. You can also name, hide or forget somebody here.

**See hidden entries.** Choose **Show hidden** on **People and things** to see them until you leave the page. To keep an entry visible, open it and choose **Do not hide**.

**Is this the same person?** If two groups look alike, the page asks. **Yes** makes them one, for example somebody with and without a beard. **Unknown faces** shows clear faces that belong to nobody: select those of one person and give them a name.

**Does Arciva learn from this?** Yes, for your library. The models themselves stay as they are, but every new face is compared with the faces you confirmed, and with those you refused. A few confirmed photos from different sides and years help most.

**Find by the look.** With **Find animals and things** on, [Search by meaning](#search-by-meaning) also works without the AI. **Photos that look like this**, below **In this photo**, shows photos with a similar scene, light and mood in the library, the closest first.

**Something is missing?** Choose **Mark something** and click on it in the photo. Arciva finds its outline and can then look for it like all others.

What it cannot do:

- Tell apart two things that look the same, such as two bicycles of the same model.
- Recognise somebody from behind. **Where else?** can suggest photos with similar clothes if the two shots are at most six hours apart. Clothes alone never put a photo in a person's group.
- Look at videos.

> **Faces are biometric data.** They stay in the database of your server, and are not in exports, shared galleries or backups of projects. The [assistant](#assistant) does not learn the names at first. Turn on **Tell the assistant the names** if you want to ask it for "Anna by the lake". Then the names also go to Claude or ChatGPT. It never gets what Arciva knows about a face, and it does not recognise anybody by itself. If you take photos for others, you usually need the consent of the people in them. Turning **Recognise people** off deletes what Arciva knows about faces, and the names of people.

## Switch on the AI

The following functions use your own subscription to Claude or ChatGPT, through the program Claude Code or Codex.

> The Docker image contains neither program. Use the [desktop application](../desktop.md) or another installation without Docker.

[Install the program](../ai-setup.md) on the computer that runs Arciva. On your phone, in the desktop app or in a browser, open **Settings → AI**, choose **Claude Code** or **Codex**, sign in and choose **Turn on AI**. Your choice applies to photos and the assistant on all your devices.

With Codex, choose **Sign in with ChatGPT** and follow the [steps for the device code](../ai-setup.md#codex-with-chatgpt). You can do this without opening a terminal on the server. Both programs can develop photos in chat, use layers and looks, organise projects and undo changes. The same actions need your confirmation with either program.

To switch programs, choose **Turn off AI** first. After switching, start a **New chat** if you want to keep earlier messages out of requests to the new provider.

![The AI section in the settings](images/ai-settings.webp "The settings show how many photos were analyzed.")

**What is sent:** a small version of each analyzed photo, your requests, and small versions of the photos the assistant looks at. They go to Anthropic (Claude) or OpenAI (Codex) and count towards your plan. Leave the functions off for photos that must not leave your server. Each account decides for itself, and **Turn off AI** stops it at once: photos that wait are not sent, and a request to the assistant ends. What Claude or ChatGPT has received before cannot be called back.

If the 5-hour or weekly limit of your plan is reached, a message says so and when it ends, if that is known. Photos wait and are then analyzed by themselves. The import does not wait for it. The assistant finishes the photos it is changing, but does not go on by itself with the rest of a request: choose **Continue** in the chat.

The pictures below show example values.

### Descriptions and suggested ratings

For photos you already have, open **Settings → AI**. The number on **Analyze … from before** includes photos whose analysis failed. The note above the button tells you who receives smaller copies. The analysis counts towards your plan. Arciva cannot predict how much it will use or how long it will take.

The AI describes in English and in detail what a photo shows, so that the search also finds small things in it, and suggests one to five stars. Only the best photos of your whole library get a suggested pick.

![A photo with a suggested rating of four stars](images/ai-photo.webp "Suggestions have a dashed border and the sign of the AI. Your own stars look different.")

![A project with suggested ratings and the button Use AI ratings](images/ai-ratings.webp "Below the photos, one button takes over all suggestions of the selection.")

- As long as the AI still looks at photos, a ring at the top says how many are left. Descriptions and stars appear one after another, and you can go on working.
- **Use** accepts the suggestion. On a narrow phone this button is above the stars. **Use AI ratings** does this for all selected photos.
- Photos that you have rated, picked or rejected keep your decision, and their suggestion disappears.
- The star filters of the library, smart albums and projects count suggested stars as well, until you have rated, picked or rejected the photo.
- The RAW and the JPEG file of one shot are analyzed once and get the same result, if name and capture time are the same.
- The description is also written into the details of the stored file, or into the `.xmp` file of a RAW photo. The suggestion and its reasons are there too, in fields of their own (`XMP-arciva`), so that they are never mistaken for your rating. Exported photos do not contain them.
- A description that exists stays as it is. This also counts for shorter ones from earlier versions.

**Why this rating?** Below the stars, **Why 4 stars?** shows what the photo seems to aim for, the points and reasons for technique, composition and subject, and what could make it better. It also says whether you took over the stars or the assistant gave them. The AI is told to judge a photo by its own intention: grain or an unusual crop is not a fault if it suits the picture. Taste differs, and yours counts.

Photos judged by earlier versions have no reasons. **Judge again** there, or **Judge … photos again, with reasons** in **Settings → AI**, asks once more. Your own stars stay.

### Photos of your phone

A phone also holds screenshots, letters and chats. The AI therefore does not see [photos of your phone](library.md#photos-of-your-phone) until you allow it, even if it is on for all others. The app asks once, after the first rule of the [backup](phone.md#back-up-the-photos-of-the-phone), or after an update if you have a rule already. If you close the question, the answer is **No**. You can change the answer at any time in **Settings → AI**:

| Choice | What is sent |
| --- | --- |
| **No** | No photo from the phone, and no description of one. This is the choice at first |
| **Yes, without screenshots and documents** | Only photos that your server has recognized as something else. For that, turn on **Find animals and things**. Without it, the photos wait |
| **Yes, all** | Everything from the phone |

If you allow more, choose **Save**. If you allow less, that counts at once. New photos are then analyzed after the backup. Those from before are only sent if you choose **Analyze … from before**. With **No**, photos that still wait are not sent any more. A photo that the provider has already received cannot be called back.

Descriptions that a photo already has count like the photo: with **No**, they stay on your server. You still find them by their words, the search by meaning and the assistant do not use them. If you allow it again, they do.

**What the assistant still sees:** if you ask it for photos, it gets file names, dates, camera, size, your stars and projects, also of photos of your phone. Without them, it could not sort or rate anything. It says that it may not see the picture. Stars that the AI suggested when it still could see a photo are not shown to it any more. Only if you search for photos by such stars, the photos are still found.

**Updated from version 0.53 or earlier?** Update the app as well, and open it once before you choose **Analyze … from before**. It then tells the server which photos came from the phone. Until then, the origin of all photos that were imported with their folder since 24 December 2026 is unknown, and the AI does not look at them. If photos of your computer are among them, **Settings → AI** says so and leads to **Sort out phone photos**. There, select them and choose **Not from the phone** under **More**.

### Suggested deletions

For photos of your phone, the AI also says how much you would miss them in a year. Photos you will hardly miss, such as an old timetable or a picture of the inside of a pocket, get an **X with a dashed border and a ✦**. Your own X has neither. The AI never deletes anything.

- The large view says why, in one sentence. In a project, it is in the info of the photo.
- **Keep** beside it ends the suggestion for good. **Undo** takes that back.
- A suggestion also ends when you rate, pick or reject the photo.

To go through all of them, choose **Filters → Suggested to delete** in the library, or [sort out the photos of your phone](library.md#sort-out-the-photos-of-your-phone).

### Search by meaning

The normal search finds words while you type. **Search by meaning** finds photos by what they show, in your own words and language. Choose it below the search, or press `Enter` in the field. "Schmiererei an der Wand" also finds a photo described as graffiti. **Search for words** takes you back. The search can take a minute or two. Until it has an answer, no photos are shown, and if it fails, **Try again** is in the middle of the page.

You can look at another app while Arciva searches: the server goes on, and the photos are there when you return. For ten minutes, the same question is answered at once and costs nothing again. Photos added in this time are missing in that answer.

There are two ways to find a photo, and Arciva joins them:

| | By the look | By the description |
| --- | --- | --- |
| Turn on | **Settings → AI → Find animals and things** | [The AI](#switch-on-the-ai) |
| Runs | On your server, nothing is sent | With Claude, ChatGPT or TensorX |
| Costs | Nothing | A part of your plan, or money |
| Good at | Scenes, things, colours, light | Details, text in the photo, "without people", what you wrote yourself |

If only the look is available, it answers alone, and a search starts by itself when no photo has the words you typed. It is less precise: some photos will not fit. If the AI cannot answer, for example at the limit of your plan, the look answers instead, and Arciva says so.

**Date, stars and names** in your question are conditions: "Anna am Strand, Sommer 2024" or "sunset last year with 4 stars". Each is shown below the search. If one was misread, tap it to search without it. Arciva understands them in English and German, for example `June 2024`, `24.12.2023`, `before 2020`, `letzten Sommer`, `last 7 days`, `mindestens 3 Sterne`, and the names from [People and things](#people-and-things). Seasons are those of the northern half of the earth. Conditions are read on your server, and are not sent as part of the question. A question with nothing but conditions, such as "photos from June 2024", asks no AI at all.

**Settings → AI → Search by meaning** says whether the search is ready, and with what. A search by description has two steps, and neither needs a key.

![The settings of the search by meaning, with the ways to find candidates and the choice of who chooses the photos](images/ai-search-settings.webp "Each way says whether it is on. Here, the search works with Claude Code and the look of the photos, without a key.")

**1. Find candidates.** If more than 120 photos have a description, Arciva first picks the 120 that could fit, in every way that is on:

| Way | What happens | On with |
| --- | --- | --- |
| **Search words** | Claude Code or Codex turns your question into search words, and Arciva looks for them in the descriptions | [The AI](#switch-on-the-ai) |
| **Look of the photos** | Your server compares the question with what the photos look like. Nothing is sent, and it costs nothing | **Find animals and things** |
| **Comparison by TensorX** | [TensorX](https://tensorx.ai/) compares the meaning of your question with every description | A key of your own |

With up to 120 descriptions, this step is not needed: all of them are read in step 2. The look of the photos also finds those without a description.

**2. Choose the photos.** An AI reads description, date and stars of the candidates and decides which photos fit. By default this is the program for your photos and assistant, or TensorX if the server provides the key and you have none of your own. A separate choice here stays in place when you change the program for photos and the assistant.

| Who chooses | What it costs |
| --- | --- |
| Claude Code or Codex | Part of your plan. If you choose the same program for photos and the assistant, they share that limit |
| TensorX | About one US cent per search, in December 2026. Your plan is only used if TensorX gives no answer |

**What a key for TensorX changes.** The search works without one. With a key, TensorX compares meanings in step 1, so Claude Code or Codex no longer has to make search words: with more than 120 descriptions, it is asked once per search instead of twice. With fewer, a key changes nothing in step 1. This costs about 7 US cents once for the descriptions of 10,000 photos, and next to nothing per search. Whether it also finds better photos has not been measured. Only with a key can TensorX also choose the photos in step 2, and only then is there **Search by itself**, which starts a search when no photo has the words you typed.

**Add a key:** create one only for Arciva in your account at TensorX, with a spend limit if it is offered there. Then choose **Add TensorX key…**. Arciva tries it, stores it encrypted and never shows it again. TensorX receives descriptions, dates, ratings and your questions, never photos. Until nearly all descriptions are prepared there, searches work as without a key. The switch beside **Comparison by TensorX** stops the comparison and keeps the key, and **Remove key…** removes it, after it has asked. If the key no longer works, the settings say so, and searches go on without it.

![Four photos of waterfalls found by meaning](images/ai-search.webp "\"Tosendes Wasser\" is German for roaring water.")

### Assistant

The other buttons stay in place while Arciva checks whether you can use the assistant. If a program is installed but AI is off for your account, choose **Assistant** in the page header to open **Settings → AI**.

**Assistant** or the key `A` opens a chat beside every page. Its sign is the frame a camera shows around what it has found, and it marks everything that comes from the AI. The button is also there when a photo fills the screen, in a slideshow, and when you compare photos. It knows which photo is open and which are selected, understands any language, and uses the same tools as you.

When you [compare photos](choosing.md#compare), tap **Assistant** next to the zoom controls. The assistant sees which photos are still in the comparison. Photos stored only on your phone stay out of the request.

![The assistant beside an open photo](images/ai-assistant.webp "The assistant suggests what you could ask.")

| You want to… | For example |
| --- | --- |
| Edit | "Make this photo a bit warmer." |
| Ask about a photo | "What works in this photo, and what does not?" "Why does it have this rating?" |
| Edit only a part | "Make only the sky darker." "Brighten the dog, and leave the rest." |
| Use a template for layers | "Use the template Darken the sky." "Prepare Dodge & Burn for me." |
| Develop scans of film | "Develop these negatives like a warm film." "Which films are there?" |
| Add grain | "Give this photo the grain of a pushed black and white film." |
| Even out a series | "Compare all edited photos and even out the brightness." |
| Hand over a whole task | "Sort all photos without a project by subject." "Choose the ten best." |
| Transfer a look | Attach a picture with the paper clip, or drop it: "Give my photo this look." |
| Try the style of a photographer | "Develop this photo in the style of Saul Leiter." There are 22 to choose from. For others, attach an example. |
| Learn how Arciva works | "How do I crop a photo? Show me." It highlights what to press. |
| Share photos with clients | "How do I connect Fly.io?" "How do I use the selection of my client?" |
| Find people | "Find more photos of the person in this photo." "Show me Anna and Tom together." This needs [recognition](#people-and-things) to be on. |
| Ask about photography | "Which aperture do I need at 85 mm and 2 m?" |

For a part of a photo, the assistant selects the sky, a person, an animal or an object, draws around an area, paints with a brush or uses a gradient. It checks the edge of the mask before it answers. The result is a normal layer with a name, which you can change or remove under **Edit → Layers**.

The assistant also knows the [templates for layers](editing.md#templates-ready-layers), including your own. Those with a gradient, a circle or an object it applies by itself. Those with a brush, such as **Dodge & Burn** or **Softer skin**, it only prepares: choose the layer under **Edit → Layers**, then **Brush**, and paint. On a computer, **Brush** is under **Mask**. The layers of **Dodge & Burn** turn the brush on by themselves. The photo does not change before that.

To compare a series, it measures the finished photos: brightness, contrast, lost shadows and highlights, and the white balance. Ask for the numbers if you want to see them.

**Share the screen:** the chat never covers the page. On a computer it is beside the page: drag its left edge to make it as wide as you like, up to half of the screen, and double-click the edge to reset it. **Half of the screen** gives the chat and the page a half each, and the width from before when you press it again. On a phone the page is in the upper half and the chat in the lower one. Escape closes the chat.

In a project, the side panels can narrow or collapse to leave room for your photos. You can still open a panel with its arrow. When you close the chat, the panels return to the widths you chose.

**In the settings and other dialogs:** the button **Assistant** at the top opens the chat beside the dialog, on a phone below it. What you have entered stays. The assistant learns which dialog and which part is open, shown as **About:** above the field, and the error message that is there. It never gets what is in the fields, and passwords, tokens and keys are taken out of the message. Below an error in **Settings → Sharing**, **Ask the assistant** prepares the question for you. To let the assistant open another page, close the dialog first.

**Copy:** **Copy** below an answer copies all of it. Commands for a terminal stand in a block of their own, with **Copy command**. If your browser does not allow this, for example without HTTPS, the text is selected, and you copy it yourself.

You can close the chat during a long task. A dot on its button shows when it is done.

**Several chats:** **New chat** begins another conversation and keeps the ones before. The name of the chat at the top opens the list of all chats, the one you used last first. A chat is named after its first request. If the chat list, a conversation or the projects for moving a chat do not load, choose **Try again**. This only reloads that list or conversation. It does not send a request to the assistant.

- **Projects:** a chat that begins while a project is open belongs to this project, and the list shows the chats of the open project first. **Move to a project…** changes that. It only sorts the list: a request is always about the page that is open.
- **Rename…** gives a chat another name.
- **Archive** takes a chat out of the list. **Archived chats** shows them: you can read them there, and **Unarchive** puts one into the list again.
- **Delete…** removes a chat with its requests and example pictures. What the assistant changed in your photos stays, and can then no longer be undone from the chat.

The assistant remembers a conversation only in its own chat, and works on one request at a time. If it works in another chat, the chat says so and leads you there.

**Many photos:** you can ask for thousands at once, for example "Edit all photos with 4 stars or more." The step shows how many are done, and you can use Arciva meanwhile. If the work is interrupted, the chat says how many photos were changed and how many are left. **Continue** goes on with exactly these, even after a restart of the server.

**Whose stars?** If some of these photos only have stars that the AI suggested, the assistant asks first. It tells you how many photos you rated yourself, and you choose between all photos and only yours.

In the **Looks** tool, **Look from the assistant…** has two shortcuts for this: **Like another picture…** and **In the style of…**.

![The tool Looks with the shortcuts to the assistant](images/ai-looks.webp "Looks by the assistant")

**You stay in control:**

![The assistant asks before it moves two photos to the trash](images/ai-task.webp "The question shows the photos. Without an answer, nothing changes.")

- You see each step, can stop at any time, and undo everything an answer changed at once. This works for your newest 30 answers. An older one says that it is too old to be undone.
- It asks before it moves photos to the trash, removes them from a project, or changes more than 50.
- It cannot delete anything for good, import from your device, change accounts or passwords, or reach the internet or your other files.
- It only uses the normal editing tools. It never generates pictures or changes the original image.
