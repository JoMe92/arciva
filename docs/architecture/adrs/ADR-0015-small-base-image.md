# ADR-0015: The Image Is Built on Wolfi

**Status:** Accepted

## Context

The image was built on `python:3.12-slim`, which is Debian. A scan found 2 critical and 31 high vulnerabilities in packages of Debian, none of them with a fix there. Most of the packages were not used by Arciva. For a server on the internet, nobody can tell quickly which of these matter.

## Decision

- The base is `wolfi-base`, pinned by its digest. It uses glibc, so the wheels of PyPI work, and gets new versions of its packages within days.
- Only what Arciva calls is installed: Python, Perl for ExifTool, `setpriv` and `bash` for the start, and the time zones. `pip` is only in the stage that builds the environment.
- The build upgrades the packages, so a new image is not as old as the digest. Whoever builds it at home needs `--no-cache` for that.
- `.grype.yaml` lists what remains with a reason, and only as long as there is no fix. Afterwards the workflow `sbom.yml` fails, and builds the newest version again.

## Alternatives

- **Debian, and ignoring the findings:** the list would be long and different every week.
- **Alpine:** it uses musl. Several wheels, among them the native module, would have to be built differently.
- **Distroless images:** without a shell, the start could not adapt the owner of the folders (`PUID`).
- **The Python image of Chainguard:** the free one has only the newest version of Python.

## Consequences

- The scan of 25 December 2026 found nothing critical and 12 high vulnerabilities, all in filters of FFmpeg and in the full-text search of SQLite, which Arciva does not use. The image is about 120 MB smaller.
- Wolfi has no fixed releases. Two builds of the same commit can contain different versions of the packages; the SBOM of each image tells which. So `tools/image/check.sh` reads photos in each image and starts it, also before a release publishes it.
- Commands in the image are those of BusyBox where no other package is installed, `tar` for example.
- No library asks for more than an ARMv8.0 processor has, as in a Raspberry Pi 4. This was checked in the machine code of the image, not on such a computer.
- If Wolfi ends its package `python-3.12`, Arciva has to move to a newer Python.
