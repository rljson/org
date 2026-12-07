// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import { heads } from '../src/index.ts';

describe('heads()', () => {
  it('keeps the last row of every ID', () => {
    expect(
      heads([
        { id: 'a', v: 1 },
        { id: 'b', v: 1 },
        { id: 'a', v: 2 },
      ]),
    ).toEqual([
      { id: 'a', v: 2 },
      { id: 'b', v: 1 },
    ]);
  });

  it('takes no rows', () => {
    expect(heads()).toEqual([]);
  });
});
