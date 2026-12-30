# UX and UI review report

Copy this template **before the first run**. Give the report a title with the scope and date. Replace the prompts, repeat rows as needed and link longer evidence. Keep the original plan, findings and results when appending a recheck. Follow the [review procedure](reviewing.md) and see [the sharing example](review-sharing.md).

## Decisions

| Decision | Status | Evidence |
| --- | --- | --- |
| Scope | Change, named area or whole app | Task boundaries, inventory and date |
| Coverage | Partial or complete for this scope | Revision, missing cases and their impact |
| Fixes | Open, partly verified or accepted | Integrated revision and outstanding D numbers |
| Main risk | Who can be affected and how | Case and finding IDs |

## Coverage

Count each **case × required profile** once for the revision being reported. Count distinct findings separately. One case can expose several problems, and the same problem can occur in many cases.

| Area | Planned | Passed | Finding | Blocked | Untested | Stale | Inapplicable |
| --- | --- | --- | --- | --- | --- | --- | --- |
| … | … | … | … | … | … | … | … |
| Total | … | … | … | … | … | … | … |

**Coverage** = (passed + finding) / (planned − inapplicable). Show the counts as well as the percentage. A case that reproduced an issue counts as checked when all its expectations were examined. An empty plan or zero applicable cases cannot establish coverage.

For example, two cases on two profiles require four results. If a script stops after three passes, the report shows 3/4 checked and one untested. If the fourth run then uncovers a defect and finishes all its checks, coverage reaches 4/4. The defect still needs a fix and independent verification.

| Distinct confirmed findings | High | Medium | Low | Verified fixes | Outstanding |
| --- | --- | --- | --- | --- | --- |
| … | … | … | … | … | … |

Include known problems in scope and those fixed during the review. High + medium + low and verified + outstanding must each equal the total. Count deferred, accepted but unresolved, and implemented but unverified findings as outstanding.

## Inventory and plan

Record the branch, commit, build, local changes, design system revision, specifications, review dates and reviewers. Describe the isolated test instance, synthetic data, enabled features and simulated dependencies. Identify the independent reviewer and any limits on the evidence.

| Item | Task and entry | Views, dialogs and conditional controls | Roles and prerequisites | Prior findings and gaps | Case IDs |
| --- | --- | --- | --- | --- | --- |
| … | … | … | … | … | … |

Who checked this inventory against the running app and source, and when? List additions, exclusions and changes of scope with reasons.

| Profile | Device, browser and viewport | Input | Language, theme and text size | Motion, assistant, keyboard and connection |
| --- | --- | --- | --- | --- |
| … | … | … | … | … |

| Case | Item | Role and starting state | Action and return | Expected effect and what stays unchanged | Rules and specification | Required profiles |
| --- | --- | --- | --- | --- | --- | --- |
| … | … | … | … | … | … | … |

## Run log

Create a row marked **Untested** for each planned pair before executing the checks. A linked log with individual results also works. Split a case if its steps need separate evidence or outcomes.

| Case × profile | Revision | Result | Observation and measurements | Evidence and method | Finding IDs |
| --- | --- | --- | --- | --- | --- |
| … | … | Untested | … | … | … |

- **Passed** means every expectation was verified. **Finding** means the run completed and at least one expectation failed. Both require evidence.
- **Blocked** means a required step could not finish. Link any findings already observed. **Untested** includes steps never reached. **Stale** means a relevant change invalidated earlier evidence.
- **Inapplicable** requires an independently confirmed reason, such as a control that cannot exist for this role. A missing device, unavailable service or lack of time leaves a gap.

List commands, failures and checks left to CI. Distinguish source inspection, component tests, simulated input, a running app and physical devices. For each independent walkthrough record the goal, predictions, detours and cases added. Attach only sanitised evidence.

## Gaps and observations

| Case or observation | Reason and affected conclusion | Next check or reason to exclude | Responsible person and date | Independent confirmation |
| --- | --- | --- | --- | --- |
| … | … | … | … | … |

Include unresolved observations, evidence for dismissed reports, duplicate IDs and links to any proposed changes to rules or specifications.

## Finding and repair

Repeat for each [finding](findings.md). Link its permanent D number to all affected cases, including other uses of the same component.

| Field | Record |
| --- | --- |
| Identity | D number, short description, weight and status |
| Impact | Who is blocked, misled or slowed down and what they could lose |
| Reproduction | Entry, case IDs, profiles, starting values, exact actions, scroll position and return |
| Observed | Visible behaviour, measurements, actual outcome and original evidence |
| Expected | Rule numbers or principle, specification and observable acceptance criteria |
| Action | Work item, owner, due date or target version and affected uses |
| Guard | Failing and passing test results, or the reason for a repeatable visual check and a link to it |

## Independent recheck

| D number | Fix and integrated commit | Original case, return and related cases | Guard result | Reviewer, date and evidence | Status |
| --- | --- | --- | --- | --- | --- |
| … | … | … | … | … | … |

List changes since the earlier run, repeated cases, reasons to reuse unchanged evidence and any new findings. Reopen failed fixes.

## Sign-off

Apply these checks to the saved plan and log. Compare the planned pairs with the results by case ID, profile and revision. Flag missing, duplicate and unexpected results. Recalculate both totals from the entries. A person checks the inventory and the quality of the evidence. Any automated report generator must enforce the same checks and leave the decision open until the required human checks are recorded.

- [ ] Every inventory item has cases. Every required case and profile pair has exactly one current result. The six result counts add up to the plan.
- [ ] Every applicable result is supported by evidence and is either **Passed** or **Finding**. Every exclusion has independent confirmation. No gaps or unexplained observations remain.
- [ ] Every failed expectation links to a registered finding. Every confirmed finding has a work item, owner, due date or target version, acceptance criteria and supporting evidence. All references resolve.

Only then mark **coverage complete** for this scope (REVIEW-8). Otherwise publish a partial report with the missing cases.

- [ ] All confirmed findings have been fixed and guarded, including low ones. The outstanding count is zero.
- [ ] An independent reviewer has verified every fix on the integrated revision. The original, return and affected cases pass. New findings and changes since the initial review have been accounted for.

Only when all five checks pass mark **fixes accepted** (REVIEW-9, REVIEW-10). Keep the original findings visible even after acceptance.
