<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Use access-control 0.2.0

## Motivation

- `@rljson/org` implements the `OrgResolver` of `@rljson/access-control`
  and pins that package exactly
- A new minor version of `@rljson/access-control` comes out; `@rljson/org`
  moves along so that both resolve to one copy of the package

## Strategy

- Raise the pinned version only; change no code of `Org`
- Keep the tests, the coverage and the public API as they are

## Dependency updates

- `@rljson/access-control` 0.2.0 adds `rightsBeyond(granted, held)`: the
  rights of one role that another role does not cover, condition by
  condition
- The `OrgResolver` interface and `can()` are unchanged, so `Org` needs no
  change and still answers every question of the resolver
- `Org` does not use `rightsBeyond()` itself

## Open Points

- None
