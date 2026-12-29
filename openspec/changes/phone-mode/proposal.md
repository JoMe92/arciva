## Why

Someone takes a photo with their phone, puts it in their pocket and wants to find it again next summer, even on a new phone. Today Arciva opens on projects. The way to turn on the backup starts in the menu of the library, the way to sort out screenshots starts in the filters, and the way to free space starts on “This phone”. A person who only wants their pictures has to learn all three paths.

## What Changes

Offer **Phone mode** (**Handymodus**) in **Settings → General**. On this phone, for this login, start with the pictures. The camera of the phone takes them. The Arciva server keeps them. A person who also edits photos on a computer keeps their usual workspace there.

| Place | What someone comes for | First thing they see |
| --- | --- | --- |
| Photos · Fotos | Did my pictures get home? | Today’s pictures and one line about the backup. Tap the line to set it up or see what waits. |
| Search · Suchen | Where is the picture of the boat from May? | Search by words, jump to a date or browse by kind. Look across the whole account, including pictures from an earlier phone. |
| Clean up · Aufräumen | Which pictures can go? Why is my phone full? | Review similar shots and screenshots, restore from the trash, or make room **on this phone**. The two ways of removing photos say which copy stays. |

Changing the view has no effect on uploads. Starting the backup is a separate choice that names the account, server, albums and network. Nobody needs to create a project, enable AI or give up the full view.

## Impact

- Start in the Android app with a server. Keep the existing app as the default. Keep the browser and desktop as ways to reach the same library, including after a phone is lost.
- Add [phone-mode](specs/phone-mode/spec.md) and amend [main navigation](specs/adaptive-layout/spec.md) for this choice only. Leave the full view and its shortcuts intact.
- Build on [phone photos](../phone-photos/proposal.md), [the library](../../specs/photo-library/spec.md) and [the trash](../../specs/photo-trash/spec.md). Reuse the upload queue, account checks, search and original files. No server setting, new photo store or second upload path.
- The one new phone action opens the system camera where available. Photos taken outside Arciva follow exactly the same path.

The [design](design.md) follows a person from their first backup to a replacement phone. The [tasks](tasks.md) list what to build and how to tell whether it works. This is a proposal.
