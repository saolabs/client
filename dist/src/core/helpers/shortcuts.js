import { app } from './app.js';
/**
 * The names a `.sao` view calls bare (`href('web.todos')`), for `.ts` files: `import { href } from '@saolabs/client'`.
 * Each call reads the running application, so importing them before boot is safe.
 * saola-compiler (`src/expr/shortcuts.rs`) turns the same names into `App.*` inside a view: keep both lists equal.
 */
const App = () => app();
/** `App.Router.href`: URL of a named route. */
export const href = (...args) => App().Router.href(...args);
/** `App.Router.go`: go to a named route. */
export const go = (...args) => App().Router.go(...args);
/** `App.Helper.text`: translated text. */
export const text = (...args) => App().Helper.text(...args);
/** `App.Helper.trans`: translated text. */
export const trans = (...args) => App().Helper.trans(...args);
//# sourceMappingURL=shortcuts.js.map