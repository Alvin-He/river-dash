# Placeholder module

`PlaceholderModule.tsx` is a small `ModuleFrame` wrapper for temporary content
and explanatory fallbacks. It accepts a title, message, and optional affected
neighbor highlight. The dashboard currently uses it when a requested
operational panel is unavailable for the active role or provider, such as the
simulator in Live mode or to viewers.

`index.ts` re-exports the component; `PlaceholderModule.module.css` supplies
its minimal content styling. Use the real feature folder for a registered
dashboard feature rather than treating this component as a feature module
template. See the [module developer guide](../../../../../../docs/MODULE_DEVELOPER_GUIDE.md).
