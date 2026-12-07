// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type { ShareAccess, ShareMode } from '@rljson/access-control';

// #############################################################################
/**
 * Where a receiving Unit stands, seen from the Owner Unit of an object.
 *
 * - `self`: the Owner Unit itself
 * - `down`: a Unit below the Owner Unit
 * - `up`: a Unit above the Owner Unit
 * - `across`: another Unit of the same Tenant, e.g. a sibling
 * - `otherTenant`: a Unit under another Root Unit
 */
export type ShareDirection = 'self' | 'down' | 'up' | 'across' | 'otherTenant';

// #############################################################################
/**
 * The directions an Owner Unit may share in without a sharing partner
 * entry. Every other direction within the Tenant needs an entry; across
 * Tenants an entry is always needed.
 */
export interface ShareRule {
  /** The free directions for every object type. */
  readonly free: readonly ShareDirection[];

  /** The free directions of single object types, replacing `free`. */
  readonly byObjectType?: Readonly<Record<string, readonly ShareDirection[]>>;
}

// .............................................................................
/** Shares freely within the Owner Unit and downwards. */
export const defaultShareRule: ShareRule = { free: ['self', 'down'] };

// #############################################################################
/** An Owner Unit wants to share an object of a type with a Unit. */
export interface ShareRequest {
  /** The Owner Unit of the object; only it shares. */
  readonly ownerUnit: string;

  /** The receiving Unit. */
  readonly toUnit: string;

  /** The object type. */
  readonly objectType: string;

  /** What the release shall allow. */
  readonly access: ShareAccess;

  /** Whether the original or a copy is shared. */
  readonly mode: ShareMode;
}

// #############################################################################
/** The result of a share check. */
export interface ShareDecision {
  /** Whether the Owner Unit may share. */
  readonly allowed: boolean;

  /** A short, stable code of the rule that settled the result. */
  readonly rule: string;

  /** A sentence that explains the result. */
  readonly reason: string;
}
