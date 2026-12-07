// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

// Measures can() of @rljson/access-control with this organization in a large
// group of companies and a bulk operation over 30,000 catalog objects, with
// the cache off and on. Fails if a call grows beyond a generous budget; the
// measured values are attached to the test as annotations.

import { performance } from 'node:perf_hooks';

import {
  AccessData,
  type AccessContext,
  type AccessObject,
  can,
  type RoleAssignmentRow,
  type RoleRow,
  type Subject,
} from '@rljson/access-control';
import { describe, expect, it } from 'vitest';

import {
  Org,
  type MembershipRow,
  type SharingPartnerRow,
  type UnitRow,
} from '../src/index.ts';

// .............................................................................
// The group: root → 10 regions → 10 districts each → 20 stores each →
// 5 departments each, plus central Units and 500 other companies
const regions = 10;
const districtsPerRegion = 10;
const storesPerDistrict = 20;
const departmentsPerStore = 5;
const usersPerStore = 10;
const otherCompanies = 500;
const unitsPerOtherCompany = 20;
const siblingEntries = 5_000;
const catalogObjects = 30_000;
const mixedCalls = 100_000;

// The budget per call, far above the measured values, so slow CI passes
const budgetPerCallUs = 50;
const budgetIndexMs = 2_000;

// .............................................................................
const units: UnitRow[] = [{ id: 'g' }];
const stores: string[] = [];
const departments: string[] = [];
for (const central of ['g-catalog', 'g-orders', 'g-support']) {
  units.push({ id: central, parent: 'g', info: { function: central } });
}
for (let r = 0; r < regions; r++) {
  const region = `g-r${r}`;
  units.push({ id: region, parent: 'g', info: { category: 'region' } });
  for (let d = 0; d < districtsPerRegion; d++) {
    const district = `${region}-d${d}`;
    units.push({ id: district, parent: region });
    for (let s = 0; s < storesPerDistrict; s++) {
      const store = `${district}-s${s}`;
      units.push({ id: store, parent: district, info: { function: 'store' } });
      stores.push(store);
      for (let p = 0; p < departmentsPerStore; p++) {
        const department = `${store}-p${p}`;
        units.push({ id: department, parent: store });
        departments.push(department);
      }
    }
  }
}
for (let c = 0; c < otherCompanies; c++) {
  units.push({ id: `o${c}` });
  for (let u = 1; u < unitsPerOtherCompany; u++) {
    units.push({ id: `o${c}-u${u}`, parent: `o${c}` });
  }
}

// .............................................................................
const sharingPartners: SharingPartnerRow[] = [
  {
    id: 'catalog-to-stores',
    fromUnit: 'g-catalog',
    toSelector: { below: 'g', function: 'store' },
    objectType: 'catalog',
    access: 'read',
    mode: 'link',
  },
  {
    id: 'stores-to-orders',
    fromSelector: { below: 'g', function: 'store' },
    toUnit: 'g-orders',
    objectType: 'commission',
    access: 'write',
    mode: 'link',
  },
  {
    id: 'stores-to-support',
    fromSelector: { below: 'g', function: 'store' },
    toUnit: 'g-support',
    objectType: 'commission',
    access: 'read',
    mode: 'link',
  },
  ...Array.from(
    { length: siblingEntries },
    (_, i): SharingPartnerRow => ({
      id: `sibling-${i}`,
      fromUnit: stores[(i * 3) % stores.length],
      toUnit: stores[(i * 7 + 1) % stores.length],
      objectType: 'commission',
      access: 'read',
      mode: 'link',
    }),
  ),
];

// .............................................................................
const user = (store: number, i: number) => `u-${store}-${i}`;

const memberships: MembershipRow[] = [];
const roleAssignments: RoleAssignmentRow[] = [
  {
    id: 'ra-maintainer',
    principalType: 'user',
    principalId: 'maintainer',
    roleId: 'catalogMaintainer',
    scopeUnit: 'g-catalog',
  },
  {
    id: 'ra-checker',
    principalType: 'user',
    principalId: 'checker',
    roleId: 'salesperson',
    scopeUnit: 'g-orders',
  },
];
stores.forEach((store, s) => {
  for (let i = 0; i < usersPerStore; i++) {
    memberships.push({
      id: `m-${s}-${i}`,
      userId: user(s, i),
      containerType: 'group',
      containerId: `team-${s}`,
    });
    roleAssignments.push({
      id: `ra-${s}-${i}`,
      principalType: 'user',
      principalId: user(s, i),
      roleId: 'salesperson',
      // Every second user works for a department only
      scopeUnit: i % 2 === 0 ? store : `${store}-p${i % departmentsPerStore}`,
    });
  }
});
for (let r = 0; r < regions; r++) {
  roleAssignments.push({
    id: `ra-head-${r}`,
    principalType: 'user',
    principalId: `head-${r}`,
    roleId: 'salesperson',
    scopeUnit: `g-r${r}`,
  });
}

const roles: RoleRow[] = [
  {
    id: 'salesperson',
    rights: [
      { right: 'commission.read' },
      { right: 'commission.write' },
      { right: 'catalog.read' },
    ],
  },
  {
    id: 'catalogMaintainer',
    rights: [{ right: 'catalog.read' }, { right: 'catalog.write' }],
  },
];

const groups = stores.map((_, s) => ({ id: `team-${s}`, unit: stores[s] }));
const data = new AccessData({ roles, roleAssignments, shares: [] });

// .............................................................................
const catalog: AccessObject[] = Array.from(
  { length: catalogObjects },
  (_, i) => ({ type: 'catalog', id: `article-${i}`, ownerUnit: 'g-catalog' }),
);

// A mixed load: users of random stores read commissions of random Units of
// the group and of other companies
const mixed = Array.from({ length: mixedCalls }, (_, i) => {
  const s = (i * 7919) % stores.length;
  const subject: Subject = {
    userId: user(s, i % usersPerStore),
    unitId: stores[s],
    roleId: 'salesperson',
  };
  const pick = i % 10;
  const ownerUnit =
    pick < 4
      ? stores[s] // own store
      : pick < 6
        ? `${stores[s]}-p${i % departmentsPerStore}` // own department
        : pick < 9
          ? departments[(i * 104729) % departments.length] // somewhere
          : `o${i % otherCompanies}-u${1 + (i % (unitsPerOtherCompany - 1))}`;
  const object: AccessObject = {
    type: 'commission',
    id: `c-${i}`,
    ownerUnit,
  };
  return { subject, object };
});

// .............................................................................
const run = (
  ctx: AccessContext,
  calls: readonly { subject: Subject; action: string; object: AccessObject }[],
) => {
  // Warm up, then measure
  for (const { subject, action, object } of calls.slice(0, 2_000)) {
    can(subject, action, object, ctx);
  }
  let allowed = 0;
  const start = performance.now();
  for (const { subject, action, object } of calls) {
    if (can(subject, action, object, ctx).allowed) allowed++;
  }
  const totalMs = performance.now() - start;
  return { allowed, totalMs, perCallUs: (totalMs * 1000) / calls.length };
};

describe.each([false, true])('can() with Org, cache %s', (cache) => {
  it('stays within the budget in a large group and a bulk operation', async ({
    annotate,
  }) => {
    const indexStart = performance.now();
    const org = new Org(
      { units, groups, memberships, sharingPartners },
      { cache },
    );
    const indexMs = performance.now() - indexStart;
    expect(org.issues).toEqual([]);

    const ctx: AccessContext = { data, time: 0, online: true, org };
    const store = stores[1234];

    const results = {
      // The maintainer writes every catalog object: role and Scope
      bulkWrite: run(
        ctx,
        catalog.map((object) => ({
          subject: {
            userId: 'maintainer',
            unitId: 'g-catalog',
            roleId: 'catalogMaintainer',
          },
          action: 'catalog.write',
          object,
        })),
      ),
      // A store reads every catalog object: standing release to a set
      bulkRead: run(
        ctx,
        catalog.map((object) => ({
          subject: {
            userId: user(1234, 0),
            unitId: store,
            roleId: 'salesperson',
          },
          action: 'catalog.read',
          object,
        })),
      ),
      // The order control reads commissions of every store: release from a set
      orders: run(
        ctx,
        stores.map((ownerUnit, i) => ({
          subject: { userId: 'checker', unitId: 'g-orders', roleId: 'salesperson' },
          action: 'commission.read',
          object: { type: 'commission', id: `o-${i}`, ownerUnit },
        })),
      ),
      mixed: run(
        ctx,
        mixed.map(({ subject, object }) => ({
          subject,
          action: 'commission.read',
          object,
        })),
      ),
    };

    await annotate(
      `cache ${cache}: ${units.length} Units, ${roleAssignments.length} ` +
        `assignments, ${sharingPartners.length} sharing partner entries; ` +
        `index ${indexMs.toFixed(0)} ms; ` +
        Object.entries(results)
          .map(
            ([name, r]) =>
              `${name} ${r.perCallUs.toFixed(2)} µs/call, ` +
              `${r.totalMs.toFixed(0)} ms total, ${r.allowed} allowed`,
          )
          .join('; '),
    );

    expect(results.bulkWrite.allowed).toBe(catalogObjects);
    expect(results.bulkRead.allowed).toBe(catalogObjects);
    expect(results.orders.allowed).toBe(stores.length);
    expect(results.mixed.allowed).toBeGreaterThan(0);
    expect(results.mixed.allowed).toBeLessThan(mixedCalls);
    for (const r of Object.values(results)) {
      expect(r.perCallUs).toBeLessThan(budgetPerCallUs);
    }
    expect(indexMs).toBeLessThan(budgetIndexMs);
  });
});
