# Trust and control

Before adding a button that grants access, sends data or changes who can see it, answer this question in the language of the interface. **“If I choose this, who gets what, for which task and for how long?”** State what stays available if the person declines. Put the consequence beside the choice, within its accessible description where it changes the decision. A link to help can explain the details.

The following are design and acceptance criteria for changes. The linked specifications define what Arciva supports. Apple’s [Privacy](https://developer.apple.com/design/human-interface-guidelines/privacy) guidance favours asking for the minimum access at the point of use. In Arciva an operating system, a server account, an AI provider and a gallery visitor each have **different permissions**. Record which one changes in the implementation brief.

## First use and accounts

Apple recommends learning through the task and delaying optional setup in [Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding) and [Managing accounts](https://developer.apple.com/design/human-interface-guidelines/managing-accounts). Choose the entry according to the actual build and destination.

| Entry | First useful step | Boundary to preserve |
| --- | --- | --- |
| [Android without a server](../user-guide/phone.md#use-it-on-this-phone) | Choose albums and work with the photos the phone makes available | No account, upload or request to an AI service. Connecting later still needs backup rules. |
| Server library on phone, web or desktop | [Check the chosen server](screens.md#logging-in), then sign in or create the first account (SCREEN-13) | Authentication protects the private library. Wait for the answer before exposing fields to autofill. Preserve a second factor step on reconnect. A stale answer cannot select another server’s form. |
| Visitor link | Open just the shared gallery, or ask for its password | Keep even the title private until verified. Viewing needs no Arciva account. |

After login use the [first step for the actual collection](recovery.md#decide-what-to-show). Defer optional recognition, AI and sharing setup. Distinguish logging out of a device from locking or deleting an account. [Server account management](../../openspec/specs/accounts/spec.md#requirement-the-owner-manages-the-accounts) belongs to the owner. Locking retains the photos. Deleting the account also removes its photos and galleries, with removal from a disconnected drive deferred until it returns. Name the affected account before asking for the owner’s password in [ServerAccounts](../../frontend/src/features/auth/ServerAccounts.tsx).

## Access to photos

Keep the system prompt in charge of the grant. Explain why the current task needs access before opening it. Never imitate a system prompt or draw attention to one of its choices. Use the result returned by the platform and recheck when the user returns from Settings.

| Result on Android | What the person should see |
| --- | --- |
| Still reading | A status in [NoPhotosYet](../../frontend/src/features/phone/PhoneAccess.tsx) when reading takes time. Keep a pending answer distinct from a confirmed empty library. |
| Selected photos only | In phone-only mode show those photos. Explain that new ones do not appear automatically and offer **Select more or allow all…**. |
| Denied | Explain the missing access in place and offer **Allow photos…**. If the system no longer prompts, give the [path to permissions](../../frontend/src/features/phone/problems.ts). Keep the way back available. |
| Full access | Re-read the library. For [automatic backup](../user-guide/phone.md#back-up-the-photos-of-the-phone), explain why full access is needed and which albums the rules include. A photo grant alone authorizes no AI processing. |

Exercise the [Android permission path](../../mobile/android/app/src/main/kotlin/io/github/jome92/arciva/backup/BackupPlugin.kt) separately from a browser file picker. In a picker, cancelling must leave the previous selection and destination unchanged. On the [phone web app](../user-guide/phone.md), use the capabilities actually available in that browser.

## AI and data

Apple’s [Generative AI](https://developer.apple.com/design/human-interface-guidelines/generative-ai) guidance covers disclosure, user control, fallibility and a usable experience when assistance is unavailable. For each new use, trace **both the picture and information derived from it**. Give the user a way to check a suggestion, correct it and continue manually.

| Operation | Explain before enabling | If the choice changes |
| --- | --- | --- |
| [Recognition](../../openspec/specs/photo-recognition/spec.md#requirement-recognition-on-the-server) | The server or its connected helpers process the photos. Separate things from people and explain biometric data. [Sharing names with the assistant](../../frontend/src/features/things/RecognitionSettings.tsx) is a further choice. | Before switching people off, confirm deletion of person names and face and body vectors. Keep the choice for things independent. Recognition vectors stay out of AI requests. |
| [Photo analysis and chat](../../frontend/src/features/ai/AiSettings.tsx) | Name the program, recipient, smaller copies, questions and plan usage. Choosing a program and signing in still leave activation to the account holder. Earlier chat messages may follow a continued conversation to a changed provider. | [Switching off](../../openspec/specs/ai-photos/spec.md#requirement-switch-off-at-once) stops further sends, including queued work and tool replies. Explain what already changed and can be undone. Data already received cannot be recalled. |
| [Phone photos](../../openspec/changes/phone-photos/specs/ai-photos/spec.md#requirement-consent-for-phone-photos) | Default to **No** in [ConsentChoice](../../frontend/src/features/ai/ConsentChoice.tsx). The restriction covers images and descriptions. File names, dates, camera, size, personal stars and projects can still reach the assistant when asked about photos. | Broader access needs saving. Narrower access takes effect immediately. With screenshots and documents excluded, wait for classification. Keep backup working even after refusal. |
| [Search by meaning](../../frontend/src/features/ai/SearchSettings.tsx) | Distinguish finding candidates from choosing the results. Name each recipient and payer. An optional text service can receive descriptions, dates, ratings and questions, never photos. | Keep chat and analysis settings independent. If the selected program reaches its limit, avoid switching silently to a paid service. Keep ordinary word search available. |

**Wait for the current account.** While its AI status is unknown, keep other controls and focus in place. [OpenAgentButton](../../frontend/src/features/agent/OpenAgentButton.tsx) reserves space without a tab stop. With an installed program and AI off, the header offers setup. Only offer chat when available. Check both header sizes and an account change in [AppNav tests](../../frontend/src/components/__tests__/AppNav.test.tsx).

**Distinguish automation from advice.** Once enabled, [analysis of new imports](../../openspec/specs/ai-photos/spec.md#requirement-analyze-imported-photos) can add descriptions and correct orientation. Preserve existing descriptions and user edits. An earlier batch requires a separate action with its count, costs and any uncertainty (AI-7). Suggested ratings and rejects remain [suggestions](patterns.md#suggestions-of-the-ai). For an explicit instruction through chat, follow the [decision and recovery rules](agents.md#decisions).

**Ask once about phone photos.** With AI enabled and no answer yet, show the [phone question](../../frontend/src/features/phone/PhoneAiQuestion.tsx) after the first backup rule, or once for an existing rule after an update. Closing it means **No**. Recheck permission before each send, including reuse of descriptions in chat or search. A manually picked file of unknown origin needs consent for all phone photos. After withdrawal, existing descriptions remain searchable by word on the server.

**Test a lost reply.** For an account with no previous answer, simulate the server accepting permission but losing its reply. The question must warn that access may already exist. Keep a subsequent refusal pending until confirmed. After an interrupted exit retry that refusal for the same account, respecting any newer choice. A spinner ending is insufficient evidence of the server’s decision.

## Sharing and revocation

Apple’s [Collaboration and sharing](https://developer.apple.com/design/human-interface-guidelines/collaboration-and-sharing) calls for understandable rights and easy access to management. In Arciva distinguish a file someone keeps from a gallery link whose future access can be changed.

1. **Check the scope.** In [ShareGalleryDialog](../../frontend/src/features/galleries/ShareGalleryDialog.tsx) show the target and photo count. If the selected gallery disappears, require a new choice. Never silently create another link.
2. **Check the audience.** Explain this computer, the private network or the internet. A forwarded link may reach anyone who can open it. Start with viewing only unless a purpose is selected. Show the resulting selection, comments, downloads, password and expiry settings before submission.
3. **Check delivery.** [Gallery copies](../../openspec/specs/shared-galleries/spec.md#requirement-copies-without-private-data) omit original file names and metadata. Later edits need an update. Show upload progress. Offer copying only when others can use the link. Keep passwords out of copied messages. Cancelling a share sheet leaves the clipboard unchanged.
4. **Check withdrawal.** Keep password protection by default and confirm explicit removal. Replacing the password ends previous visits. [DeleteGalleryDialog](../../frontend/src/features/galleries/DeleteGalleryDialog.tsx) explains when access ends and that library photos stay. A server link stops immediately on deletion. For a separate [gallery host](../../openspec/specs/gallery-host/spec.md#requirement-closing-without-the-server), distinguish a requested deletion from confirmed closure if the host is unreachable. Files visitors already saved remain with them.

## Notifications

Follow [Notifications](https://developer.apple.com/design/human-interface-guidelines/notifications) when work continues outside the app. For new system messages, give the task and progress in terms safe to read on a shared lock screen. Keep photo names, thumbnails, private links, credentials and message bodies out of the preview. Update one ongoing message per task. Check the actual platform preview, including its collapsed state.

Android [backup progress](../../mobile/android/app/src/main/kotlin/io/github/jome92/arciva/backup/ProgressNotification.kt) is an example of updating ongoing work. Declining notifications must still allow backup. Return to the app and check progress or a persistent, actionable failure at the task itself (FB-6, FB-7, FB-8).

**Current Android behaviour.** [Download progress](../../mobile/android/app/src/main/kotlin/io/github/jome92/arciva/download/DownloadWorker.kt) and [completion messages](../../mobile/android/app/src/main/kotlin/io/github/jome92/arciva/download/Downloads.kt) pass the file name to a system notification. Android uses [private visibility by default](https://developer.android.com/reference/android/app/Notification#visibility). Whether the name appears on a locked device depends on its [notification settings](https://support.google.com/android/answer/9079661?hl=en). Check with sensitive content both hidden and shown.

## Review with two accounts

Use synthetic items, provider doubles and an isolated visitor session. Never put a working private link, photo, password or one-time code in the review. For each affected flow record the visible state, focused control, requests actually sent or withheld and the result after returning.

- **Entry and permission.** Delay a response, switch servers or accounts and deliver the old response. Check isolation in [accounts](../../frontend/src/features/auth/__tests__/accounts.test.tsx) and [phone-only mode](../../frontend/src/app/__tests__/withoutServer.test.tsx). Verify denial and return from Settings on a device.
- **Recognition.** Check that the [People page](../../frontend/src/pages/People.tsx) and Settings agree about the server and helpers before activation. Verify that [opening the page](../../frontend/src/features/things/__tests__/things.test.tsx) leaves recognition off.
- **Provider.** Test refusal, lost replies and a different account in [phone consent](../../frontend/src/features/ai/__tests__/phoneConsent.test.tsx). Check the [actual pictures and descriptions withheld](../../backend/tests/test_phone_ai.py). Verify [no further provider requests](../../backend/tests/test_ai_switched_off.py) from the first account while the other account continues.
- **Gallery.** Use [sharing tests](../../frontend/src/features/galleries/__tests__/ShareGalleryDialog.test.tsx) for the controls. From a separate session verify [password and copy boundaries](../../backend/tests/test_galleries.py) and [expired links](../../backend/tests/test_gallery_host.py). Check an individual image address as well as the landing page.
