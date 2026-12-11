/**
 * Central JS-only UI, layout, and safety configuration.
 * Because these live purely in JS, every value here can be tuned or toggled
 * via an EAS OTA update (`eas update`) without requiring a new native build.
 */
export const uiConfig = {
  // Layout & density
  gridMinColumnWidth: 176,
  tabBarHeight: 62,
  tabBarMaxWidth: 440,
  headerIconSize: 19,
  listBottomPadding: 168,

  // List & image smoothness
  listInitialNumToRender: 10,
  listMaxToRenderPerBatch: 6,
  listWindowSize: 5,
  listBatchingPeriodMs: 50,
  thumbnailTransitionMs: 150,

  // OTA safety switches (flip in an OTA update if any device hits an issue)
  enableMotionAnimations: true,
  enableNativeVideoInspect: true,
  enableNativeGlassBlur: true,
  showFloatingResumeFab: true,
} as const;
