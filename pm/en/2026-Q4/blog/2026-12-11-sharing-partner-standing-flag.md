<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Let a sharing partner entry only permit sharing

## Motivation

- A sharing partner entry (`SharingPartnerRow`) did two jobs at once:
  - it was the permission to share (`mayShare`)
  - it was a standing release for every object of its type
    (`unitRelease`, step 5 of `can()`)
- The two jobs could not be separated. As long as the entry stood, every
  object of the type stayed released
- Withdrawing the release of a single object therefore had no effect: step 5
  of `can()` still granted the read through the entry
- Sharing needs a way to say "this partner may share, but nothing is
  released by default", so that each object needs a release of its own

## Strategy

- Add one optional boolean `standing` to the entry instead of a second
  table or a new entry type
- `standing: false` turns the entry into a pure permission to share
- `standing` missing or `true` keeps the behavior of today, so existing
  data does not change and nobody has to migrate
- Change only the one place that reads the entry as a release; leave
  `mayShare()` and the other steps of `can()` alone

## Implementation 1: The field

- `SharingPartnerRow` in `org-rows.ts` got the optional field `standing`
- The field is documented where it is declared:
  - `false`: the entry is only a permission to share
  - missing or `true`: the entry is also a standing release for every
    object of the type
- The type of the row stays compatible: rows written before the field
  existed are still valid rows

## Implementation 2: The resolver

- `_unitRelease` in `org.ts` now skips every entry with
  `standing === false`
- The check is a strict comparison to `false`, so a missing value and
  `true` both count as a standing release
- `unitRelease()` ignores a skipped entry, so step 5 of `can()` no longer
  grants anything through it
- `mayShare()` is untouched and still honors the entry
- Reading an object then needs a release of its own for each object, and
  withdrawing that release takes the read away again

```mermaid
flowchart TD
  A[Entry of a sharing partner] --> B{standing}
  B -->|missing or true| C[mayShare: yes]
  B -->|missing or true| D[unitRelease: every object of the type]
  B -->|false| E[mayShare: yes]
  B -->|false| F[unitRelease: ignored]
  F --> G[Each object needs a release of its own]
```

## Implementation 3: Docs and tests

- The `unitRelease` bullet in the README explains `standing`
- The CHANGELOG has an entry for the new field
- A new test, `ignores an entry that only permits sharing`, covers the new
  branch:
  - `unitRelease()` ignores the entry
  - `mayShare()` still returns true for it
- The existing tests run unchanged, which shows that the old behavior
  holds when `standing` is missing
- The suite has 85 tests and keeps 100% coverage

## Result

- An entry can now be only a permission to share
- Withdrawing the release of one object takes effect, even if the entry of
  the partner still stands
- Data and callers that do not know `standing` behave exactly as before

## Open Points

- Should the default become `false` in a later major version? Then an
  entry would only permit sharing unless it says `standing: true`. That
  breaks existing data and is not decided yet
