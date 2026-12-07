<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Resolve Units, Scopes and sharing rules

## Motivation

- `@rljson/access-control` decides access with `can()` and asks an
  `OrgResolver` about the organization: which Tenant a Unit belongs to,
  what a Scope covers, which groups a user is in and which Units release
  object types to each other
- Until now every user of `can()` had to write that resolver itself
- `@rljson/org` is that resolver, built from plain rows that synchronize
  like every other Rljson table, and generic: it knows Units, not what
  they stand for

## Strategy

- Store Units flat, each with the ID of its parent; the tree emerges from
  the rows, and a Unit without a parent is a Root Unit, the boundary of a
  Tenant
- A Scope is a Unit with everything below it, like in Azure RBAC: it never
  reaches up, sideways or into another Tenant
- Sharing has a direction: downwards it is free, up, sideways and across
  Tenants it needs a sharing partner entry
- No hidden state: every answer walks the tree again; a cache can be
  switched on, off by default
- Measure before deciding whether flat Units and no cache are fast enough

## Units and Scopes

- `UnitRow` holds `id`, `parent` and an optional `info` (alias, category,
  function, address)
- `rootOf()`, `parentOf()`, `childrenOf()`, `ancestorsOf()` and
  `subtreeOf()` walk the tree; `inScope()` tells whether a Unit lies in a
  Scope
- Units with an unknown parent or a loop of parents belong to no Tenant:
  they are listed in `issues`, and every question about them is answered
  with no
- `unitRowsFromTree()` reads the Units of a Rljson trees table from the
  current root node and turns the nested nodes into flat rows

## Groups, memberships and standing releases

- `groupsOf()` and `unitsOf()` read the memberships; the last row of every
  ID counts, withdrawn rows are dropped
- A sharing partner entry releases an object type from a Unit or a set of
  Units to a Unit or a set of Units, as a link or a copy, for reading or
  writing
- `UnitSelector` names such a set: by IDs, children of a Unit, Units below
  a Unit, category or function
- `unitRelease()` answers step 5 of `can()` with the widest matching entry;
  an entry applies only to the Units it names, never to the Units below
  them, and a link to another Tenant only ever reads

## Checking a release before it is written

- `mayShare()` checks whether an Owner Unit may share an object with a Unit
- `ShareRule` sets the free directions (`self`, `down`, `up`, `across`),
  also per object type; the default is `self` and `down`
- Every other direction within the Tenant needs a sharing partner entry
  that covers access and mode
- Across Tenants an entry is always needed, a link only reads, and a copy
  also needs the receiver's acceptance (`sharingAcceptances`)
- Every result carries a rule and a reason, like `can()`

## Tests and measurement

- The use cases play an example world through `can()`: a group of
  companies with two regions and four stores, central Units, a second
  company, a supplier and an association whose members are Tenants of
  their own; every case runs with the cache off and on
- 82 tests, coverage 100 %
- `test/org-performance.spec.ts` builds 22,114 Units, 20,012 role
  assignments and 5,003 sharing partner entries and runs bulk operations
  over 30,000 objects and 100,000 mixed calls
- Without the cache a call of `can()` takes at most about 3 µs, a bulk
  operation over 30,000 objects less than 50 ms; the cache saves at most
  1.5 µs per call
- Direct sharing partner entries are indexed by their source, so their
  number does not slow a call down

## Dependency updates

- `@rljson/access-control` 0.1.1 is the only dependency: `Org` implements
  its `OrgResolver` and uses its types `UnitRelease`, `ShareAccess` and
  `ShareMode`

## Open Points

- No Rljson table configs for the org tables yet: `Org` takes plain rows,
  and reading them from a database is left to the caller
- An `Org` is a snapshot of its rows: build a new one when they change
- `mayShare()` checks Units only; to share with a user or a group, the
  caller asks for the Unit they belong to
