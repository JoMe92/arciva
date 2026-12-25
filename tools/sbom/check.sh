#!/usr/bin/env bash
# Looks for known vulnerabilities in an SBOM. Reports all of them, and fails for those that are
# at least high and have a fix: only there an update helps.
#
#   tools/sbom/check.sh <name> [folder of the SBOM]
set -euo pipefail

name=$1
out=${2:-sbom}
report="$out/$name.vulnerabilities.json"

"${GRYPE:-grype}" "sbom:$out/$name.cdx.json" \
    -o "json=$report" -o "sarif=$out/$name.sarif"

jq -r --arg name "$name" '
    def rank: {Critical: 0, High: 1, Medium: 2, Low: 3, Negligible: 4}[.] // 5;
    def cell: tostring | gsub("[|\\r\\n]"; " ");
    [.matches[] | {
        severity: .vulnerability.severity,
        package: .artifact.name,
        version: .artifact.version,
        id: .vulnerability.id,
        url: .vulnerability.dataSource,
        fix: (if .vulnerability.fix.state == "fixed"
            then (.vulnerability.fix.versions | join(", ")) else "none yet" end)
    }] | unique | sort_by((.severity | rank), .package, .id) as $all
    | "## Vulnerabilities: \($name)", "",
      (if $all == [] then "None known."
       else
         ($all | group_by(.severity | rank)
            | map("\(.[0].severity): \(length)") | join(", ")), "",
         "| Severity | Package | Version | Vulnerability | Fixed in |",
         "| --- | --- | --- | --- | --- |",
         ($all[:200][] | "| \(.severity) | \(.package | cell) | \(.version | cell) | "
            + "[\(.id)](\(.url)) | \(.fix | cell) |"),
         (if ($all | length) > 200 then "", "The report in the artifact has all of them."
          else empty end)
       end), ""
' "$report" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"

blocking=$(jq '[.matches[]
    | select(.vulnerability.fix.state == "fixed")
    | select(.vulnerability.severity == "High" or .vulnerability.severity == "Critical")
    | [.vulnerability.id, .artifact.name, .artifact.version]] | unique | length' "$report")
if [[ "$blocking" -gt 0 ]]; then
    echo "$blocking vulnerabilities are at least high and have a fix." >&2
    exit 1
fi
