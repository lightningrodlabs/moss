import { msg } from '@lit/localize';

/** The roles of the vocabulary in the order and the groups that the editor shows them. */
export const ROLE_GROUPS: readonly { id: string; roles: readonly string[] }[] = [
  {
    id: 'backgrounds',
    roles: ['app-bg', 'surface', 'surface-raised', 'surface-sunken', 'surface-hover'],
  },
  { id: 'text', roles: ['text', 'text-muted', 'text-subtle', 'text-on-accent'] },
  { id: 'borders', roles: ['border', 'border-strong'] },
  { id: 'buttons', roles: ['button-bg', 'button-bg-hover', 'accent', 'accent-subtle'] },
  { id: 'status', roles: ['success', 'warning', 'danger'] },
  { id: 'overlay', roles: ['overlay', 'shadow'] },
];

/** The heading of a group of roles. The function form lets a change of language reach it. */
export function roleGroupLabel(id: string): string {
  switch (id) {
    case 'backgrounds':
      return msg('Backgrounds');
    case 'text':
      return msg('Text');
    case 'borders':
      return msg('Borders');
    case 'buttons':
      return msg('Buttons and accent');
    case 'status':
      return msg('Status');
    default:
      return msg('Overlay and shadow');
  }
}

/** One line on what a role colors. The role name itself stays the token name, as in an exported file. */
export function rolePurpose(role: string): string {
  switch (role) {
    case 'app-bg':
      return msg('Window background');
    case 'surface':
      return msg('Cards, dialogs and inputs');
    case 'surface-raised':
      return msg('Menus, tooltips and popovers');
    case 'surface-sunken':
      return msg('Fields and wells');
    case 'surface-hover':
      return msg('A row or item under the pointer');
    case 'text':
      return msg('Main text');
    case 'text-muted':
      return msg('Secondary text');
    case 'text-subtle':
      return msg('Placeholders and hints');
    case 'text-on-accent':
      return msg('Text on the accent color and on strong buttons');
    case 'border':
      return msg('Default border');
    case 'border-strong':
      return msg('Border of an input in use');
    case 'button-bg':
      return msg('Primary button');
    case 'button-bg-hover':
      return msg('Primary button under the pointer');
    case 'accent':
      return msg('Selection, focus ring and links');
    case 'accent-subtle':
      return msg('Tinted background of the accent');
    case 'success':
      return msg('Success');
    case 'warning':
      return msg('Warning');
    case 'danger':
      return msg('Danger and errors');
    case 'overlay':
      return msg('Backdrop behind a dialog');
    case 'shadow':
      return msg('Shadows');
    default:
      return '';
  }
}
