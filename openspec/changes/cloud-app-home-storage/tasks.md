Each part can be released on its own. Part 0 helps every server on the internet and does not need the rest.

## 0. Before a server is public
- [x] 0.1 `CLIENT_ADDRESS_HEADER` for proxies that add to `X-Forwarded-For`, with tests for an invented address
- [x] 0.2 ExifTool in a process that can open nothing: the file goes in, tags or a new file come out
- [x] 0.3 `REQUIRE_SECOND_FACTOR`
- [x] 0.4 Check image and packages for known errors, on pull requests and every night. Build the image again if a base image has one
- [x] 0.5 Show the results of CodeQL at the pull request. Add Rust and the workflows
- [x] 0.6 Waiting time for new versions in Dependabot, not for security updates
- [x] 0.7 Notice about new devices and changed passwords. It appears in Arciva on the other devices. There is no way yet to send it
- [x] 0.8 Publish a list of the parts of the image (SBOM)
- [ ] 0.9 Try the server with invented photos at a provider: isolation of the decoders, health check, long requests, large uploads, memory with recognition. Correct design.md, and write a guide. Tried in a virtual machine with the same settings, and the guide is written. A real provider is still missing

## 1. The copy at home
The smallest useful agent. It only fetches, so nothing at home can be damaged.
- [x] 1.1 Decision record: the agent does not trust the server
- [x] 1.2 Connect: code, key of the agent, six words, signed requests, each number once
- [x] 1.3 `arciva storage` in the image and the desktop program
- [x] 1.4 Orders `backup` and `store`. **The originals stay in the cloud as well**
- [x] 1.5 The agent decides which backups it keeps, and warns if none arrives
- [x] 1.6 Settings: state, space, what is on its way
- [x] 1.7 Tests: interrupted anywhere, wrong file, wrong server, repeated request, path outside, existing name, full disk, second account

## 2. The originals live at home
- [x] 2.1 One interface for folder and agent, and all places from design.md use it
- [x] 2.2 State of each original, mark in the grid, "You can erase the card"
- [x] 2.3 Delete the copy in the cloud after the confirmation. A warning at 80 % of the space. Uploads are refused by the limit of 1 GB that every server has, not at 95 %
- [x] 2.4 `read` with a cache, and what the page shows while it waits or the home is offline
- [x] 2.5 `move`, `note`, `put_aside`, `check`, with limits and agreement at home
- [x] 2.6 Tests with a server that behaves badly: every order wrong, too often, too large, too old
- [ ] 2.7 Somebody who did not build it reads agent and protocol
- [x] 2.8 User guide
- [x] 2.9 The emergency plan tried once: a server and a storage with real programs on one computer, with the same and with a new address. Not yet at a provider

## 3. Large imports at home
- [x] 3.1 Folder `incoming` at home
- [x] 3.2 Previews are made at home, only they go up. The large picture of a RAW photo does not, so zooming fetches the original. If the server keeps all originals as well, they follow later
- [x] 3.3 A helper beside the storage gets the file from there and not from the cloud. An export still needs the original on the server once, for its metadata

## 4. Moving
- [x] 4.1 From a server at home to the cloud, and back, with a guide for both. Not tried with real servers yet
- [x] 4.2 Exports into a folder at home
- [x] 4.3 A second agent for another copy, for example in another house

## When is it good?
- [x] A pulled network cable at any moment loses no photo and leaves no half file. Tried with a line of 40 Mbit/s that was cut 36 times while 45 photos went home. The line was simulated, no real cable was pulled
- [x] With the server fully in the hands of a tester, every original is still there afterwards. `test_bad_server.py` has the key of the server and sends 1,800 orders at random, among them harmful ones. A person has not tried it yet, see 2.7
- [x] A new server runs within an hour from the backup at home. 30 photos: usable after 69 to 81 seconds, all previews after 4 minutes. More photos need longer, mostly for the previews, as each original comes up once
- [x] An import of 2,000 RAW photos at home needs less than 10 minutes of the connection. Measured with 12 photos: 0.56 MB each on average, so 1.1 GB, or 4 minutes with an upload of 40 Mbit/s and 7.5 with 20
