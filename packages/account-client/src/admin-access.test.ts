import {describe, expect, it} from 'vitest';
import {hasPermission} from './index';
import {
  adminDestinations,
  authorizedAdminDestinations,
  canAccessAdmin,
  findAdminDestination,
  firstAuthorizedAdminDestination,
  permissionCompatibilityMap,
  staffPermissionCatalog
} from './admin-access';

describe('Admin destination projection', () => {
  it('retires DSR destinations while preserving opaque historical permissions', () => {
    expect(staffPermissionCatalog).not.toContain('dsr:read');
    expect(staffPermissionCatalog).not.toContain('dsr:manage');
    expect(findAdminDestination('dsr')).toBeUndefined();
    expect(authorizedAdminDestinations(['dsr:read', 'dsr:manage'])).toEqual([]);
    expect(canAccessAdmin(['dsr:read', 'dsr:manage'])).toBe(false);
    expect(authorizedAdminDestinations(['dsr:read', 'users:read'])).toEqual([
      {id: 'users', path: '/users', permission: 'users:read'}
    ]);
    expect(hasPermission(['dsr:read'], 'dsr:read')).toBe(true);
    expect(authorizedAdminDestinations(['*'])).toEqual(adminDestinations.filter(item => item.id !== 'registrations' && item.id !== 'secure-transfer'));
  });

  it('keeps recording investigation independent from recording editors and weekly investigators', () => {
    expect(authorizedAdminDestinations(['cms:recordings:investigate'])).toEqual([{id:'recording-investigations',path:'/content/recordings/investigations',permission:'cms:recordings:investigate'}]);
    expect(authorizedAdminDestinations(['cms:recordings:write','cms:bulletins:investigate']).some(({id}) => id === 'recording-investigations')).toBe(false);
  });
  it('projects the dedicated Sandbox permission without granting it to other staff', () => {
    expect(authorizedAdminDestinations(['donations:sandbox:test'])).toEqual([
      {id: 'donation-sandbox', path: '/donations/sandbox', permission: 'donations:sandbox:test'}
    ]);
    expect(authorizedAdminDestinations(['users:manage']).some(({id}) => id === 'donation-sandbox')).toBe(false);
    expect(canAccessAdmin(['donations:sandbox:test'])).toBe(true);
  });
  it('routes recording and service-account readers without granting access from write-only scopes', () => {
    expect(firstAuthorizedAdminDestination(['iam:service-principals:read'])?.path).toBe('/service-principals');
    expect(firstAuthorizedAdminDestination(['cms:recordings:read'])?.path).toBe('/content/recordings');
    expect(canAccessAdmin(['iam:service-principals:credentials'])).toBe(false);
    expect(canAccessAdmin(['cms:recordings:publish'])).toBe(false);
  });
  it('keeps the compatibility map explicitly empty', () => {
    expect(permissionCompatibilityMap).toEqual({});
  });

  it('exposes only bulletin navigation to a bulletin viewer', () => {
    expect(authorizedAdminDestinations(['cms:bulletins:read']).map(({id}) => id))
      .toEqual(['bulletins']);
    expect(canAccessAdmin(['cms:bulletins:read'])).toBe(true);
  });

  it('allows an investigator into only the investigation workspace', () => {
    expect(authorizedAdminDestinations(['cms:bulletins:investigate'])).toEqual([
      {id: 'bulletin-investigations', path: '/content/bulletins/investigations', permission: 'cms:bulletins:investigate'}
    ]);
    expect(canAccessAdmin(['cms:bulletins:investigate'])).toBe(true);
  });

  it('does not accept removed broad or legacy permissions', () => {
    for (const permission of [
      'cms:read',
      'cms:write',
      'cms:publish',
      'media-sync:manage',
      'bulletin:read',
      'bulletin:trace',
      'line:main:function:download_weekly_paper:execute'
    ]) {
      expect(authorizedAdminDestinations([permission])).toEqual([]);
    }
  });

  it('uses exact canonical read permissions and star', () => {
    expect(firstAuthorizedAdminDestination(['cms:news:read'])?.id).toBe('news');
    expect(authorizedAdminDestinations(['*'])).toEqual(adminDestinations.filter(item => item.id !== 'registrations' && item.id !== 'secure-transfer'));
    expect(findAdminDestination('unknown')).toBeUndefined();
    expect(canAccessAdmin([])).toBe(false);
  });

  it('contains the frozen permission catalog without duplicate codes', () => {
    expect(new Set(staffPermissionCatalog).size).toBe(staffPermissionCatalog.length);
    expect(staffPermissionCatalog).toContain('cms:pages:read');
    expect(staffPermissionCatalog).not.toContain('cms:read');
  });
});

it('recognizes registration managers without granting access to other operations', () => {
  const permission = 'operations:registrations:manage';
  expect(canAccessAdmin([permission])).toBe(true);
  expect(staffPermissionCatalog).toContain(permission);
  expect(authorizedAdminDestinations([permission])).toEqual([
    {id: 'registrations', path: '/operations/registrations', permission}
  ]);
  expect(authorizedAdminDestinations(['operations:reservations:approve'])).not.toContainEqual(findAdminDestination('registrations'));
});

it('requires the explicit registration grant even for wildcard staff', () => {
  const entry = findAdminDestination('registrations');
  expect(authorizedAdminDestinations(['*'])).not.toContainEqual(entry);
  expect(authorizedAdminDestinations(['*', 'operations:registrations:manage'])).toContainEqual(entry);
});

it('opens only the registration destination for explicitly assigned staff', () => {
  const desk = ['operations:registrations:assigned'];
  expect(authorizedAdminDestinations(desk).map(d => d.id)).toEqual(['registrations']);
  expect(hasPermission(desk, 'operations:registrations:manage')).toBe(false);
  expect(canAccessAdmin(['operations:registrations:logistics'])).toBe(false);
});

it('requires an explicit receive grant for secure transfer', () => {
  const permission = 'operations:secure-transfer:receive';
  const entry = {id: 'secure-transfer', path: '/secure', permission};
  expect(staffPermissionCatalog).toContain(permission);
  expect(findAdminDestination(entry.id)).toEqual(entry);
  expect(canAccessAdmin([permission])).toBe(true);
  expect(authorizedAdminDestinations([permission])).toEqual([entry]);
  expect(authorizedAdminDestinations(['*', permission])).toContainEqual(entry);
  for (const scope of ['*', 'operations:*', 'operations:registrations:manage', 'operations:registrations:assigned', 'iam:service-principals:read']) {
    expect(authorizedAdminDestinations([scope])).not.toContainEqual(entry);
  }
});

it('keeps both named destinations when a receiver is assigned to one event', () => {
  const grants = ['operations:registrations:assigned', 'operations:secure-transfer:receive'];
  expect(authorizedAdminDestinations(grants).map(d => d.id).sort()).toEqual(['registrations', 'secure-transfer']);
  expect(hasPermission(grants, 'operations:registrations:manage')).toBe(false);
});
