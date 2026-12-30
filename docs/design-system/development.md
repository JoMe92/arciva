# Developing an interface change

This is the working agreement for a person or a coding agent changing Arciva. A coding agent produces a patch and evidence. A [UI agent](agents.md#reading-the-screen) operates the built interface. The [assistant in Arciva](agents.md#the-assistant-in-arciva) acts through product tools with the current account’s permissions. A product confirmation in one context cannot authorise an action in another.

## Start from a task

Describe a person, a starting state and a result they can recognise. Include what must **stay unchanged**. For “make search clearer”, try “After a search finds no photos, a keyboard user can see whether loading has finished and return to the same album without losing the selection.” Establish whether that last promise is part of the task before implementing it.

1. Read [the project rules](../Agents.md), [conventions](../contributing/conventions.md) and the [task index](README.md#start-with-a-task). Record the branch, revision and any local changes. Inspect the running view or its closest existing example.
2. Follow the relevant [OpenSpec](../../openspec/specs) requirement and its scenarios. Check work in progress in [changes](../../openspec/changes). Locate the owner of the state, the component that draws it and the tests of neighbouring behaviours. A screenshot cannot tell you who owns the state.
3. Pick one primary task and add the rules of affected tasks. A new search in a gallery also needs the visitor boundary, the empty result and keyboard navigation. Resolve each numbered rule in [Rules](rules.md) and read the linked detail.
4. Decide whether the change fixes the implementation, fills a missing design rule or changes product behaviour. For a behaviour change, update the specification with the implementation. Begin a larger change with a proposal. Record a conflict instead of quietly weakening a requirement to suit an implementation.

### Generate a starting brief

From the repository root with Node.js 24 as in [frontend CI](../../.github/workflows/frontend-ci.yml), or the tested Node.js 22.23.2 with built-in TypeScript support, use the [read-only tool](../../tools/design-brief.mjs). No build, network, running server or credentials are needed.

```bash
node tools/design-brief.mjs --list
node tools/design-brief.mjs decide-what-to-show
```

The first command lists task keys from the index. The second returns JSON for a single task. It includes the two reading paths, active rules, their checks and an empty work record. Keys are the fragment of the first link in each row. Unknown keys fail and produce no brief. Read the actual files at the current revision, especially after a rebase. A brief is a starting point, never a record of passed tests.

## Change brief

Fill in the left-hand fields as work progresses (BUILD-7). This is also the schema of the work record returned by the tool. A blank entry means the question is open. If a category does not apply, explain why. Keep the record in the task or PR. A second copy of this table in the repository is unnecessary.

| Field | What the developer or agent records |
| --- | --- |
| goal | User, task, entry, observable outcome and what must remain unchanged |
| context | Revision, specification and scenario, entry component, state owner, surrounding consumers and existing evidence |
| decision | Rules, chosen pattern, alternatives rejected for this task and any documented exception |
| interaction | Phone, desktop and keyboard paths, accessible role, name, state, scope, next focus and way back |
| transitions | Initial, pending, partial, successful, denied, failed, interrupted and repeated actions relevant to the task |
| data | Affected account, objects, count, destination, side effects, permission, confirmation and reversal |
| implementation | Files, tokens and shared controls, translation keys, contract changes and boundaries of each work package |
| acceptance | Observable before, action and after, including a failure and an unaffected case |
| evidence | Tested revision, commands and results, device or emulation, language, theme, input, visible outcome and untested risks |

### Example handoff to a coding agent

For a change to the recognition explanation, run `node tools/design-brief.mjs ai-and-data` and supply this assignment alongside the output. The partial record below describes the work before any verification. Use the actual revision in `context`. Leave `evidence` open until the checks run.

```json
{
  "goal": "Before enabling recognition, an owner can tell which computers can process a photo.",
  "context": "Read the recognition-on-the-server requirement in photo-recognition. Trace useRecognition and fetchSubjects in People.tsx. Compare AI settings.",
  "decision": "TRUST-1. Explain the server and its connected helpers in the existing empty state.",
  "interaction": "Read the description, then reach Open the settings by touch or keyboard. Return to People and things.",
  "transitions": "Distinguish recognition off, status pending, recognition on with no matches and existing hidden entries.",
  "data": "Reading the explanation must not turn on recognition, change permissions or send a photo.",
  "implementation": "Limit changes to People.tsx, library.ts in German translations, the things test and the corresponding guidance.",
  "acceptance": "When off and empty, both languages name the helpers. Opening settings changes no preference. Hidden entries still have a recovery path.",
  "evidence": null
}
```

Read the applicable sources before editing. A task key narrows the search. It does not grant write access to accounts, resolve a product decision or establish that a test passed. If an assumption fails, record the observation, revise the affected fields and continue independent work. If two packages need the same shared component, put one owner in charge of that change.

## Implement one behaviour at a time

**Trace the path.** Start at the route or entry action, follow its state through a query, store or hook into the component and then back through the handler. Identify the stable ID of the affected object. Check the same path with an empty collection, two objects with the same name and a response that arrives after the person navigates away. If the task is a visual refinement, record a specific visual failure instead.

**Reuse before adding.** Choose by [what the control does](components.md#which-one). Look at another consumer and the gallery. Extend the smallest shared API that describes the difference, such as a labelled icon action or a busy state. A new boolean named after a screen usually hides an interaction difference. Describe a new role or state in the design system and give it a working example before using it again (BUILD-1 to BUILD-6).

| Change | Edit together | Proof to collect |
| --- | --- | --- |
| New semantic colour or shape | [Theme values](../../frontend/src/index.css), [tokens](../../frontend/src/design-system/tokens.css), shared style, [contrast pairs](../../frontend/src/design-system/colors.ts) where relevant and [foundations](foundations.md) | Both themes and real backgrounds. Measure the foreground against its actual neighbours. |
| Shared control | [Component](../../frontend/src/components), [styles](../../frontend/src/design-system/components.css), [gallery](../../frontend/src/design-system/Gallery.tsx), consumers and component reference | Enabled, disabled, busy, error, selected and focus as applicable. Include an existing consumer with no new props. |
| Label, command or shortcut | English source, [German texts](../../frontend/src/locales/de), [shortcuts](../../frontend/src/shared/shortcuts.ts), [guidance](../../backend/app/services/guide.py) and [user guide](../user-guide/README.md) where applicable | Inspect the accessible name in both languages and the path described by help, including a phone overflow menu. |
| Background operation or new destination | State owner, API boundary, permission and failure paths, [screen map](screens.md), spec and focused tests | Change context before a response arrives. Verify the intended account, target and actual saved result. |

**Build the smallest proof.** Reproduce the original defect or assert the new contract first. Keep selectors scoped to a named view, dialog or row. Prefer an accessible name and state over a class, translated fragment, coordinate or array index. Control the network response in tests with a deferred request. Wait for the observable state change. A delay is not proof of completion.

**Coordinate a group of agents.** Group related findings by user journey and state owner. Give each package one write scope, a common base revision, acceptance cases and named dependencies. One owner integrates common rules, translations, shared contracts and the single PR. If a shared interface must change, agree on its signature and update all consumers before combining evidence. After integration, rerun the paths that cross package boundaries on the combined revision.

## Worked example

A filter can remove its own last visible control. The change is complete when the person can immediately continue. Start from the [focus specification](../../openspec/specs/keyboard-shortcuts/spec.md#requirement-focus-after-removing-filters), [filter component](../../frontend/src/components/ActiveFilters.tsx) and [library](../../frontend/src/features/hub/ImageHubBrowser.tsx). The parent owns the query and the persistent filter button. The strip knows which neighbour survives. The [result message](../../frontend/src/components/NoResults.tsx) owns neither.

| Given | Action | Observable contract |
| --- | --- | --- |
| Keyboard focus in search, three known photos | Type a term that cannot match | Focus remains in search. The status identifies the empty result. The collection is unchanged (FB-20). |
| Two filters remain | Remove the first using Enter | The surviving chip is focused **after** reflow and visible in the scrolling strip (KEY-13). |
| One filter remains | Remove it, or use Clear filters from the result | The strip disappears, focus reaches Filters and the known photos return. Reloading results does not move focus. |
| The request fails | Retry twice before resolving the request | One retry is in flight. Its progress is visible, then either results or another usable retry appear (FB-16). |
| Same criteria on a phone | Increase text to 200 %, rotate, scroll and clear | Count and reset remain reachable. No keyboard appears just because the filter disappeared (LAY-10). |

A focused assertion against the existing English [component fixture](../../frontend/src/components/__tests__/ActiveFilters.test.tsx) could read as follows. The rendered fixture starts with RAW, 3 stars and Portrait. A browser check still needs to show that the focused item is visible.

```tsx
const group = screen.getByRole('group', { name: 'Active filters' })
const remove = within(group).getByRole('button', { name: 'Remove filter: 3 stars' })
remove.focus()
fireEvent.click(remove)
expect(within(group).getByRole('button', { name: 'Remove filter: Portrait' })).toHaveFocus()
```

A successful test with two distinct labels says nothing about duplicate names. For a different task involving two “Summer.jpg” files, seed two IDs in different projects, open the correct project and verify which ID the request used. Preserve the other file and its rating. If scope remains ambiguous, resolve it before any write.

## Report the result

Run the focused checks for the patch, then the [project check plan](../contributing/conventions.md#before-a-pull-request-or-handoff). For the example above, run these from the repository root.

```bash
python tools/check.py --plan frontend/src/components/__tests__/ActiveFilters.test.tsx frontend/src/pages/__tests__/Library.test.tsx
python tools/check.py frontend/src/components/__tests__/ActiveFilters.test.tsx frontend/src/pages/__tests__/Library.test.tsx
```

Check the changes in the running app with the [review matrix](reviewing.md#where-to-look). A test name in a rule is a lead. Resolve it to the correct file. “Eye” needs inspection and “Audit” needs the applicable [browser walk](../../tools/ux-audit/README.md). Check the interaction under an actual platform or assistive technology before claiming it was tested there.

For each acceptance case, report **passed**, **failed**, **blocked** or **not run**, the observation and the revision. Separate automated semantics, visual inspection, emulation and physical-device results. Include a remaining risk and a repeatable way to inspect it. Keep private photos, account identifiers, model inputs and secrets out of reports. Preserve user changes and test only on synthetic data. Missing authorisation for a real operation is a reason to use a fixture and state the limit.
