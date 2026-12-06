import { THEMES } from '../src/app/core/themes/theme.registry';

/** The themes come from the registry, so a new theme joins every matrix without editing a test. */
export const THEME_IDS = THEMES.map((theme) => theme.id);

export const LAYOUTS = ['horizontal', 'vertical'] as const;

/** Desktop, tablet and phone: the widths the manual verification of the specs used. */
export const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 834, height: 1112 },
  { width: 390, height: 844 },
] as const;

export const ROUTES = ['/', '/configure'] as const;
