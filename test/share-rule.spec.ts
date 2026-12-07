// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { describe, expect, it } from 'vitest';

import {
  defaultShareRule,
  Org,
  type OrgRows,
  type ShareRequest,
  type ShareRule,
} from '../src/index.ts';

// .............................................................................
const rows: Partial<OrgRows> = {
  sharingPartners: [
    {
      id: 'east-1-to-west',
      fromUnit: 'east-1',
      toUnit: 'west',
      objectType: 'document',
      access: 'write',
      mode: 'link',
    },
    {
      id: 'stores-up',
      fromSelector: { function: 'store' },
      toUnit: 'company',
      objectType: 'document',
      access: 'read',
      mode: 'link',
    },
    {
      id: 'east-1-to-partner',
      fromUnit: 'east-1',
      toUnit: 'partner',
      objectType: 'document',
      access: 'read',
      mode: 'link',
    },
    {
      id: 'east-1-copies-to-partner',
      fromUnit: 'east-1',
      toUnit: 'partner',
      objectType: 'template',
      access: 'write',
      mode: 'fork',
    },
    {
      id: 'east-2-copies-to-partner',
      fromUnit: 'east-2',
      toUnit: 'partner',
      objectType: 'template',
      access: 'write',
      mode: 'fork',
    },
  ],
  sharingAcceptances: [
    {
      id: 'partner-accepts-east-1',
      fromUnit: 'east-1',
      toUnit: 'partner',
      objectType: 'template',
    },
    {
      id: 'partner-accepts-east-2',
      fromUnit: 'east-2',
      toUnit: 'partner',
      objectType: 'template',
    },
    {
      id: 'partner-accepts-east-2',
      fromUnit: 'east-2',
      toUnit: 'partner',
      objectType: 'template',
      revoked: true,
    },
  ],
};

// .............................................................................
const request = (
  ownerUnit: string,
  toUnit: string,
  more: Partial<ShareRequest> = {},
): ShareRequest => ({
  ownerUnit,
  toUnit,
  objectType: 'document',
  access: 'read',
  mode: 'link',
  ...more,
});

describe('defaultShareRule', () => {
  it('shares within the Owner Unit and downwards', () => {
    expect(defaultShareRule).toEqual({ free: ['self', 'down'] });
  });
});

describe('Org.mayShare()', () => {
  const org = Org.example(rows);
  const may = (r: ShareRequest) => org.mayShare(r);

  it('shares freely within the Owner Unit and downwards', () => {
    expect(may(request('east', 'east'))).toEqual({
      allowed: true,
      rule: 'direction',
      reason: 'Unit east shares document self freely',
    });
    expect(may(request('company', 'east-2', { access: 'write' }))).toEqual({
      allowed: true,
      rule: 'direction',
      reason: 'Unit company shares document down freely',
    });
  });

  it('needs a sharing partner entry upwards and sideways', () => {
    expect(may(request('east-2', 'east-1'))).toEqual({
      allowed: false,
      rule: 'noSharingPartner',
      reason:
        'sharing document across from Unit east-2 to Unit east-1 needs a ' +
        'sharing partner entry for document as link for read',
    });
    expect(may(request('east', 'company')).rule).toBe('noSharingPartner');
    expect(may(request('east-1', 'company'))).toEqual({
      allowed: true,
      rule: 'sharingPartner',
      reason:
        'the sharing partner entry stores-up lets Unit east-1 share ' +
        'document as link for read up with Unit company',
    });
    expect(may(request('east-1', 'west', { access: 'write' })).allowed).toBe(
      true,
    );
  });

  it('needs an entry that covers access and mode', () => {
    expect(may(request('east-1', 'company', { access: 'write' })).allowed).toBe(
      false,
    );
    expect(may(request('east-1', 'company', { mode: 'fork' })).allowed).toBe(
      false,
    );
  });

  it('crosses Tenants only with an entry, reading or as an accepted copy', () => {
    expect(may(request('east-1', 'partner'))).toEqual({
      allowed: true,
      rule: 'sharingPartner',
      reason:
        'the sharing partner entry east-1-to-partner lets Unit east-1 share ' +
        'document as link for read with Unit partner in another Tenant',
    });
    expect(may(request('east-1', 'partner', { access: 'write' }))).toEqual({
      allowed: false,
      rule: 'otherTenantReadOnly',
      reason: 'a link to Unit partner in another Tenant only reads',
    });
    expect(may(request('west', 'partner'))).toEqual({
      allowed: false,
      rule: 'noSharingPartner',
      reason:
        'no sharing partner entry lets Unit west share document as link ' +
        'for read with Unit partner in another Tenant',
    });

    const copy = { objectType: 'template', mode: 'fork' } as const;
    expect(may(request('east-1', 'partner', copy)).allowed).toBe(true);
    expect(may(request('east-2', 'partner', copy))).toEqual({
      allowed: false,
      rule: 'notAccepted',
      reason: 'Unit partner does not accept copies of template from Unit east-2',
    });
    expect(org.accepts('east-1', 'partner', 'template')).toBe(true);
    expect(org.accepts('east-2', 'partner', 'template')).toBe(false);
  });

  it('refuses unknown Units', () => {
    expect(may(request('nowhere', 'east'))).toEqual({
      allowed: false,
      rule: 'unknownUnit',
      reason: 'Unit nowhere is unknown',
    });
    expect(may(request('east', 'nowhere')).reason).toBe(
      'Unit nowhere is unknown',
    );
  });

  it('follows its share rule, also per object type', () => {
    const shareRule: ShareRule = {
      free: ['self', 'down', 'up'],
      byObjectType: { secret: ['self'] },
    };
    const open = Org.example({}, { shareRule });
    expect(open.shareRule).toBe(shareRule);
    expect(open.mayShare(request('east-1', 'company')).rule).toBe('direction');
    expect(open.mayShare(request('east-1', 'east-2')).allowed).toBe(false);
    expect(
      open.mayShare(request('company', 'east', { objectType: 'secret' }))
        .allowed,
    ).toBe(false);
    expect(
      open.mayShare(request('east', 'east', { objectType: 'secret' })).allowed,
    ).toBe(true);
  });
});
