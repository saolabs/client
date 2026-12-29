import type { HelperInterface } from '../contracts/HelperInterface.js';
import type { RouterInterface } from '../contracts/RouterInterface.js';
import type { ApplicationInterface } from '../contracts/ApplicationInterface.js';
import { app } from './app.js';

/**
 * The names a `.sao` view calls bare (`href('web.todos')`), for `.ts` files: `import { href } from '@saolabs/client'`.
 * Each call reads the running application, so importing them before boot is safe.
 * saola-compiler (`src/expr/shortcuts.rs`) turns the same names into `App.*` inside a view: keep both lists equal.
 */
const App = () => app<ApplicationInterface>();

/** `App.Router.href`: URL of a named route. */
export const href: RouterInterface['href'] = (...args) => App().Router.href(...args);
/** `App.Router.go`: go to a named route. */
export const go: RouterInterface['go'] = (...args) => App().Router.go(...args);
/** `App.Helper.text`: translated text. */
export const text: HelperInterface['text'] = (...args) => App().Helper.text(...args);
/** `App.Helper.trans`: translated text. */
export const trans: HelperInterface['trans'] = (...args) => App().Helper.trans(...args);
