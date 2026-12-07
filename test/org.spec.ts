// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import { Org } from '../src/org.ts';

describe('Org', () => {
  it('greets with the greeting', () => {
    expect(new Org('Hi').greet('Ada')).toBe('Hi, Ada!');
  });

  it('example() greets with Hello', () => {
    expect(Org.example().greet('Ada')).toBe('Hello, Ada!');
    expect(Org.example({ greeting: 'Hey' }).greeting).toBe('Hey');
  });
});
