// Single source of truth for the app version (mirrors package.json).
export const APP_VERSION = "1.0.0";

// The all-time champion title is only earned from this release onwards.
// Weekly winners before this date remain in the Hall of Fame, but they do
// NOT count towards the all-time champion (forward-looking from v1.0 on).
export const ALLTIME_SINCE = new Date("2026-12-23T00:00:00");