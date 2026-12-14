<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# @rljson/org

[![CI](https://github.com/rljson/org/actions/workflows/quick_check.yaml/badge.svg)](https://github.com/rljson/org/actions/workflows/quick_check.yaml)
[![npm](https://img.shields.io/npm/v/@rljson/org.svg)](https://www.npmjs.com/package/@rljson/org)

Organizes Units in a Tenant tree and resolves Scopes, groups and sharing rules

## Motivation

Rights in an organization follow its structure: a head office sees what its
stores do, a store does not see its neighbour, and nothing crosses into
another company unless somebody allowed it. `@rljson/access-control` decides
access with `can()` and asks an `OrgResolver` about that structure. This
package is that resolver, built from plain rows that synchronize like every
other Rljson table.

- Units are stored flat, each with the ID of its parent; together they form
  a tree, and a Unit without a parent is a Root Unit, the boundary of a
  Tenant
- The Scope of a role assignment is a Unit with everything below it; it
  never reaches up, sideways or into another Tenant
- Units share downwards freely; up, sideways and across Tenants they need a
  sharing partner entry, which may name a set of Units
- Every answer walks the tree again; a cache can be switched on

## Installation

```bash
pnpm add @rljson/org
```

## Usage

```ts
import { AccessData, can } from '@rljson/access-control';
import { Org } from '@rljson/org';

// A company with two regions and a store in each
const org = new Org({
  units: [
    { id: 'company' },
    { id: 'north', parent: 'company' },
    { id: 'south', parent: 'company' },
    { id: 'store-n', parent: 'north', info: { function: 'store' } },
    { id: 'store-s', parent: 'south', info: { function: 'store' } },
    { id: 'support', parent: 'company' },
  ],
  sharingPartners: [
    {
      id: 'stores-to-support',
      fromSelector: { below: 'company', function: 'store' },
      toUnit: 'support',
      objectType: 'order',
      access: 'read',
      mode: 'link',
    },
  ],
});

const data = new AccessData({
  roles: [{ id: 'clerk', rights: [{ right: 'order.read' }] }],
  roleAssignments: ['north', 'support'].map((unit) => ({
    id: `ra-${unit}`,
    principalType: 'unit' as const,
    principalId: unit,
    roleId: 'clerk',
    scopeUnit: unit,
  })),
  shares: [],
});

const ctx = { data, time: Date.now(), online: true, org };
const order = { type: 'order', id: 'o-1', ownerUnit: 'store-s' };
const north = { userId: 'ada', unitId: 'north', roleId: 'clerk' };
const support = { userId: 'bob', unitId: 'support', roleId: 'clerk' };

console.log(can(north, 'order.read', order, ctx).reason);
console.log(can(support, 'order.read', order, ctx).reason);
console.log(
  org.mayShare({
    ownerUnit: 'store-s',
    toUnit: 'store-n',
    objectType: 'order',
    access: 'read',
    mode: 'link',
  }).reason,
);
```

It prints:

```text
role clerk holds order.read, but no Scope contains the Owner Unit store-s, and no release names the subject
Unit store-s releases order to Unit support for read
sharing order across from Unit store-s to Unit store-n needs a sharing partner entry for order as link for read
```

## Limitations

- The organization is a snapshot of its rows: build a new `Org` when they
  change
- Units whose parent is unknown or whose parents form a loop belong to no
  Tenant; they are listed in `issues` and every question about them is
  answered with no
- `mayShare()` checks Units only: to share with a user or a group, ask for
  the Unit they belong to; only the Owner Unit of an object shares
- Reading the rows from a database and keeping them current is left to the
  caller; `unitRowsFromTree()` reads the Units from a Rljson trees table

## How it works

- `rootOf()` and `inScope()` walk the parents of a Unit; `subtreeOf()`
  lists what a Scope covers; `roots()`, `hasUnit()`, `parentOf()`,
  `childrenOf()`, `ancestorsOf()` and `infoOf()` answer the rest about the
  tree
- `groupsOf()` and `unitsOf()` list the groups and Units of a user from
  the memberships
- `select()` and `selects()` resolve a `UnitSelector`: IDs, the children
  of a Unit, the Units below a Unit, a category or a function
- `directionOf()` tells where a receiving Unit stands, seen from an Owner
  Unit: `self`, `down`, `up`, `across` or `otherTenant`
- `unitRelease()` answers step 5 of `can()`: the widest standing sharing
  partner entry from the Owner Unit to the Unit of the subject; a link to
  another Tenant only ever reads. An entry with `standing: false` only
  permits sharing and opens nothing by itself: reading then needs a release
  of its own for each object
- `mayShare()` checks a release before it is written: free directions of
  the `ShareRule` (default: `self` and `down`), otherwise a sharing partner
  entry that covers access and mode; across Tenants a copy also needs the
  receiver's acceptance (`accepts()`)
- With `{ cache: true }` the Root Unit, the Units above a Unit and the
  releases between two Units are remembered for the lifetime of the
  instance. A performance test measures `can()` in a group of 22,000 Units
  and a bulk operation over 30,000 objects, with the cache off and on

## Status

Before 1.0 — the API may change between minor versions.

## Contributing

See [doc/en/guides/develop-guide.md](doc/en/guides/develop-guide.md).

## License

MIT — see [LICENSE](LICENSE).
