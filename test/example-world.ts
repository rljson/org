// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

// An example world for the tests: a group of companies with two regions and
// four stores, its central Units, a second company, a supplier and an
// association whose members are Tenants of their own. The rights data comes
// from @rljson/access-control; the organization is this package.

import {
  AccessData,
  type AccessContext,
  type RoleAssignmentRow,
  type RoleRow,
  type ShareRow,
  type Subject,
} from '@rljson/access-control';

import { Org, type OrgOptions, type OrgRows } from '../src/index.ts';

// .............................................................................
const store = { function: 'store' };

/** The Units: `k` is the group, `l` a second company, `v` an association. */
export const units: OrgRows['units'] = [
  { id: 'k' },
  { id: 'k-north', parent: 'k', info: { category: 'region' } },
  { id: 'k-south', parent: 'k', info: { category: 'region' } },
  { id: 'k-koeln', parent: 'k-north', info: store },
  { id: 'k-duesseldorf', parent: 'k-north', info: store },
  { id: 'k-bonn', parent: 'k-south', info: store },
  { id: 'k-mainz', parent: 'k-south', info: store },
  { id: 'k-orders', parent: 'k', info: { function: 'order control' } },
  { id: 'k-support', parent: 'k', info: { function: 'support' } },
  { id: 'k-clearing', parent: 'k', info: { function: 'purchasing' } },
  { id: 'k-catalog', parent: 'k', info: { function: 'catalog' } },
  { id: 'l' },
  { id: 'l-catalog', parent: 'l' },
  { id: 'supplier' },
  { id: 'v' },
  { id: 'm1' },
  { id: 'm2' },
  { id: 'm3' },
];

/** The four stores of the group. */
export const stores = ['k-koeln', 'k-duesseldorf', 'k-bonn', 'k-mainz'];

// .............................................................................
/** The standing releases between Units, set centrally by the admins. */
export const sharingPartners: OrgRows['sharingPartners'] = [
  // Every store shares commissions with the order control for writing
  {
    id: 'stores-to-orders',
    fromSelector: { below: 'k', function: 'store' },
    toUnit: 'k-orders',
    objectType: 'commission',
    access: 'write',
    mode: 'link',
  },
  // Every store shows its commissions to support
  {
    id: 'stores-to-support',
    fromSelector: { below: 'k', function: 'store' },
    toUnit: 'k-support',
    objectType: 'commission',
    access: 'read',
    mode: 'link',
  },
  // Köln shows commissions and its master data to purchasing
  {
    id: 'koeln-to-clearing',
    fromUnit: 'k-koeln',
    toUnit: 'k-clearing',
    objectType: 'commission',
    access: 'read',
    mode: 'link',
  },
  {
    id: 'koeln-master-data-to-clearing',
    fromUnit: 'k-koeln',
    toUnit: 'k-clearing',
    objectType: 'unit',
    access: 'read',
    mode: 'link',
  },
  // The catalog Unit links its catalogs to every store, reading
  {
    id: 'catalog-to-stores',
    fromUnit: 'k-catalog',
    toSelector: { below: 'k', function: 'store' },
    objectType: 'catalog',
    access: 'read',
    mode: 'link',
  },
  // The supplier sends copies of its catalogs to both companies
  {
    id: 'supplier-to-k',
    fromUnit: 'supplier',
    toUnit: 'k-catalog',
    objectType: 'catalog',
    access: 'write',
    mode: 'fork',
  },
  {
    id: 'supplier-to-l',
    fromUnit: 'supplier',
    toUnit: 'l-catalog',
    objectType: 'catalog',
    access: 'write',
    mode: 'fork',
  },
  // The association sends copies of templates to its members
  ...['m1', 'm2', 'm3'].map((member) => ({
    id: `v-to-${member}`,
    fromUnit: 'v',
    toUnit: member,
    objectType: 'template',
    access: 'write' as const,
    mode: 'fork' as const,
  })),
];

/** Who accepts copies from another Tenant; m3 does not. */
export const sharingAcceptances: OrgRows['sharingAcceptances'] = [
  {
    id: 'k-accepts-supplier',
    fromUnit: 'supplier',
    toUnit: 'k-catalog',
    objectType: 'catalog',
  },
  {
    id: 'l-accepts-supplier',
    fromUnit: 'supplier',
    toUnit: 'l-catalog',
    objectType: 'catalog',
  },
  { id: 'm1-accepts-v', fromUnit: 'v', toUnit: 'm1', objectType: 'template' },
  { id: 'm2-accepts-v', fromUnit: 'v', toUnit: 'm2', objectType: 'template' },
];

// .............................................................................
/**
 * The organization of the world.
 * @param rows - The tables to replace.
 * @param options - How the organization answers.
 */
export const exampleOrg = (
  rows: Partial<OrgRows> = {},
  options: OrgOptions = {},
): Org =>
  new Org(
    {
      units,
      groups: [{ id: 'team-a', unit: 'k-koeln' }],
      memberships: [
        {
          id: 'koeln2-team-a',
          userId: 'koeln2',
          containerType: 'group',
          containerId: 'team-a',
        },
      ],
      sharingPartners,
      sharingAcceptances,
      ...rows,
    },
    options,
  );

// .............................................................................
const rights = (...list: string[]) => list.map((right) => ({ right }));

/** The roles of the world. */
export const roles: RoleRow[] = [
  {
    id: 'admin',
    rights: rights('commission.read', 'commission.write', 'commission.share'),
  },
  {
    id: 'salesperson',
    rights: rights('commission.read', 'commission.write', 'catalog.read'),
  },
  { id: 'orderControl', rights: rights('commission.read', 'commission.write') },
  { id: 'support', rights: rights('commission.read', 'commission.write') },
  { id: 'clearing', rights: rights('commission.read', 'unit.read') },
  {
    id: 'catalogMaintainer',
    rights: rights('catalog.read', 'catalog.write', 'catalog.share'),
  },
  { id: 'planner', rights: rights('template.read', 'template.write') },
];

// .............................................................................
const assign = (
  principalId: string,
  roleId: string,
  scopeUnit: string,
): RoleAssignmentRow => ({
  id: `${principalId}/${roleId}/${scopeUnit}`,
  principalType: 'user',
  principalId,
  roleId,
  scopeUnit,
});

/** Who holds which role for which Scope. */
export const roleAssignments: RoleAssignmentRow[] = [
  assign('admin-k', 'admin', 'k'),
  assign('head-north', 'admin', 'k-north'),
  ...stores.map((unit) => assign(`sales-${unit}`, 'salesperson', unit)),
  assign('checker', 'orderControl', 'k-orders'),
  assign('supporter', 'support', 'k-support'),
  assign('buyer', 'clearing', 'k-clearing'),
  assign('maintainer-k', 'catalogMaintainer', 'k-catalog'),
  assign('maintainer-l', 'catalogMaintainer', 'l-catalog'),
  assign('editor-supplier', 'catalogMaintainer', 'supplier'),
  assign('head-v', 'planner', 'v'),
  assign('planner-m1', 'planner', 'm1'),
];

// .............................................................................
/**
 * A subject of the world.
 * @param userId - The user.
 * @param unitId - The Unit the user works in.
 * @param roleId - The role of the session.
 */
export const subject = (
  userId: string,
  unitId: string,
  roleId: string,
): Subject => ({ userId, unitId, roleId });

// .............................................................................
/**
 * The context of the world.
 * @param org - The organization.
 * @param shares - Releases of single objects.
 */
export const exampleContext = (
  org: Org = exampleOrg(),
  shares: ShareRow[] = [],
): AccessContext => ({
  data: new AccessData({ roles, roleAssignments, shares }),
  time: Date.UTC(2026, 11, 7, 12),
  online: true,
  org,
});
