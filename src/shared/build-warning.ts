/** Reports an optional data set the build leaves out; GitHub shows it on the run. */
export function warnBuildingWithout(what: string, error: unknown): void {
  const reason = error instanceof Error ? error.message : String(error);
  console.warn(
    (process.env.GITHUB_ACTIONS ? "::warning::" : "[data] ") +
      `Building without ${what}: ` +
      reason.replace(/\s+/g, " "),
  );
}
