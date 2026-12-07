// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import { Org, unitRowsFromTree, type UnitTreeNode } from '../src/index.ts';

// .............................................................................
const nodes: UnitTreeNode[] = [
  { _hash: 'h-root', id: 'company', meta: null, children: ['h-east', 'h-west'] },
  {
    _hash: 'h-east',
    id: 'east',
    meta: { unitInfoRef: 'i-region' },
    children: ['h-east-1'],
  },
  { _hash: 'h-west', id: 'west', meta: { unitInfoRef: 'i-region' } },
  { _hash: 'h-east-1', id: 'east-1', meta: {}, children: null },
  // An older version of east, no longer referenced
  { _hash: 'h-east-old', id: 'east', meta: null, children: [] },
];

describe('unitRowsFromTree()', () => {
  it('stores the Units of a tree flat, with their parents and infos', () => {
    const { units, issues } = unitRowsFromTree({
      nodes,
      rootHash: 'h-root',
      infos: [{ _hash: 'i-region', category: 'region' }],
    });
    expect(issues).toEqual([]);
    expect(units).toEqual([
      { id: 'company' },
      { id: 'east', parent: 'company', info: { category: 'region' } },
      { id: 'west', parent: 'company', info: { category: 'region' } },
      { id: 'east-1', parent: 'east' },
    ]);

    const org = new Org({ units });
    expect(org.rootOf('east-1')).toBe('company');
    expect(org.select({ category: 'region' })).toEqual(['east', 'west']);
  });

  it('reports missing nodes, ids and infos and repeated Units', () => {
    const { units, issues } = unitRowsFromTree({
      nodes: [
        { _hash: 'h-root', id: 'root', children: ['h-a', 'h-x', 'h-noid'] },
        { _hash: 'h-a', id: 'a', meta: { unitInfoRef: 'i-gone' } },
        { _hash: 'h-noid', children: [] },
        { _hash: 'h-a2', id: 'a', children: [] },
        { _hash: 'h-dup', id: 'root', children: [] },
      ],
      rootHash: 'h-root',
    });
    expect(units).toEqual([{ id: 'root' }, { id: 'a', parent: 'root' }]);
    expect(issues).toEqual([
      'the info i-gone of Unit a is missing',
      'the tree node h-x is missing',
      'the tree node h-noid has no id',
    ]);

    const repeated = unitRowsFromTree({
      nodes: [
        { _hash: 'h-root', id: 'root', children: ['h-a', 'h-a2'] },
        { _hash: 'h-a', id: 'a' },
        { _hash: 'h-a2', id: 'a' },
      ],
      rootHash: 'h-root',
    });
    expect(repeated.issues).toEqual(['Unit a appears more than once in the tree']);
    expect(unitRowsFromTree({ nodes: [], rootHash: 'h' }).issues).toEqual([
      'the tree node h is missing',
    ]);
  });
});
