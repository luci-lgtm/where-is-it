# Data Model

Adds to the [first version's model](../001-household-inventory/data-model.md). Migration:
`server/migrations/007_claude.sql`.

## claude_connection

A person's permission for Claude to act for them.

| Field | Rules |
| --- | --- |
| id | Never reused |
| person_id | Deleted with the person |
| client | `claude` (web, desktop and phone) or `claude_code` |
| created_at | |

- A person can have several, for example Claude Code on two computers.
- Disconnecting deletes it and its tokens.
- One whose tokens have all expired is deleted at the next sign-in.
- It is a personal preference, like notifications, so it is not in the history.

## claude_token

| Field | Rules |
| --- | --- |
| token_hash | Unique; the token itself is never stored |
| connection_id | Deleted with the connection |
| kind | `access` or `refresh` |
| expires_at | 1 hour for access, 90 days for refresh |
| used_at | Refresh only: when it was first exchanged |

Refresh token states:

| State | When used |
| --- | --- |
| Unused | Gives a new pair and becomes used |
| Used less than 60 seconds ago | Gives a new pair |
| Used earlier | Refused, and the connection is deleted |
| Expired or unknown | Refused |

## change (existing)

`source` also accepts `claude`, next to `manual` and `assistant`. The table is rebuilt for this, keeping
every id, the links between a change and its undo, and the id counter. The app's own requests can
still send only `manual` or `assistant`. Undoing is recorded as `manual`, as today.

## In memory only

| What | Holds | Lifetime |
| --- | --- | --- |
| Sign-in request | Client, return address, state, PKCE challenge, which browser started it | 10 minutes |
| Waiting for consent | The same, plus the person | 10 minutes, one use |
| Code for Claude | The same | 60 seconds, one use |
| Prepared change | Person, actions, preview, previous state of each affected row, result once saved | 15 minutes |

Each kind is limited to 500; the oldest are dropped first.

## Prepared change

```text
prepared ──save, same result──▶ saved ──save again──▶ first result returned
    │
    ├──save, something changed──▶ dropped; Claude must prepare again
    └──15 minutes or restart────▶ unknown; Claude must read and prepare again
```

Ids of rows that the change itself creates are ignored when comparing, because an unrelated change may
take the next number.
