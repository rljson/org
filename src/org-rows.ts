// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type { ShareAccess, ShareMode } from '@rljson/access-control';

// #############################################################################
/** Typed data of a Unit; equal infos can share one row. */
export interface UnitInfo {
  /** A short name of the Unit. */
  readonly alias?: string;

  /** The kind of Unit, chosen by the application. */
  readonly category?: string;

  /** What the Unit does, chosen by the application. */
  readonly function?: string;

  /** The postal address of the Unit. */
  readonly address?: string;
}

// #############################################################################
/**
 * A Unit, stored flat: its ID and the ID of its parent. A Unit without a
 * parent is a Root Unit and marks the boundary of a Tenant.
 */
export interface UnitRow {
  /** The ID of the Unit, unique across all Tenants. */
  readonly id: string;

  /** The parent Unit; missing for a Root Unit. */
  readonly parent?: string;

  /** The typed data of the Unit. */
  readonly info?: UnitInfo;
}

// #############################################################################
/** A row of the table `groups`: any set of users, kept by a Unit. */
export interface GroupRow {
  /** The ID of the group. */
  readonly id: string;

  /** The display name of the group. */
  readonly name?: string;

  /** The Unit that keeps the group. */
  readonly unit: string;
}

// #############################################################################
/** What a user can be a member of. */
export type ContainerType = 'unit' | 'group';

// #############################################################################
/** A row of the table `memberships`: a user in a Unit or a group. */
export interface MembershipRow {
  /** The ID of the membership. */
  readonly id: string;

  /** The member. */
  readonly userId: string;

  /** Whether the user is a member of a Unit or of a group. */
  readonly containerType: ContainerType;

  /** The ID of the Unit or group. */
  readonly containerId: string;

  /** `true` once the membership ended. */
  readonly revoked?: boolean;
}

// #############################################################################
/**
 * A set of Units. Every given field must match; an empty selector matches
 * nothing.
 */
export interface UnitSelector {
  /** These Units. */
  readonly units?: readonly string[];

  /** The direct children of this Unit. */
  readonly childrenOf?: string;

  /** Every Unit below this Unit, the Unit itself excluded. */
  readonly below?: string;

  /** Units with this category in their info. */
  readonly category?: string;

  /** Units with this function in their info. */
  readonly function?: string;
}

// #############################################################################
/**
 * A row of the table `sharingPartners`: a standing release of an object
 * type from a Unit, or a set of Units, to a Unit, or a set of Units.
 * Exactly one of `fromUnit` and `fromSelector`, and exactly one of `toUnit`
 * and `toSelector`, is given.
 */
export interface SharingPartnerRow {
  /** The ID of the entry. */
  readonly id: string;

  /** The Unit that releases. */
  readonly fromUnit?: string;

  /** The Units that release. */
  readonly fromSelector?: UnitSelector;

  /** The Unit that receives. */
  readonly toUnit?: string;

  /** The Units that receive. */
  readonly toSelector?: UnitSelector;

  /** The released object type. */
  readonly objectType: string;

  /** What the release allows. */
  readonly access: ShareAccess;

  /** Whether the original or a copy is shared. */
  readonly mode: ShareMode;

  /**
   * Whether the entry is also a standing release of every object of the
   * type. Missing or `true`: it is, `can()` opens the objects through it.
   * `false`: the entry only permits sharing, and reading needs a release
   * of its own for each object.
   */
  readonly standing?: boolean;

  /** `true` once the entry is withdrawn. */
  readonly revoked?: boolean;
}

// #############################################################################
/**
 * A row of the table `sharingAcceptances`: a receiving Unit accepts copies
 * of an object type from another Tenant.
 */
export interface SharingAcceptanceRow {
  /** The ID of the acceptance. */
  readonly id: string;

  /** The Unit that sends the copies. */
  readonly fromUnit: string;

  /** The Unit that accepts them. */
  readonly toUnit: string;

  /** The object type. */
  readonly objectType: string;

  /** `true` once the acceptance is withdrawn. */
  readonly revoked?: boolean;
}

// #############################################################################
/**
 * The rows the organization is built from. Pass the rows of each table
 * oldest first: for every ID the last row counts.
 */
export interface OrgRows {
  /** The Units of all Tenants. */
  readonly units: readonly UnitRow[];

  /** The groups. */
  readonly groups?: readonly GroupRow[];

  /** The memberships in Units and groups. */
  readonly memberships?: readonly MembershipRow[];

  /** The standing releases between Units. */
  readonly sharingPartners?: readonly SharingPartnerRow[];

  /** The acceptances of copies from other Tenants. */
  readonly sharingAcceptances?: readonly SharingAcceptanceRow[];
}

// .............................................................................
/**
 * Keeps the last row of every ID, so a newer version replaces an older one.
 * @param rows - The rows, oldest first.
 */
export const heads = <T extends { readonly id: string }>(
  rows: readonly T[] = [],
): T[] => {
  const byId = new Map<string, T>();
  for (const row of rows) {
    byId.set(row.id, row);
  }
  return [...byId.values()];
};
