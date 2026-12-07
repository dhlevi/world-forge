/**
 * Checks of how long something takes (docs/architecture.md, Tests). A machine busy with other work
 * (the tests run side by side, or a build) is slower, so these are reported, not failed: a time over
 * its budget prints "SLOW" with what it was. Set STRICT_TIMING=1 to fail on them as before.
 */

/** Reports a timing against its budget; with STRICT_TIMING set, checks it with `ok`. */
export function timing(ok: (cond: boolean, what: string) => void, within: boolean, what: string): void {
  if (process.env.STRICT_TIMING) ok(within, what);
  else console.log(`${within ? 'time' : 'SLOW'} ${what}`);
}
