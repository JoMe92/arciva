Each part can be released on its own. Part 0 helps every server on the internet and does not need the rest.

## 0. Before a server is public
- [ ] 0.1 `CLIENT_ADDRESS_HEADER` for proxies that add to `X-Forwarded-For`, with tests for an invented address
- [ ] 0.2 ExifTool in a process that can open nothing: the file goes in, tags or a new file come out
- [ ] 0.3 `REQUIRE_SECOND_FACTOR`
- [ ] 0.4 Check image and packages for known errors, on pull requests and every night. Build the image again if a base image has one
- [ ] 0.5 Show the results of CodeQL at the pull request. Add Rust and the workflows
- [ ] 0.6 Waiting time for new versions in Dependabot, not for security updates
- [ ] 0.7 Notice about new devices and changed passwords
- [ ] 0.8 Publish a list of the parts of the image (SBOM)
- [ ] 0.9 Try the server with invented photos at a provider: isolation of the decoders, health check, long requests, large uploads, memory with recognition. Correct design.md, and write a guide

## 1. The copy at home
The smallest useful agent. It only fetches, so nothing at home can be damaged.
- [ ] 1.1 Decision record: the agent does not trust the server
- [ ] 1.2 Connect: code, key of the agent, six words, signed requests, each number once
- [ ] 1.3 `arciva storage` in the image and the desktop program
- [ ] 1.4 Orders `backup` and `store`. **The originals stay in the cloud as well**
- [ ] 1.5 The agent decides which backups it keeps, and warns if none arrives
- [ ] 1.6 Settings: state, space, what is on its way
- [ ] 1.7 Tests: interrupted anywhere, wrong file, wrong server, repeated request, path outside, existing name, full disk, second account

## 2. The originals live at home
- [ ] 2.1 One interface for folder and agent, and all places from design.md use it
- [ ] 2.2 State of each original, mark in the grid, "You can erase the card"
- [ ] 2.3 Delete the copy in the cloud after the confirmation. Limits for space at 80 and 95 %
- [ ] 2.4 `read` with a cache, and what the page shows while it waits or the home is offline
- [ ] 2.5 `move`, `note`, `put_aside`, `check`, with limits and agreement at home
- [ ] 2.6 Tests with a server that behaves badly: every order wrong, too often, too large, too old
- [ ] 2.7 Somebody who did not build it reads agent and protocol
- [ ] 2.8 User guide, and the emergency plan tried once

## 3. Large imports at home
- [ ] 3.1 Folder `incoming` at home
- [ ] 3.2 Previews are made at home, only they go up
- [ ] 3.3 A helper beside the storage gets the file from there and not from the cloud

## 4. Moving
- [ ] 4.1 From a server at home to the cloud, and back, with a guide for both
- [ ] 4.2 Exports into a folder at home
- [ ] 4.3 A second agent for another copy, for example in another house

## When is it good?
- [ ] A pulled network cable at any moment loses no photo and leaves no half file
- [ ] With the server fully in the hands of a tester, every original is still there afterwards
- [ ] A new server runs within an hour from the backup at home
- [ ] An import of 2,000 RAW photos at home needs less than 10 minutes of the connection
