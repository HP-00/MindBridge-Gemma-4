/**
 * Runtime DEV-tools toggle, layered on top of __DEV__.
 *
 * Set to true to surface fixture-replay + jump-nav controls during
 * dev work; flip to false for demo walkthroughs. In Release builds
 * the upstream __DEV__ gate already strips these blocks via Babel
 * dead-code elimination, so this flag only matters in Debug builds.
 */
export const SHOW_DEV_TOOLS = false;
