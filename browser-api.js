// Tiny cross-browser shim: Firefox exposes `browser` (promise-based),
// Chrome/Brave expose `chrome` (also promise-based when no callback is passed,
// since Chrome 95+). This lets the rest of the code just call `ext.*` uniformly.
const ext = globalThis.browser || globalThis.chrome;
