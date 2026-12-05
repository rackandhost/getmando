import type { ThemeId } from '../app/core/themes/theme.registry';

import { compositeOver, contrastRatio, parseColor, type Rgba } from './contrast';

export type TokenSet = Record<string, string>;

/** The source of one registered theme's stylesheet (`styles/themes/<id>.css`). */
export interface ThemeStylesheet {
  id: ThemeId;
  css: string;
}

export interface Measurement {
  pair: string;
  theme: ThemeId;
  /** Worst ratio over a black and a white backdrop and every stop of the surface gradient. */
  ratio: number;
  required: number;
}

const COMMENT = /\/\*[\s\S]*?\*\//g;
const RULE = /([^{}]+)\{([^}]*)\}/g;
const DECLARATION = /(--[\w-]+)\s*:\s*([^;]+);/g;
const COLOR = /rgba?\([^)]*\)|#[0-9a-f]{3,8}\b/gi;

/**
 * Reads the custom properties of every block whose selector list names `:root[data-theme='<id>']`
 * (the default theme's list also holds a bare `:root`, which on its own names no theme). Blocks may
 * repeat; a later declaration of the same token wins, as in the cascade.
 */
export function parseThemeTokens(css: string, id: ThemeId): TokenSet {
  const set: TokenSet = {};

  for (const [, selectors, body] of css.replace(COMMENT, '').matchAll(RULE)) {
    const list = (selectors.split(';').pop() ?? '')
      .split(',')
      .map((s) => s.trim().replace(/"/g, "'"));
    if (!list.includes(`:root[data-theme='${id}']`)) continue;
    for (const [, name, value] of body.matchAll(DECLARATION)) {
      set[name] = value.trim();
    }
  }
  return set;
}

/**
 * The stack a surface recipe in surfaces.css declares, as token names: the opaque `--surface` floor at
 * the opacity of `floor`, then `layer` (colour or gradient). `fallback` is painted alone, opaque,
 * where backdrop-filter is unsupported.
 */
interface Recipe {
  floor: string;
  layer: string;
  fallback: string;
}

const RECIPES = ['glass-card', 'glass-chrome', 'glass-clock'] as const;
type RecipeName = (typeof RECIPES)[number];
type Recipes = Record<RecipeName, Recipe>;

/** The text of the `{ … }` block that opens at `open`, nested blocks included. */
function blockAt(css: string, open: number): string {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
    if (depth === 0) {
      return css.slice(open + 1, i);
    }
  }
  throw new Error('Unbalanced braces in the surface stylesheet');
}

function readRecipes(css: string): Recipes {
  const source = css.replace(COMMENT, '');

  const read = (name: RecipeName): Recipe => {
    const opening = new RegExp(`@utility\\s+${name}\\s*\\{`).exec(source);
    if (!opening) {
      throw new Error(`Recipe ${name} is not defined in the surface stylesheet`);
    }
    const body = blockAt(source, opening.index + opening[0].length - 1);
    const declared = (property: string): string | undefined =>
      new RegExp(`${property}\\s*:\\s*var\\(\\s*(--[\\w-]+)\\s*\\)`).exec(body)?.[1];

    const floor = declared('--glass-floor');
    const layer = declared('--glass-layer');
    const fallback = declared('--glass-fallback');
    if (!floor) {
      throw new Error(`Recipe ${name} declares no legibility floor (--glass-floor)`);
    }
    if (!layer || !fallback) {
      throw new Error(`Recipe ${name} declares no ${layer ? '--glass-fallback' : '--glass-layer'}`);
    }
    // The floor is declared, turned into a colour (--glass-floor-color) and that colour is painted.
    if (!body.includes('var(--glass-floor)') || !body.includes('var(--glass-floor-color)')) {
      throw new Error(`Recipe ${name} declares the floor ${floor} but never paints it`);
    }
    return { floor, layer, fallback };
  };

  return Object.fromEntries(RECIPES.map((name) => [name, read(name)])) as Recipes;
}

/** Which recipe each recipe-based surface is, and the layer to audit instead of the recipe's (hover). */
type RecipeSurfaceName = 'card' | 'cardHover' | 'bar' | 'widget';
const SURFACES: Record<RecipeSurfaceName, { recipe: RecipeName; layer?: string }> = {
  card: { recipe: 'glass-card' },
  cardHover: { recipe: 'glass-card', layer: '--card-hover' },
  bar: { recipe: 'glass-chrome' },
  widget: { recipe: 'glass-clock' },
};

/**
 * `menu` is the one surface that is no recipe: the theme picker's dialog is the translucent `--menu`
 * fill straight over the page, with no floor and no fallback.
 */
type SurfaceName = RecipeSurfaceName | 'menu';

type Layer = string | { token: string; opacity: number };

/**
 * The accent tint behind the selected category (`bg-accent/8`). At 10 % the 3 × 16 px marker, a graphic
 * object that needs 3 : 1, measured 2.94 : 1 in the light theme; 8 % keeps it above.
 */
const SELECTED_TINT: Layer = { token: '--accent', opacity: 0.08 };

/** The accent wash of the open Layout panel (`bg-accent/6`) and the card colour on it (`bg-surface-2`). */
const LAYOUT_PANEL: Layer = { token: '--accent', opacity: 0.06 };

interface Pair {
  name: string;
  surface: SurfaceName;
  required: number;
  /**
   * Layers painted over the surface, in order, to form the backdrop of the ink: a token, or a token at a
   * given opacity (a tint such as `bg-accent/10`).
   */
  on?: Layer[];
  /** Tokens painted over the backdrop, in order, to form the foreground. */
  ink: string[];
}

// design.md § 5. Text 4.5; large text and UI boundaries 3.
const PAIRS: Pair[] = [
  { name: 'text on card', surface: 'card', required: 4.5, ink: ['--text'] },
  { name: 'muted on card', surface: 'card', required: 4.5, ink: ['--muted'] },
  { name: 'accent text on card', surface: 'card', required: 4.5, ink: ['--accent'] },
  { name: 'muted on hovered card', surface: 'cardHover', required: 4.5, ink: ['--muted'] },
  { name: 'UP on its pill', surface: 'card', required: 4.5, on: ['--up-bg'], ink: ['--up'] },
  { name: 'DOWN on its pill', surface: 'card', required: 4.5, on: ['--down-bg'], ink: ['--down'] },
  { name: 'text on bar', surface: 'bar', required: 4.5, ink: ['--text'] },
  { name: 'muted on bar', surface: 'bar', required: 4.5, ink: ['--muted'] },
  { name: 'accent underline on bar', surface: 'bar', required: 3, ink: ['--accent'] },
  { name: 'clock hours on widget', surface: 'widget', required: 3, ink: ['--clock-ink'] },
  { name: 'colon and minute stroke on widget', surface: 'widget', required: 3, ink: ['--accent'] },
  { name: 'minute digits fill only', surface: 'widget', required: 3, ink: ['--minute-fill'] },
  { name: 'muted on widget', surface: 'widget', required: 4.5, ink: ['--muted'] },
  { name: 'date pill text', surface: 'widget', required: 4.5, on: ['--pill-bg'], ink: ['--text'] },
  {
    name: 'weekday pill ink on accent',
    surface: 'widget',
    required: 4.5,
    on: ['--accent'],
    ink: ['--accent-ink'],
  },
  { name: 'focus ring on card', surface: 'card', required: 3, ink: ['--focus'] },
  { name: 'focus ring on bar', surface: 'bar', required: 3, ink: ['--focus'] },
  {
    name: 'field border vs card',
    surface: 'card',
    required: 3,
    ink: ['--field', '--field-border'],
  },
  {
    name: 'field border vs field',
    surface: 'card',
    required: 3,
    on: ['--field'],
    ink: ['--field-border'],
  },
  // The vertical layout's rail: the bar recipe and the pills of the main column.
  // Spec design-system "Contrast pairs of the rail".
  { name: 'text on rail', surface: 'bar', required: 4.5, ink: ['--text'] },
  { name: 'muted on rail', surface: 'bar', required: 4.5, ink: ['--muted'] },
  { name: 'brand description on rail', surface: 'bar', required: 4.5, ink: ['--muted'] },
  { name: 'version and credit on rail', surface: 'bar', required: 4.5, ink: ['--muted'] },
  { name: 'unselected category on rail', surface: 'bar', required: 4.5, ink: ['--muted'] },
  {
    name: 'selected category on its tint',
    surface: 'bar',
    required: 4.5,
    on: [SELECTED_TINT],
    ink: ['--text'],
  },
  {
    // The marker is the non-colour cue of the selection, so it is a graphic object (WCAG 1.4.11).
    name: 'selected category marker on its tint',
    surface: 'bar',
    required: 3,
    on: [SELECTED_TINT],
    ink: ['--accent'],
  },
  // The search trigger (spec design-system "Contrast pairs of the rail", scenario "Search surfaces"). The
  // horizontal magnifier sits on a `--surface-2` tile in the tab bar; the rail button is a field on the rail
  // with the word Search, the magnifier and a `/` keycap (`--surface-2`) in `--muted`.
  {
    name: 'search trigger magnifier on its tile',
    surface: 'bar',
    required: 3,
    on: ['--surface-2'],
    ink: ['--text'],
  },
  {
    name: 'search trigger label on rail field',
    surface: 'bar',
    required: 4.5,
    on: ['--field'],
    ink: ['--muted'],
  },
  {
    name: 'search trigger magnifier on rail field',
    surface: 'bar',
    required: 3,
    on: ['--field'],
    ink: ['--muted'],
  },
  {
    name: 'search trigger keycap on rail field',
    surface: 'bar',
    required: 3,
    on: ['--field', '--surface-2'],
    ink: ['--muted'],
  },
  // The search modal: a `glass-chrome` dialog, so the bar recipe. Its dimmed backdrop only narrows the range
  // of what shows through, which the black and white backdrops already bound. The highlighted row is
  // `--surface-2`, where the subtitle takes the `--text` ink (`--muted` is under 4.5 : 1 on it in dark and Mocha); its
  // `↵` keycap is an opaque `--surface` chip. The `ESC` button is a `--field` chip with a `--field-border` outline. The empty-state copy is the muted ink of
  // the hint footer.
  { name: 'search query text on modal', surface: 'bar', required: 4.5, ink: ['--text'] },
  { name: 'search placeholder on modal', surface: 'bar', required: 4.5, ink: ['--muted'] },
  { name: 'search group heading on modal', surface: 'bar', required: 4.5, ink: ['--muted'] },
  { name: 'search row name on modal', surface: 'bar', required: 4.5, ink: ['--text'] },
  { name: 'search row subtitle on modal', surface: 'bar', required: 4.5, ink: ['--muted'] },
  {
    name: 'search row name on highlighted row',
    surface: 'bar',
    required: 4.5,
    on: ['--surface-2'],
    ink: ['--text'],
  },
  {
    name: 'search row subtitle on highlighted row',
    surface: 'bar',
    required: 4.5,
    on: ['--surface-2'],
    ink: ['--text'],
  },
  { name: 'search web row globe on modal', surface: 'bar', required: 3, ink: ['--muted'] },
  // The pill is opaque `--surface` under its state tint, so the row (and its highlight) does not show through.
  {
    name: 'search UP pill on modal row',
    surface: 'bar',
    required: 4.5,
    on: ['--surface', '--up-bg'],
    ink: ['--up'],
  },
  {
    name: 'search DOWN pill on modal row',
    surface: 'bar',
    required: 4.5,
    on: ['--surface', '--down-bg'],
    ink: ['--down'],
  },
  {
    name: 'search ESC label on its button',
    surface: 'bar',
    required: 4.5,
    on: ['--field'],
    ink: ['--muted'],
  },
  { name: 'search ESC border on modal', surface: 'bar', required: 3, ink: ['--field-border'] },
  {
    name: 'search return keycap on highlighted row',
    surface: 'bar',
    required: 3,
    on: ['--surface-2', '--surface'],
    ink: ['--muted'],
  },
  { name: 'search hint footer on modal', surface: 'bar', required: 4.5, ink: ['--muted'] },
  {
    name: 'placeholder on configurator field',
    surface: 'card',
    required: 4.5,
    on: ['--field'],
    ink: ['--muted'],
  },
  { name: 'main heading on its pill', surface: 'bar', required: 4.5, ink: ['--text'] },
  { name: 'item count on its pill', surface: 'bar', required: 4.5, ink: ['--muted'] },
  { name: 'setup eyebrow on card tile', surface: 'card', required: 4.5, ink: ['--accent'] },
  // The Layout control of the configurator: a wash on the section card, layout cards on it
  // (`bg-surface-2`) and, for the selected one, the category tint (`bg-accent/8`) in place of that
  // colour, not over it. Spec yaml-configurator "Layout control accessibility".
  {
    name: 'muted on layout panel',
    surface: 'card',
    required: 4.5,
    on: [LAYOUT_PANEL],
    ink: ['--muted'],
  },
  {
    name: 'text on unselected layout card',
    surface: 'card',
    required: 4.5,
    on: [LAYOUT_PANEL, '--surface-2'],
    ink: ['--text'],
  },
  {
    name: 'muted on unselected layout card',
    surface: 'card',
    required: 4.5,
    on: [LAYOUT_PANEL, '--surface-2'],
    ink: ['--muted'],
  },
  {
    name: 'text on selected layout card',
    surface: 'card',
    required: 4.5,
    on: [LAYOUT_PANEL, SELECTED_TINT],
    ink: ['--text'],
  },
  {
    name: 'muted on selected layout card',
    surface: 'card',
    required: 4.5,
    on: [LAYOUT_PANEL, SELECTED_TINT],
    ink: ['--muted'],
  },
  {
    name: 'muted on closed layout summary',
    surface: 'card',
    required: 4.5,
    on: ['--surface-2'],
    ink: ['--muted'],
  },
  {
    name: 'unselected layout radio ring',
    surface: 'card',
    required: 3,
    on: [LAYOUT_PANEL, '--surface-2'],
    ink: ['--field-border'],
  },
  {
    name: 'selected layout border',
    surface: 'card',
    required: 3,
    on: [LAYOUT_PANEL, '--surface-2'],
    ink: ['--accent'],
  },
  {
    name: 'layout check mark on its dot',
    surface: 'card',
    required: 3,
    on: ['--accent'],
    ink: ['--accent-ink'],
  },
  // The theme picker's dialog (spec theme-selection "Picker accessibility"). The highlighted row and the
  // close chip are `--surface-2` on the menu. The `Active` pill is the accent-ink on accent of
  // 'weekday pill ink on accent' and the search icon is the muted ink of 'muted on menu', so neither
  // is repeated here.
  { name: 'text on menu', surface: 'menu', required: 4.5, ink: ['--text'] },
  { name: 'muted on menu', surface: 'menu', required: 4.5, ink: ['--muted'] },
  {
    name: 'text on highlighted menu row',
    surface: 'menu',
    required: 4.5,
    on: ['--surface-2'],
    ink: ['--text'],
  },
  {
    name: 'muted on highlighted menu row or close chip',
    surface: 'menu',
    required: 4.5,
    on: ['--surface-2'],
    ink: ['--muted'],
  },
  { name: 'focus ring on menu', surface: 'menu', required: 3, ink: ['--focus'] },
];

const BACKDROPS = [parseColor('#000000'), parseColor('#FFFFFF')];

function measureTheme(theme: ThemeId, tokens: TokenSet, recipes: Recipes): Measurement[] {
  const token = (name: string): string => {
    const value = tokens[name];
    if (value === undefined) {
      throw new Error(`Missing token ${name} (${theme} theme)`);
    }
    return value;
  };
  const colors = (name: string): Rgba[] => (token(name).match(COLOR) ?? []).map(parseColor);
  const solid = (name: string): Rgba => {
    const [only, ...rest] = colors(name);
    if (!only || rest.length > 0) {
      throw new Error(`Token ${name} (${theme} theme) must be a single colour: ${token(name)}`);
    }
    return only;
  };

  const scrim = solid('--scrim');
  const paint = (layers: Layer[], backdrop: Rgba) =>
    layers.reduce((under, layer) => {
      const color = solid(typeof layer === 'string' ? layer : layer.token);
      return compositeOver(
        typeof layer === 'string' ? color : { ...color, a: color.a * layer.opacity },
        under,
      );
    }, backdrop);
  const contrastOn = (pair: Pair, background: Rgba) =>
    contrastRatio(paint(pair.ink, background), background);
  // A translucent fill is blur-independent: whatever is behind shows through it, so the worst case is the
  // menu over a black and over a white backdrop, which bound every backdrop in between.
  const onMenu = (pair: Pair) =>
    Math.min(
      ...BACKDROPS.map((backdrop) =>
        contrastOn(pair, paint(pair.on ?? [], compositeOver(solid('--menu'), backdrop))),
      ),
    );

  const withBlur = PAIRS.map((pair) => {
    if (pair.surface === 'menu') {
      return { pair: pair.name, theme, ratio: onMenu(pair), required: pair.required };
    }
    const { recipe, layer: layerOverride } = SURFACES[pair.surface];
    const { floor: floorToken, layer: recipeLayer } = recipes[recipe];
    const floorOpacity = Number(token(floorToken));
    if (!Number.isFinite(floorOpacity)) {
      throw new Error(
        `Token ${floorToken} (${theme} theme) must be a number: ${token(floorToken)}`,
      );
    }
    const floor = { ...solid('--surface'), a: floorOpacity };

    let ratio = Infinity;
    for (const backdrop of BACKDROPS) {
      const floored = compositeOver(floor, compositeOver(scrim, backdrop));
      for (const stop of colors(layerOverride ?? recipeLayer)) {
        const background = paint(pair.on ?? [], compositeOver(stop, floored));
        ratio = Math.min(ratio, contrastOn(pair, background));
      }
    }
    return { pair: pair.name, theme, ratio, required: pair.required };
  });

  // Without backdrop-filter a recipe paints its opaque fallback colour alone, whatever is behind it.
  const withoutBlur = PAIRS.filter((pair) => pair.surface !== 'cardHover').map((pair) => {
    if (pair.surface === 'menu') {
      return {
        pair: `${pair.name} (no blur)`,
        theme,
        ratio: onMenu(pair),
        required: pair.required,
      };
    }
    const { recipe } = SURFACES[pair.surface];
    const fallback = solid(recipes[recipe].fallback);
    if (fallback.a !== 1) {
      throw new Error(
        `Fallback ${recipes[recipe].fallback} of ${recipe} (${theme} theme) must be opaque`,
      );
    }
    const ratio = contrastOn(pair, paint(pair.on ?? [], fallback));
    return { pair: `${pair.name} (no blur)`, theme, ratio, required: pair.required };
  });

  return [...withBlur, ...withoutBlur];
}

/**
 * Contrast of every pair of design.md § 5 in every given theme, each at its worst case, through the
 * surface stack the recipes in `surfacesCss` declare, with and without backdrop-filter. Each theme is
 * a complete token set on its own: nothing is inherited from another theme.
 */
export function measureTokens(
  themes: readonly ThemeStylesheet[],
  surfacesCss: string,
): Measurement[] {
  const recipes = readRecipes(surfacesCss);

  return themes.flatMap(({ id, css }) => measureTheme(id, parseThemeTokens(css, id), recipes));
}

/** The measurements that fall below their required ratio. */
export function auditTokens(
  themes: readonly ThemeStylesheet[],
  surfacesCss: string,
): Measurement[] {
  return measureTokens(themes, surfacesCss).filter((m) => m.ratio < m.required);
}
