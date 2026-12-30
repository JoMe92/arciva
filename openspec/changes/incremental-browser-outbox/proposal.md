## Why

With many changes waiting for a connection, moving one slider makes the browser
encode and write every change again. On a reload it even removes the earlier
copy before it knows whether the replacement fits.

## What Changes

- Keep the browser's changes in small groups. Only write groups that changed.
- Restore changes synchronously, including lists left by earlier versions. Keep
  each source until a durable replacement or a server answer covers it.
- Remember only what later changes need from the server's photo list.
- Check the amount of work for one more edit and recovery after storage errors,
  page and account changes, and delayed answers.

## Impact

The browser reads changes before the first project uses them. Its callers can
also close the page as soon as they make a change. Moving this to IndexedDB
alone would require an asynchronous start and a way to protect changes before a
transaction commits. Keep synchronous Web Storage and the existing arrays of
changes for this step. The native store, requests and interface stay the same.
