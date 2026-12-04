// Resolve source .js specifiers to TypeScript for Node's pinned transform-types
// runner. This opt-in dev path avoids tsx/esbuild's native loader on macOS.
/** @param {string} specifier
 * @param {object} context
 * @param {(specifier: string, context: object) => Promise<unknown>} nextResolve */
export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !('code' in error) ||
      error.code !== 'ERR_MODULE_NOT_FOUND' ||
      !specifier.startsWith('.') ||
      !specifier.endsWith('.js')
    )
      throw error;
    return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
  }
}
