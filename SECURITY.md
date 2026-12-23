# Security

## Reporting a problem

Please report security problems privately, through GitHub's
[private vulnerability reporting](https://github.com/amirelion/humanagentcollab/security/advisories/new)
for this repository, not in a public issue.

Include what you found, how to reproduce it, and the Claude Code version you
used (`claude --version`). You should hear back within a week.

## What HAC can reach

HAC is a Claude Code mod. It runs inside Claude Code with the permissions
Claude Code gives mods, and:

- reads and writes only its own values in the Claude Code store on your
  machine (settings, the decision record, likes and dislikes, habits);
- sends nothing over the network;
- runs no shell commands and reads no files in your project;
- adds the latest decisions from the record to what Claude reads. Everything
  recorded (titles, questions, labels, answers, notes, assumptions) is in quotes
  and on one line, there and in what HAC's tools hand back. The exception is the
  Markdown decision log, a document to save or share.

## Supported versions

Only the latest release gets fixes.
