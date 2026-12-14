// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import { Org, type OrgOptions, type SharingPartnerRow } from '../src/index.ts';

// .............................................................................
const partner = (
  row: Partial<SharingPartnerRow> & { id: string },
): SharingPartnerRow => ({
  objectType: 'document',
  access: 'read',
  mode: 'link',
  ...row,
});

// Every test runs with the cache off and on: the answers must not differ
describe.each<OrgOptions>([{ cache: false }, { cache: true }])(
  'Org with %o',
  (options) => {
    const org = Org.example({}, options);

    describe('the tree', () => {
      it('knows the Units and their Root Units', () => {
        expect(org.cache).toBe(options.cache);
        expect(org.issues).toEqual([]);
        expect(org.roots()).toEqual(['company', 'partner']);
        expect(org.hasUnit('east-1')).toBe(true);
        expect(org.hasUnit('nowhere')).toBe(false);
        expect(org.rootOf('east-1')).toBe('company');
        expect(org.rootOf('east-1')).toBe('company');
        expect(org.rootOf('company')).toBe('company');
        expect(org.rootOf('partner')).toBe('partner');
        expect(org.rootOf('nowhere')).toBeUndefined();
      });

      it('walks up and down', () => {
        expect(org.parentOf('east-1')).toBe('east');
        expect(org.parentOf('company')).toBeUndefined();
        expect(org.parentOf('nowhere')).toBeUndefined();
        expect(org.childrenOf('east')).toEqual(['east-1', 'east-2']);
        expect(org.childrenOf('east-1')).toEqual([]);
        expect(org.childrenOf('nowhere')).toEqual([]);
        expect(org.ancestorsOf('east-2')).toEqual(['east', 'company']);
        expect(org.ancestorsOf('company')).toEqual([]);
        expect(org.subtreeOf('east')).toEqual(['east', 'east-1', 'east-2']);
        expect(org.subtreeOf('company')).toHaveLength(5);
        expect(org.subtreeOf('nowhere')).toEqual([]);
        expect(org.infoOf('east-1')).toEqual({ function: 'store' });
        expect(org.infoOf('east')).toBeUndefined();
        expect(org.infoOf('nowhere')).toBeUndefined();
      });

      it('keeps the last version of a Unit', () => {
        const moved = Org.example(
          {
            units: [
              { id: 'company' },
              { id: 'east', parent: 'company' },
              { id: 'west', parent: 'company' },
              { id: 'east-1', parent: 'east' },
              { id: 'east-1', parent: 'west' },
            ],
          },
          options,
        );
        expect(moved.parentOf('east-1')).toBe('west');
        expect(moved.childrenOf('east')).toEqual([]);
      });

      it('leaves out Units with an unknown parent or a loop', () => {
        const broken = new Org(
          {
            units: [
              { id: 'root' },
              { id: 'child', parent: 'root' },
              { id: 'orphan', parent: 'gone' },
              { id: 'below-orphan', parent: 'orphan' },
              { id: 'a', parent: 'b' },
              { id: 'b', parent: 'a' },
              { id: 'below-loop', parent: 'a' },
            ],
          },
          options,
        );
        expect(broken.issues).toEqual([
          'Unit orphan has the unknown parent gone',
          'the parents of Unit a form a loop',
        ]);
        for (const id of ['orphan', 'below-orphan', 'a', 'b', 'below-loop']) {
          expect(broken.hasUnit(id)).toBe(false);
          expect(broken.rootOf(id)).toBeUndefined();
          expect(broken.inScope(id, id)).toBe(false);
        }
        expect(broken.rootOf('child')).toBe('root');
        expect(broken.roots()).toEqual(['root']);
      });
    });

    describe('inScope()', () => {
      it('covers the Scope Unit and everything below it', () => {
        expect(org.inScope('east', 'east')).toBe(true);
        expect(org.inScope('east', 'east-1')).toBe(true);
        expect(org.inScope('company', 'east-2')).toBe(true);
        expect(org.inScope('company', 'east-2')).toBe(true);
      });

      it('never reaches up, sideways or into another Tenant', () => {
        expect(org.inScope('east-1', 'east')).toBe(false);
        expect(org.inScope('east-1', 'east-2')).toBe(false);
        expect(org.inScope('west', 'east-1')).toBe(false);
        expect(org.inScope('company', 'partner')).toBe(false);
        expect(org.inScope('nowhere', 'east')).toBe(false);
        expect(org.inScope('east', 'nowhere')).toBe(false);
      });
    });

    describe('memberships', () => {
      it('lists the groups and Units of a user', () => {
        expect(org.groupsOf('ada')).toEqual(['designers']);
        expect(org.unitsOf('ada')).toEqual(['east-1']);
        expect(org.groupsOf('bob')).toEqual([]);
        expect(org.unitsOf('bob')).toEqual([]);
      });

      it('drops ended memberships and unknown containers', () => {
        const ended = Org.example(
          {
            memberships: [
              {
                id: 'm1',
                userId: 'ada',
                containerType: 'group',
                containerId: 'designers',
              },
              {
                id: 'm1',
                userId: 'ada',
                containerType: 'group',
                containerId: 'designers',
                revoked: true,
              },
              {
                id: 'm2',
                userId: 'ada',
                containerType: 'group',
                containerId: 'ghosts',
              },
              {
                id: 'm3',
                userId: 'ada',
                containerType: 'unit',
                containerId: 'nowhere',
              },
              {
                id: 'm4',
                userId: 'ada',
                containerType: 'team' as 'group',
                containerId: 'designers',
              },
            ],
          },
          options,
        );
        expect(ended.groupsOf('ada')).toEqual([]);
        expect(ended.unitsOf('ada')).toEqual([]);
        expect(ended.issues).toEqual([
          'membership m2 names the unknown group ghosts',
          'membership m3 names the unknown unit nowhere',
          'membership m4 names the unknown team designers',
        ]);
      });
    });

    describe('selects()', () => {
      it('matches every given field', () => {
        expect(org.selects({ units: ['east', 'west'] }, 'west')).toBe(true);
        expect(org.selects({ units: ['east'] }, 'west')).toBe(false);
        expect(org.selects({ childrenOf: 'east' }, 'east-1')).toBe(true);
        expect(org.selects({ childrenOf: 'company' }, 'east-1')).toBe(false);
        expect(org.selects({ below: 'company' }, 'east-1')).toBe(true);
        expect(org.selects({ below: 'company' }, 'company')).toBe(false);
        expect(org.selects({ below: 'east' }, 'west')).toBe(false);
        expect(org.selects({ function: 'store' }, 'east-2')).toBe(true);
        expect(org.selects({ function: 'store' }, 'east')).toBe(false);
        expect(
          org.selects({ below: 'company', function: 'store' }, 'east-1'),
        ).toBe(true);
      });

      it('matches categories', () => {
        const categorized = Org.example(
          {
            units: [
              { id: 'root', info: { category: 'head office' } },
              { id: 'shop', parent: 'root', info: { category: 'shop' } },
            ],
          },
          options,
        );
        expect(categorized.select({ category: 'shop' })).toEqual(['shop']);
        expect(categorized.selects({ category: 'shop' }, 'root')).toBe(false);
      });

      it('matches nothing when empty or for unknown Units', () => {
        expect(org.selects({}, 'east')).toBe(false);
        expect(org.selects({ units: ['nowhere'] }, 'nowhere')).toBe(false);
      });

      it('select() lists the matching Units', () => {
        expect(org.select({ childrenOf: 'company' })).toEqual(['east', 'west']);
      });
    });

    describe('directionOf()', () => {
      it('names where the receiver stands', () => {
        expect(org.directionOf('east', 'east')).toBe('self');
        expect(org.directionOf('east', 'east-1')).toBe('down');
        expect(org.directionOf('east-1', 'company')).toBe('up');
        expect(org.directionOf('east-1', 'east-2')).toBe('across');
        expect(org.directionOf('east-1', 'west')).toBe('across');
        expect(org.directionOf('east-1', 'partner')).toBe('otherTenant');
        expect(org.directionOf('east-1', 'nowhere')).toBeUndefined();
        expect(org.directionOf('nowhere', 'east-1')).toBeUndefined();
      });
    });

    describe('unitRelease()', () => {
      const released = Org.example(
        {
          sharingPartners: [
            partner({ id: 'p1', fromUnit: 'east-1', toUnit: 'west' }),
            partner({
              id: 'p2',
              fromUnit: 'east-1',
              toUnit: 'west',
              mode: 'fork',
              access: 'write',
            }),
            partner({
              id: 'p3',
              fromSelector: { function: 'store' },
              toUnit: 'company',
              access: 'write',
            }),
            partner({
              id: 'p4',
              fromUnit: 'west',
              toSelector: { childrenOf: 'east' },
              objectType: 'image',
            }),
            partner({
              id: 'p5',
              fromUnit: 'east-2',
              toUnit: 'partner',
              access: 'write',
            }),
            partner({ id: 'p6', fromUnit: 'west', toUnit: 'east' }),
            partner({ id: 'p6', fromUnit: 'west', toUnit: 'east', revoked: true }),
            partner({ id: 'p7', fromUnit: 'nowhere', toUnit: 'east' }),
            partner({ id: 'p8', fromUnit: 'east', toUnit: 'nowhere' }),
          ],
        },
        options,
      );

      it('returns the widest matching entry', () => {
        expect(released.issues).toEqual([]);
        expect(released.unitRelease('east-1', 'west', 'document')).toEqual({
          mode: 'link',
          access: 'read',
        });
        expect(released.unitRelease('east-1', 'west', 'document')).toEqual({
          mode: 'link',
          access: 'read',
        });
        expect(released.unitRelease('east-1', 'company', 'document')).toEqual(
          { mode: 'link', access: 'write' },
        );
        expect(released.unitRelease('west', 'east-2', 'image')).toEqual({
          mode: 'link',
          access: 'read',
        });
      });

      it('ignores an entry that only permits sharing', () => {
        const permitted = Org.example(
          {
            sharingPartners: [
              partner({
                id: 'p-permit',
                fromUnit: 'east-1',
                toUnit: 'west',
                standing: false,
              }),
              partner({
                id: 'p-stand',
                fromUnit: 'east-2',
                toUnit: 'west',
                standing: true,
              }),
            ],
          },
          options,
        );
        expect(permitted.unitRelease('east-1', 'west', 'document')).toBe(
          undefined,
        );
        expect(permitted.unitRelease('east-2', 'west', 'document')).toEqual({
          mode: 'link',
          access: 'read',
        });
        // The entry still permits the release of single objects
        expect(
          permitted.mayShare({
            ownerUnit: 'east-1',
            toUnit: 'west',
            objectType: 'document',
            access: 'read',
            mode: 'link',
          }).allowed,
        ).toBe(true);
      });

      it('applies only to the named Units, not to the Units below them', () => {
        expect(released.unitRelease('east', 'company', 'document')).toBe(
          undefined,
        );
        expect(released.unitRelease('east-1', 'west', 'image')).toBe(
          undefined,
        );
        expect(released.unitRelease('west', 'east', 'document')).toBe(
          undefined,
        );
        expect(released.unitRelease('west', 'east-1', 'document')).toBe(
          undefined,
        );
        expect(released.unitRelease('nowhere', 'east', 'document')).toBe(
          undefined,
        );
        expect(released.unitRelease('east', 'nowhere', 'document')).toBe(
          undefined,
        );
      });

      it('reads only across Tenants', () => {
        expect(released.unitRelease('east-2', 'partner', 'document')).toEqual(
          { mode: 'link', access: 'read' },
        );
      });

      it('reports entries without exactly one source and one target', () => {
        const wrong = Org.example(
          {
            sharingPartners: [
              partner({ id: 'w1', toUnit: 'east' }),
              partner({
                id: 'w2',
                fromUnit: 'west',
                fromSelector: { units: ['west'] },
                toUnit: 'east',
              }),
              partner({ id: 'w3', fromUnit: 'west' }),
            ],
          },
          options,
        );
        expect(wrong.issues).toHaveLength(3);
        expect(wrong.unitRelease('west', 'east', 'document')).toBeUndefined();
      });
    });
  },
);
