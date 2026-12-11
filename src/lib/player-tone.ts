/** Colours for the surfaces drawn over a video, following the app theme. */
export type PlayerTone = {
  /** Whether the surfaces are light with dark icons. */
  light: boolean;
  surface: string;
  fg: string;
  muted: string;
  dim: string;
  track: string;
};

/** Below this much background, dark icons would vanish into a dark scene. */
const LIGHT_FROM = 0.3;

/**
 * `backdrop` is the "Background behind icons" setting, 0 to 1. Leave it out for panels
 * that always need a solid surface.
 */
export function playerTone(darkTheme: boolean, backdrop?: number): PlayerTone {
  if (!darkTheme && (backdrop === undefined || backdrop >= LIGHT_FROM)) {
    const alpha = backdrop === undefined ? 0.95 : Math.round((0.45 + backdrop * 0.55) * 100) / 100;
    return { light: true, surface: `rgba(255,255,255,${alpha})`, fg: '#262626', muted: '#686868', dim: '#26262666', track: '#26262640' };
  }
  const alpha = backdrop === undefined ? 0.92 : backdrop;
  return { light: false, surface: `rgba(28,28,30,${alpha})`, fg: '#ffffff', muted: '#ffffffb3', dim: '#ffffff73', track: '#ffffff55' };
}
