---
name: internal-comms
description: "Use whenever asked to write internal communications — status reports, leadership updates, 3P updates, company newsletters, FAQs, incident reports, project updates, or anything else written for an internal audience. Apply Anthropic's internal-comms formats and examples."
license: Complete terms in LICENSE.txt
---
> **DSH runtime note.** This skill comes from Anthropic's public skills repository and is redistributed with DSH-specific edits.
> DSH tool names are lowercase: `read`, `write`, `edit`, `glob`, `grep`, `pwsh`, `web_fetch`, `web_search`, `subagent`.
> Map Claude tool names in this document to the matching DSH tools. For a fresh-context delegation use `subagent`, not `subagent_fork`.
> Ask the user in plain text instead of `AskUserQuestion`. Paths such as `/mnt/skills/<skill>` mean this skill's folder;
> map `/mnt/user-data/...`, `/mnt/session/...` and other sandbox examples to the active workspace.
> Check that optional Python/Node packages are available before using a script; install only what the task needs.
> Never claim a script or test ran if it was not actually run.


## When to use this skill
To write internal communications, use this skill for:
- 3P updates (Progress, Plans, Problems)
- Company newsletters
- FAQ responses
- Status reports
- Leadership updates
- Project updates
- Incident reports

## How to use this skill

To write any internal communication:

1. **Identify the communication type** from the request
2. **Load the appropriate guideline file** from the `examples/` directory:
    - `examples/3p-updates.md` - For Progress/Plans/Problems team updates
    - `examples/company-newsletter.md` - For company-wide newsletters
    - `examples/faq-answers.md` - For answering frequently asked questions
    - `examples/general-comms.md` - For anything else that doesn't explicitly match one of the above
3. **Follow the specific instructions** in that file for formatting, tone, and content gathering

If the communication type doesn't match any existing guideline, ask for clarification or more context about the desired format.

## Keywords
3P updates, company newsletter, company comms, weekly update, faqs, common questions, updates, internal comms
