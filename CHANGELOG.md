# Changelog

## Unreleased

- Add `standing` to a sharing partner entry: `false` makes it only the
  permission to share, so `unitRelease()` ignores it and every object needs
  a release of its own; missing or `true` keeps the standing release

- Use `@rljson/access-control` 0.2.0, which adds `rightsBeyond()`; `Org`
  is unchanged

## 0.1.0

- `Org` builds the organization from plain rows: Units stored flat with the
  ID of their parent, groups, memberships, sharing partner entries and
  acceptances; the last row of every ID counts, withdrawn rows are dropped;
  memberships in an unknown Unit, group or container type are reported in
  `issues`
- A Unit without a parent is a Root Unit, the boundary of a Tenant; Units
  with an unknown parent or a loop of parents are reported in `issues` and
  belong to no Tenant
- `Org` implements `OrgResolver` of `@rljson/access-control`: `rootOf()`,
  `inScope()` (a Unit and everything below it), `groupsOf()` and
  `unitRelease()` from sharing partner entries; a link to another Tenant
  only reads
- `mayShare()` checks a release of an Owner Unit: free directions of the
  `ShareRule` (default `self` and `down`), otherwise a covering sharing
  partner entry; copies across Tenants also need the receiver's acceptance
- `UnitSelector` names a set of Units by ID, parent, ancestor, category or
  function
- `unitRowsFromTree()` reads the Units of a Rljson trees table into flat rows
- Optional cache (`{ cache: true }`), off by default; a performance test
  measures `can()` in a group of 22,000 Units and a bulk operation over
  30,000 objects
