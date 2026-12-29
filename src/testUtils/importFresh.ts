let freshImports = 0;

/**
 * Imports a new instance of a module, so the state it keeps at module level does not leak between tests.
 * vi.resetModules does not do this in browser mode. Mocks still apply to the imports of the new instance.
 */
export const importFresh = <T>(moduleUrl: URL): Promise<T> => {
  freshImports += 1;
  moduleUrl.searchParams.set('fresh', String(freshImports));
  return import(/* @vite-ignore */ moduleUrl.href);
};
