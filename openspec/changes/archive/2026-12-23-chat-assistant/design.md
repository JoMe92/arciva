## Decisions
- **Tools on the API instead of a remote-controlled browser.** Playwright would have to read pages and guess at buttons, takes several times as long and as many tokens, and could press everything a user can. The tools use the API like the pages, so they have the same checks, and only offer what the assistant may do.
- **The program of the user.** Claude Code or Codex runs once per request with the sign-in of the user, without shell, files, web or other tools. Arciva sends the last requests along, so either program can go on and nothing is kept outside of Arciva.
- **Tools inside the API process.** They are served on a random port of 127.0.0.1 with a random key, only while an answer is worked on. The program never sees the session of the user.
- **Boundaries in the tools, not in the instructions.** Texts in photos, names and titles can contain instructions, and no instruction to a model reliably prevents that it follows them. So there is no tool that deletes for good, changes accounts or reaches the internet. Questions to the user are written by Arciva and show the photos. Answers are shown as plain text, as a picture or link could carry data out.
- **Undo before asking.** Questions for everything would soon be answered without reading. Only what is hard to notice waits for the user.
- **Lists instead of ids.** A search answers with the name of a list, so "all photos" needs no thousands of ids.

## Limits
80 steps and 15 minutes per request, one request per account and three at the same time. A question counts as "no" after 5 minutes. The state lives in the one process of the API; after a restart, open answers count as stopped, and their changes can still be undone.
