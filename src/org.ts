// @license
// Copyright (c) rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type {
  OrgResolver,
  ShareAccess,
  UnitRelease,
} from '@rljson/access-control';

import {
  heads,
  type ContainerType,
  type OrgRows,
  type SharingPartnerRow,
  type UnitInfo,
  type UnitRow,
  type UnitSelector,
} from './org-rows.ts';
import {
  defaultShareRule,
  type ShareDecision,
  type ShareDirection,
  type ShareRequest,
  type ShareRule,
} from './share-rule.ts';

// #############################################################################
/** How the organization answers. */
export interface OrgOptions {
  /**
   * Remember derived answers — the Root Unit and the Units above a Unit,
   * and the standing releases between two Units — for the lifetime of the
   * instance. Off by default: every answer walks the tree again.
   */
  readonly cache?: boolean;

  /** The directions Units share in without a sharing partner entry. */
  readonly shareRule?: ShareRule;
}

// #############################################################################
/**
 * The organization: Units in a tree under their Root Units, groups,
 * memberships and the sharing rules between Units.
 *
 * Built once from the rows; build a new instance when the rows change.
 * Units whose parent is unknown or whose parents form a loop belong to no
 * Tenant: they are listed in `issues`, and every question about them is
 * answered with no.
 */
export class Org implements OrgResolver {
  /**
   * Indexes the rows.
   * @param rows - The rows of the organization tables.
   * @param options - How the organization answers.
   */
  constructor(rows: OrgRows, options: OrgOptions = {}) {
    this.cache = options.cache ?? false;
    this.shareRule = options.shareRule ?? defaultShareRule;

    for (const unit of heads(rows.units)) {
      this._units.set(unit.id, unit);
    }
    for (const unit of this._units.values()) {
      if (unit.parent !== undefined) {
        push(this._children, unit.parent, unit.id);
      }
    }
    this._checkTree();

    const groups = new Set(heads(rows.groups).map((g) => g.id));
    for (const row of heads(rows.memberships)) {
      if (row.revoked) continue;
      // Rows come from synchronized data: an unknown container type is
      // reported, never trusted
      const known =
        row.containerType === 'unit'
          ? this._isValid(row.containerId)
          : row.containerType === 'group' && groups.has(row.containerId);
      if (!known) {
        this._issues.push(
          `membership ${row.id} names the unknown ${row.containerType} ${row.containerId}`,
        );
        continue;
      }
      push(this._memberOf[row.containerType], row.userId, row.containerId);
    }

    for (const row of heads(rows.sharingPartners)) {
      if (row.revoked) continue;
      if (
        (row.fromUnit === undefined) === (row.fromSelector === undefined) ||
        (row.toUnit === undefined) === (row.toSelector === undefined)
      ) {
        this._issues.push(
          `sharing partner ${row.id} needs exactly one of fromUnit and ` +
            `fromSelector and exactly one of toUnit and toSelector`,
        );
        continue;
      }
      // Entries from one Unit are found by that Unit, entries from a set
      // of Units by their object type
      if (row.fromUnit !== undefined) {
        push(this._partnersFrom, `${row.objectType}|${row.fromUnit}`, row);
      } else {
        push(this._partnersFromSet, row.objectType, row);
      }
    }

    for (const row of heads(rows.sharingAcceptances)) {
      if (row.revoked) continue;
      this._acceptances.add(`${row.fromUnit}|${row.toUnit}|${row.objectType}`);
    }
  }

  // ...........................................................................
  /**
   * A small organization: the Root Unit `company` with the Units `east` and
   * `west`, `east-1` and `east-2` below `east`, a second Tenant `partner`,
   * and the user `ada` in the Unit `east-1` and the group `designers`.
   * @param rows - The tables to replace.
   * @param options - How the organization answers.
   */
  static example(rows: Partial<OrgRows> = {}, options: OrgOptions = {}): Org {
    return new Org(
      {
        units: [
          { id: 'company' },
          { id: 'east', parent: 'company' },
          { id: 'west', parent: 'company' },
          { id: 'east-1', parent: 'east', info: { function: 'store' } },
          { id: 'east-2', parent: 'east', info: { function: 'store' } },
          { id: 'partner' },
        ],
        groups: [{ id: 'designers', unit: 'east' }],
        memberships: [
          {
            id: 'm-ada-unit',
            userId: 'ada',
            containerType: 'unit',
            containerId: 'east-1',
          },
          {
            id: 'm-ada-group',
            userId: 'ada',
            containerType: 'group',
            containerId: 'designers',
          },
        ],
        ...rows,
      },
      options,
    );
  }

  // ...........................................................................
  /** Whether derived answers are remembered. */
  readonly cache: boolean;

  /** The directions Units share in without a sharing partner entry. */
  readonly shareRule: ShareRule;

  /** What was wrong with the rows; the rows concerned are left out. */
  get issues(): readonly string[] {
    return this._issues;
  }

  // ...........................................................................
  /**
   * Whether the Unit is known and belongs to a Tenant.
   * @param unitId - The Unit.
   */
  hasUnit(unitId: string): boolean {
    return this._isValid(unitId);
  }

  // ...........................................................................
  /** The Root Units, one per Tenant. */
  roots(): string[] {
    return [...this._units.values()]
      .filter((u) => u.parent === undefined)
      .map((u) => u.id);
  }

  // ...........................................................................
  /**
   * The parent of a Unit; `undefined` for a Root Unit or an unknown Unit.
   * @param unitId - The Unit.
   */
  parentOf(unitId: string): string | undefined {
    return this._isValid(unitId) ? this._units.get(unitId)?.parent : undefined;
  }

  // ...........................................................................
  /**
   * The direct children of a Unit.
   * @param unitId - The Unit.
   */
  childrenOf(unitId: string): readonly string[] {
    return this._isValid(unitId) ? (this._children.get(unitId) ?? none) : none;
  }

  // ...........................................................................
  /**
   * The typed data of a Unit.
   * @param unitId - The Unit.
   */
  infoOf(unitId: string): UnitInfo | undefined {
    return this._isValid(unitId) ? this._units.get(unitId)?.info : undefined;
  }

  // ...........................................................................
  /**
   * The Root Unit above a Unit, the Unit itself for a Root Unit;
   * `undefined` for an unknown Unit.
   * @param unitId - The Unit.
   */
  rootOf(unitId: string): string | undefined {
    if (!this._isValid(unitId)) return undefined;
    if (this.cache) {
      let root = this._rootCache.get(unitId);
      if (root === undefined) {
        root = this._walkToRoot(unitId);
        this._rootCache.set(unitId, root);
      }
      return root;
    }
    return this._walkToRoot(unitId);
  }

  // ...........................................................................
  /**
   * The Units above a Unit, from its parent up to its Root Unit.
   * @param unitId - The Unit.
   */
  ancestorsOf(unitId: string): string[] {
    const result: string[] = [];
    let unit = this.parentOf(unitId);
    while (unit !== undefined) {
      result.push(unit);
      unit = this._units.get(unit)?.parent;
    }
    return result;
  }

  // ...........................................................................
  /**
   * The Unit and every Unit below it: what a Scope on this Unit covers.
   * @param unitId - The Unit.
   */
  subtreeOf(unitId: string): string[] {
    if (!this._isValid(unitId)) return [];
    const result = [unitId];
    for (let i = 0; i < result.length; i++) {
      const children = this._children.get(result[i]);
      if (children) result.push(...children);
    }
    return result;
  }

  // ...........................................................................
  /**
   * Whether a Unit lies in a Scope: it is the Scope Unit or below it. A
   * Scope never reaches above its Unit, and never into another Tenant.
   * @param scopeUnit - The Unit of the Scope.
   * @param unitId - The Unit to check.
   */
  inScope(scopeUnit: string, unitId: string): boolean {
    if (!this._isValid(scopeUnit) || !this._isValid(unitId)) return false;
    if (this.cache) {
      let above = this._aboveCache.get(unitId);
      if (above === undefined) {
        above = new Set([unitId, ...this.ancestorsOf(unitId)]);
        this._aboveCache.set(unitId, above);
      }
      return above.has(scopeUnit);
    }
    let unit: string | undefined = unitId;
    while (unit !== undefined) {
      if (unit === scopeUnit) return true;
      unit = this._units.get(unit)?.parent;
    }
    return false;
  }

  // ...........................................................................
  /**
   * The groups a user is a member of.
   * @param userId - The user.
   */
  groupsOf(userId: string): readonly string[] {
    return this._memberOf.group.get(userId) ?? none;
  }

  // ...........................................................................
  /**
   * The Units a user is a member of.
   * @param userId - The user.
   */
  unitsOf(userId: string): readonly string[] {
    return this._memberOf.unit.get(userId) ?? none;
  }

  // ...........................................................................
  /**
   * Whether a Unit belongs to a set of Units. Every given field of the
   * selector must match; an empty selector matches nothing.
   * @param selector - The set of Units.
   * @param unitId - The Unit.
   */
  selects(selector: UnitSelector, unitId: string): boolean {
    const unit = this._units.get(unitId);
    if (!unit || !this._isValid(unitId)) return false;
    let checked = false;
    if (selector.units !== undefined) {
      if (!selector.units.includes(unitId)) return false;
      checked = true;
    }
    if (selector.childrenOf !== undefined) {
      if (unit.parent !== selector.childrenOf) return false;
      checked = true;
    }
    if (selector.below !== undefined) {
      if (unitId === selector.below || !this.inScope(selector.below, unitId))
        return false;
      checked = true;
    }
    if (selector.category !== undefined) {
      if (unit.info?.category !== selector.category) return false;
      checked = true;
    }
    if (selector.function !== undefined) {
      if (unit.info?.function !== selector.function) return false;
      checked = true;
    }
    return checked;
  }

  // ...........................................................................
  /**
   * Every Unit of a set.
   * @param selector - The set of Units.
   */
  select(selector: UnitSelector): string[] {
    return [...this._units.keys()].filter((id) => this.selects(selector, id));
  }

  // ...........................................................................
  /**
   * Where a receiving Unit stands, seen from an Owner Unit; `undefined` if
   * one of them is unknown.
   * @param ownerUnit - The Owner Unit.
   * @param toUnit - The receiving Unit.
   */
  directionOf(ownerUnit: string, toUnit: string): ShareDirection | undefined {
    const ownerRoot = this.rootOf(ownerUnit);
    const toRoot = this.rootOf(toUnit);
    if (ownerRoot === undefined || toRoot === undefined) return undefined;
    if (ownerUnit === toUnit) return 'self';
    if (ownerRoot !== toRoot) return 'otherTenant';
    if (this.inScope(ownerUnit, toUnit)) return 'down';
    if (this.inScope(toUnit, ownerUnit)) return 'up';
    return 'across';
  }

  // ...........................................................................
  /**
   * The standing release of an object type from one Unit to another,
   * written as a sharing partner entry. Of several entries the widest
   * counts: a link before a copy, writing before reading. Across Tenants a
   * link only ever reads.
   * @param fromUnit - The Owner Unit of the object.
   * @param toUnit - The Unit of the subject.
   * @param objectType - The object type.
   */
  unitRelease(
    fromUnit: string,
    toUnit: string,
    objectType: string,
  ): UnitRelease | undefined {
    if (!this.cache) return this._unitRelease(fromUnit, toUnit, objectType);
    const key = `${fromUnit}|${toUnit}|${objectType}`;
    if (this._releaseCache.has(key)) return this._releaseCache.get(key);
    const release = this._unitRelease(fromUnit, toUnit, objectType);
    this._releaseCache.set(key, release);
    return release;
  }

  // ...........................................................................
  /**
   * Whether a Unit accepts copies of an object type from another Unit.
   * @param fromUnit - The sending Unit.
   * @param toUnit - The receiving Unit.
   * @param objectType - The object type.
   */
  accepts(fromUnit: string, toUnit: string, objectType: string): boolean {
    return this._acceptances.has(`${fromUnit}|${toUnit}|${objectType}`);
  }

  // ...........................................................................
  /**
   * Whether an Owner Unit may share an object with a Unit.
   *
   * 1. Both Units must be known
   * 2. Across Tenants: a sharing partner entry is always needed, a link
   *    only reads, and a copy needs the acceptance of the receiver
   * 3. Within the Tenant: the free directions of the share rule need no
   *    entry, by default the Owner Unit itself and the Units below it
   * 4. Every other direction, up or across, needs a sharing partner entry
   *
   * Only the Owner Unit shares; receivers never share on. To share with a
   * user or a group, ask for the Unit they belong to.
   * @param request - Who shares what with whom.
   */
  mayShare(request: ShareRequest): ShareDecision {
    const { ownerUnit, toUnit, objectType, access, mode } = request;
    const decide = (
      allowed: boolean,
      rule: string,
      reason: string,
    ): ShareDecision => ({ allowed, rule, reason });

    const direction = this.directionOf(ownerUnit, toUnit);
    if (direction === undefined) {
      const unknown = this._isValid(ownerUnit) ? toUnit : ownerUnit;
      return decide(false, 'unknownUnit', `Unit ${unknown} is unknown`);
    }

    const what = `${objectType} as ${mode} for ${access}`;
    const entry = this._entries(ownerUnit, toUnit, objectType).find(
      (e) => e.mode === mode && covers(e.access, access),
    );

    if (direction === 'otherTenant') {
      if (mode === 'link' && access !== 'read') {
        return decide(
          false,
          'otherTenantReadOnly',
          `a link to Unit ${toUnit} in another Tenant only reads`,
        );
      }
      if (!entry) {
        return decide(
          false,
          'noSharingPartner',
          `no sharing partner entry lets Unit ${ownerUnit} share ${what} ` +
            `with Unit ${toUnit} in another Tenant`,
        );
      }
      if (mode === 'fork' && !this.accepts(ownerUnit, toUnit, objectType)) {
        return decide(
          false,
          'notAccepted',
          `Unit ${toUnit} does not accept copies of ${objectType} from Unit ${ownerUnit}`,
        );
      }
      return decide(
        true,
        'sharingPartner',
        `the sharing partner entry ${entry.id} lets Unit ${ownerUnit} share ` +
          `${what} with Unit ${toUnit} in another Tenant`,
      );
    }

    const free =
      this.shareRule.byObjectType?.[objectType] ?? this.shareRule.free;
    if (free.includes(direction)) {
      return decide(
        true,
        'direction',
        `Unit ${ownerUnit} shares ${objectType} ${direction} freely`,
      );
    }

    if (entry) {
      return decide(
        true,
        'sharingPartner',
        `the sharing partner entry ${entry.id} lets Unit ${ownerUnit} share ` +
          `${what} ${direction} with Unit ${toUnit}`,
      );
    }

    return decide(
      false,
      'noSharingPartner',
      `sharing ${objectType} ${direction} from Unit ${ownerUnit} to Unit ` +
        `${toUnit} needs a sharing partner entry for ${what}`,
    );
  }

  // ######################
  // Private
  // ######################

  private readonly _units = new Map<string, UnitRow>();
  private readonly _children = new Map<string, string[]>();
  private readonly _broken = new Set<string>();
  private readonly _issues: string[] = [];

  private readonly _memberOf: Record<ContainerType, Map<string, string[]>> = {
    unit: new Map(),
    group: new Map(),
  };

  private readonly _partnersFrom = new Map<string, SharingPartnerRow[]>();
  private readonly _partnersFromSet = new Map<string, SharingPartnerRow[]>();
  private readonly _acceptances = new Set<string>();

  private readonly _rootCache = new Map<string, string>();
  private readonly _aboveCache = new Map<string, Set<string>>();
  private readonly _releaseCache = new Map<string, UnitRelease | undefined>();

  // ...........................................................................
  private _isValid(unitId: string): boolean {
    return this._units.has(unitId) && !this._broken.has(unitId);
  }

  // ...........................................................................
  /** Marks the Units whose parent is unknown or whose parents loop. */
  private _checkTree(): void {
    const ok = new Set<string>();
    for (const start of this._units.keys()) {
      const path: string[] = [];
      const onPath = new Set<string>();
      let unit: string | undefined = start;
      let broken = false;
      while (unit !== undefined) {
        if (ok.has(unit)) break;
        if (this._broken.has(unit)) {
          broken = true;
          break;
        }
        if (onPath.has(unit)) {
          this._issues.push(`the parents of Unit ${unit} form a loop`);
          broken = true;
          break;
        }
        const row = this._units.get(unit);
        if (!row) {
          this._issues.push(
            `Unit ${path[path.length - 1]} has the unknown parent ${unit}`,
          );
          broken = true;
          break;
        }
        path.push(unit);
        onPath.add(unit);
        unit = row.parent;
      }
      for (const id of path) (broken ? this._broken : ok).add(id);
    }
  }

  // ...........................................................................
  private _walkToRoot(unitId: string): string {
    let unit = unitId;
    let parent = this._units.get(unit)?.parent;
    while (parent !== undefined) {
      unit = parent;
      parent = this._units.get(unit)?.parent;
    }
    return unit;
  }

  // ...........................................................................
  /** The sharing partner entries from one Unit to another. */
  private _entries(
    fromUnit: string,
    toUnit: string,
    objectType: string,
  ): SharingPartnerRow[] {
    const result: SharingPartnerRow[] = [];
    if (!this._isValid(fromUnit) || !this._isValid(toUnit)) return result;
    const matchesTo = (e: SharingPartnerRow) =>
      e.toUnit !== undefined
        ? e.toUnit === toUnit
        : this.selects(e.toSelector as UnitSelector, toUnit);

    for (const e of this._partnersFrom.get(`${objectType}|${fromUnit}`) ??
      noPartners) {
      if (matchesTo(e)) result.push(e);
    }
    for (const e of this._partnersFromSet.get(objectType) ?? noPartners) {
      if (
        this.selects(e.fromSelector as UnitSelector, fromUnit) &&
        matchesTo(e)
      ) {
        result.push(e);
      }
    }
    return result;
  }

  // ...........................................................................
  private _unitRelease(
    fromUnit: string,
    toUnit: string,
    objectType: string,
  ): UnitRelease | undefined {
    const otherTenant = this.rootOf(fromUnit) !== this.rootOf(toUnit);
    let best: UnitRelease | undefined;
    for (const entry of this._entries(fromUnit, toUnit, objectType)) {
      // An entry that only permits sharing opens nothing by itself
      if (entry.standing === false) continue;
      const release: UnitRelease = {
        mode: entry.mode,
        access: otherTenant && entry.mode === 'link' ? 'read' : entry.access,
      };
      if (!best || rank(release) > rank(best)) best = release;
    }
    return best;
  }
}

// .............................................................................
const none: readonly string[] = [];
const noPartners: readonly SharingPartnerRow[] = [];

// .............................................................................
const push = <T>(map: Map<string, T[]>, key: string, value: T): void => {
  const list = map.get(key);
  if (list) {
    list.push(value);
  } else {
    map.set(key, [value]);
  }
};

// .............................................................................
/** Whether a granted access covers a requested one: writing covers reading. */
const covers = (granted: ShareAccess, requested: ShareAccess): boolean =>
  granted === 'write' || requested === 'read';

// .............................................................................
/** Orders releases: a link before a copy, writing before reading. */
const rank = (release: UnitRelease): number =>
  (release.mode === 'link' ? 2 : 0) + (release.access === 'write' ? 1 : 0);
