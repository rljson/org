// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

// The organization plugged into can() of @rljson/access-control, played
// through the use cases of the example world.

import { type AccessObject, can, type ShareRow } from '@rljson/access-control';
import { describe, expect, it } from 'vitest';

import {
  exampleContext,
  exampleOrg,
  sharingPartners,
  stores,
  subject,
} from './example-world.ts';

// .............................................................................
const commission = (ownerUnit: string, id = `c-${ownerUnit}`): AccessObject => ({
  type: 'commission',
  id,
  ownerUnit,
});

const c1 = commission('k-koeln', 'c1');

describe.each([false, true])('use cases with the cache %s', (cache) => {
  const org = exampleOrg({}, { cache });
  const ctx = exampleContext(org);

  describe('Scopes along the tree', () => {
    it('a store sees its own objects and none of the other three', () => {
      for (const unit of stores) {
        const sales = subject(`sales-${unit}`, unit, 'salesperson');
        for (const owner of stores) {
          expect(
            can(sales, 'commission.read', commission(owner), ctx).allowed,
          ).toBe(owner === unit);
        }
      }
    });

    it('the group sees the objects of all four stores', () => {
      const admin = subject('admin-k', 'k', 'admin');
      for (const owner of stores) {
        const decision = can(admin, 'commission.read', commission(owner), ctx);
        expect(decision.allowed).toBe(true);
        expect(decision.rule).toBe('role');
      }
    });

    it('a region sees its two stores, not the other region nor the group', () => {
      const head = subject('head-north', 'k-north', 'admin');
      const read = (owner: string) =>
        can(head, 'commission.read', commission(owner), ctx).allowed;
      expect(read('k-koeln')).toBe(true);
      expect(read('k-duesseldorf')).toBe(true);
      expect(read('k-north')).toBe(true);
      expect(read('k-bonn')).toBe(false);
      expect(read('k-mainz')).toBe(false);
      expect(read('k')).toBe(false);
    });

    it('working in a Unit does not open what lies below it', () => {
      // A user of the group Unit without a role assignment
      const stranger = subject('stranger', 'k', 'salesperson');
      expect(can(stranger, 'commission.read', c1, ctx).rule).toBe(
        'roleNotAssigned',
      );

      // A release to the group Unit does not reach the stores below it
      const toGroup: ShareRow = {
        id: 'to-group',
        objectType: 'commission',
        objectId: 'c-k',
        principalType: 'unit',
        principalId: 'k',
        access: 'read',
        mode: 'link',
      };
      const withShare = exampleContext(org, [toGroup]);
      const groupUser = subject('checker', 'k', 'orderControl');
      expect(
        can(groupUser, 'commission.read', commission('k'), withShare).allowed,
      ).toBe(true);
      expect(can(groupUser, 'commission.read', c1, withShare).allowed).toBe(
        false,
      );
    });
  });

  describe('use case 1: order control', () => {
    const checker = subject('checker', 'k-orders', 'orderControl');

    it('1.2 / 1.4 the order control writes C1 through the standing release', () => {
      expect(can(checker, 'commission.write', c1, ctx)).toMatchObject({
        allowed: true,
        rule: 'release',
        reason: 'Unit k-koeln releases commission to Unit k-orders for write',
      });

      const noPartners = exampleContext(
        exampleOrg({ sharingPartners: [] }, { cache }),
      );
      expect(can(checker, 'commission.read', c1, noPartners).allowed).toBe(
        false,
      );
    });

    it('1.3 Köln may share C1 with its sibling only through the entry', () => {
      const request = {
        ownerUnit: 'k-koeln',
        toUnit: 'k-orders',
        objectType: 'commission',
        access: 'write',
        mode: 'link',
      } as const;
      expect(org.mayShare(request).rule).toBe('sharingPartner');
      expect(
        exampleOrg({ sharingPartners: [] }, { cache }).mayShare(request).rule,
      ).toBe('noSharingPartner');
    });

    it('1.6 a sibling store does not read C1', () => {
      const bonn = subject('sales-k-bonn', 'k-bonn', 'salesperson');
      expect(can(bonn, 'commission.read', c1, ctx).rule).toBe('noGrant');
      expect(
        org.mayShare({
          ownerUnit: 'k-koeln',
          toUnit: 'k-bonn',
          objectType: 'commission',
          access: 'read',
          mode: 'link',
        }).allowed,
      ).toBe(false);
    });
  });

  describe('use case 2: catalog editing', () => {
    const xK: AccessObject = { type: 'catalog', id: 'x-k', ownerUnit: 'k-catalog' };

    it('2.2 the supplier copies its catalog into both companies', () => {
      for (const toUnit of ['k-catalog', 'l-catalog']) {
        expect(
          org.mayShare({
            ownerUnit: 'supplier',
            toUnit,
            objectType: 'catalog',
            access: 'write',
            mode: 'fork',
          }).allowed,
        ).toBe(true);
      }
    });

    it('2.4 the maintainer of the other company does not read the copy', () => {
      const maintainerL = subject('maintainer-l', 'l-catalog', 'catalogMaintainer');
      expect(can(maintainerL, 'catalog.read', xK, ctx).rule).toBe(
        'otherTenant',
      );
    });

    it('2.5 / 2.6 the stores read the catalog of the group, not write it', () => {
      const request = {
        ownerUnit: 'k-catalog',
        toUnit: 'k-koeln',
        objectType: 'catalog',
        access: 'read',
        mode: 'link',
      } as const;
      expect(org.mayShare(request).rule).toBe('sharingPartner');
      expect(
        exampleOrg({ sharingPartners: [] }, { cache }).mayShare(request).rule,
      ).toBe('noSharingPartner');

      for (const unit of stores) {
        const sales = subject(`sales-${unit}`, unit, 'salesperson');
        expect(can(sales, 'catalog.read', xK, ctx).allowed).toBe(true);
      }
      const salesKoeln = subject('sales-k-koeln', 'k-koeln', 'salesperson');
      expect(can(salesKoeln, 'catalog.write', xK, ctx).allowed).toBe(false);

      // The order control is no store
      const checker = subject('checker', 'k-orders', 'salesperson');
      expect(can(checker, 'catalog.read', xK, ctx).allowed).toBe(false);
    });
  });

  describe('use case 3: templates across Tenants', () => {
    const t: AccessObject = { type: 'template', id: 't', ownerUnit: 'v' };
    const m1 = subject('planner-m1', 'm1', 'planner');
    const fork = (toUnit: string) =>
      org.mayShare({
        ownerUnit: 'v',
        toUnit,
        objectType: 'template',
        access: 'write',
        mode: 'fork',
      });

    it('3.2 / 3.9 the association copies to members that accept', () => {
      expect(fork('m1').allowed).toBe(true);
      expect(fork('m2').allowed).toBe(true);
      expect(fork('m3').rule).toBe('notAccepted');
    });

    it('3.5 a member reads the original only once read links are on', () => {
      expect(can(m1, 'template.read', t, ctx).rule).toBe('otherTenant');

      const readLinks = exampleOrg(
        {
          sharingPartners: [
            ...(sharingPartners ?? []),
            {
              id: 'v-read-link-m1',
              fromUnit: 'v',
              toUnit: 'm1',
              objectType: 'template',
              access: 'write',
              mode: 'link',
            },
          ],
        },
        { cache },
      );
      const withLinks = exampleContext(readLinks);
      expect(can(m1, 'template.read', t, withLinks).allowed).toBe(true);

      // 3.6 never writing, even if the entry says so
      expect(readLinks.unitRelease('v', 'm1', 'template')).toEqual({
        mode: 'link',
        access: 'read',
      });
      expect(can(m1, 'template.write', t, withLinks).allowed).toBe(false);
    });

    it('3.8 the group does not copy commissions into another company', () => {
      expect(
        org.mayShare({
          ownerUnit: 'k',
          toUnit: 'l',
          objectType: 'commission',
          access: 'write',
          mode: 'fork',
        }).rule,
      ).toBe('noSharingPartner');
    });
  });

  describe('use case 4: support and clearing', () => {
    const supporter = subject('supporter', 'k-support', 'support');
    const buyer = subject('buyer', 'k-clearing', 'clearing');

    it('4.1 / 4.2 support reads the commissions of every store, not writes', () => {
      for (const owner of stores) {
        expect(
          can(supporter, 'commission.read', commission(owner), ctx).allowed,
        ).toBe(true);
      }
      expect(can(supporter, 'commission.write', c1, ctx).allowed).toBe(false);
    });

    it('4.4 support does not read a commission of the other company', () => {
      expect(
        can(supporter, 'commission.read', commission('l'), ctx).rule,
      ).toBe('otherTenant');
    });

    it('4.7 purchasing reads C1 and the master data of Köln', () => {
      expect(can(buyer, 'commission.read', c1, ctx).allowed).toBe(true);
      const koeln: AccessObject = {
        type: 'unit',
        id: 'k-koeln',
        ownerUnit: 'k-koeln',
      };
      expect(can(buyer, 'unit.read', koeln, ctx).allowed).toBe(true);
      const bonn = { ...koeln, id: 'k-bonn', ownerUnit: 'k-bonn' };
      expect(can(buyer, 'unit.read', bonn, ctx).allowed).toBe(false);
    });

    it('4.10 without an entry for Bonn, support does not read its commissions', () => {
      const onlyKoeln = exampleOrg(
        {
          sharingPartners: [
            {
              id: 'koeln-to-support',
              fromUnit: 'k-koeln',
              toUnit: 'k-support',
              objectType: 'commission',
              access: 'read',
              mode: 'link',
            },
          ],
        },
        { cache },
      );
      const only = exampleContext(onlyKoeln);
      expect(can(supporter, 'commission.read', c1, only).allowed).toBe(true);
      expect(
        can(supporter, 'commission.read', commission('k-bonn'), only).allowed,
      ).toBe(false);
    });
  });
});
