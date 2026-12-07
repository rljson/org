// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type { UnitInfo, UnitRow } from './org-rows.ts';

// #############################################################################
/**
 * A node of a Rljson trees table that holds Units: its `id` is the ID of
 * the Unit, `meta.unitInfoRef` points to the typed data of the Unit, and
 * `children` holds the hashes of the child nodes.
 */
export interface UnitTreeNode {
  /** The hash of the node. */
  readonly _hash: string;

  /** The ID of the Unit. */
  readonly id?: string;

  /** Meta information, e.g. the hash of the Unit's info. */
  readonly meta?: { readonly unitInfoRef?: string } | null;

  /** The hashes of the child nodes. */
  readonly children?: readonly string[] | null;
}

// #############################################################################
/** A row of a components table with the typed data of Units. */
export type UnitInfoNode = UnitInfo & {
  /** The hash of the row. */
  readonly _hash: string;
};

// #############################################################################
/** The tree of one Tenant, read from Rljson tables. */
export interface UnitTreeInput {
  /** The rows of the trees table; may hold older versions of nodes. */
  readonly nodes: readonly UnitTreeNode[];

  /** The hash of the current Root Unit node. */
  readonly rootHash: string;

  /** The rows of the table with the typed data of Units. */
  readonly infos?: readonly UnitInfoNode[];
}

// #############################################################################
/** The flat Units of a tree, and what could not be read. */
export interface UnitTreeResult {
  /** The Units, the Root Unit first. */
  readonly units: UnitRow[];

  /** Nodes that were missing or unusable; they are left out. */
  readonly issues: string[];
}

// .............................................................................
/**
 * Reads the Units of one Tenant from a Rljson trees table, starting at the
 * current Root Unit node, and stores them flat: every Unit with the ID of
 * its parent.
 * @param input - The tree nodes, the hash of the Root Unit node and the
 * infos.
 */
export const unitRowsFromTree = (input: UnitTreeInput): UnitTreeResult => {
  const nodes = new Map(input.nodes.map((n) => [n._hash, n]));
  const infos = new Map((input.infos ?? []).map((i) => [i._hash, i]));
  const units: UnitRow[] = [];
  const issues: string[] = [];
  const seen = new Set<string>();

  const queue: { hash: string; parent?: string }[] = [
    { hash: input.rootHash },
  ];
  for (let i = 0; i < queue.length; i++) {
    const { hash, parent } = queue[i];
    const node = nodes.get(hash);
    if (!node) {
      issues.push(`the tree node ${hash} is missing`);
      continue;
    }
    if (node.id === undefined) {
      issues.push(`the tree node ${hash} has no id`);
      continue;
    }
    if (seen.has(node.id)) {
      issues.push(`Unit ${node.id} appears more than once in the tree`);
      continue;
    }
    seen.add(node.id);

    const infoRef = node.meta?.unitInfoRef;
    let info: UnitInfo | undefined;
    if (infoRef !== undefined) {
      const found = infos.get(infoRef);
      if (found) {
        info = Object.fromEntries(
          Object.entries(found).filter(([key]) => key !== '_hash'),
        ) as UnitInfo;
      } else {
        issues.push(`the info ${infoRef} of Unit ${node.id} is missing`);
      }
    }

    units.push({
      id: node.id,
      ...(parent !== undefined ? { parent } : {}),
      ...(info ? { info } : {}),
    });
    for (const child of node.children ?? []) {
      queue.push({ hash: child, parent: node.id });
    }
  }

  return { units, issues };
};
