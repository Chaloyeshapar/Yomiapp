import { prefsStore, setPrefs, type Prefs } from './store';
import { uiConfig } from './ui-config';

export type Layout = 'list' | 'grid';

export const layoutAreas = [
  ['home', 'Home'],
  ['folder', 'Inside folders'],
  ['search', 'Search results'],
  ['r2', 'R2 storage'],
  ['webdav', 'WebDAV folders'],
  ['network', 'Network tab'],
  ['downloads', 'Downloads'],
  ['playlists', 'Playlists'],
  ['history', 'Watch history'],
] as const;

export type LayoutArea = (typeof layoutAreas)[number][0];

export const layoutOf = (prefs: Pick<Prefs, 'grid' | 'layouts'>, area: LayoutArea): Layout => {
  const chosen = prefs.layouts[area];
  return chosen === 'grid' || chosen === 'list' ? chosen : prefs.grid ? 'grid' : 'list';
};

export const gridColumns = (layout: Layout, width: number) =>
  layout === 'grid' ? Math.max(2, Math.floor(width / uiConfig.gridMinColumnWidth)) : 1;

export const setLayout = (area: LayoutArea, layout: Layout) =>
  setPrefs({ layouts: { ...prefsStore.get().layouts, [area]: layout } });

export const setAllLayouts = (layout: Layout) => setPrefs({ grid: layout === 'grid', layouts: {} });
