/**
 * The running release, baked in at build time by next.config.ts.
 * Shown in Settings so a reported problem can be matched to a GitHub Release.
 */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";
export const APP_COMMIT = process.env.NEXT_PUBLIC_APP_COMMIT ?? "";

/** e.g. "BetterYou v1.1.0 · 49f6eb1" (the commit only when known). */
export const APP_VERSION_LABEL = `BetterYou v${APP_VERSION}${APP_COMMIT ? ` · ${APP_COMMIT}` : ""}`;
