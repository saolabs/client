# Saola Client v1.23.0

- **`App.Storage` keeps its values after a reload.** On the web it was the in-memory store of `App.Store`; it now writes to `localStorage`, as it already lasts on iOS and Android. TTL is in seconds, and tabs of the same site see each other's writes. When the browser blocks site data or the disk is full, values stay in memory for the page and `set()` returns `false`. What you put in `App.Storage` is no longer readable through `App.Store`. Never store tokens in it.
- **`App.Logger` exists on the web** (it was `undefined`, although its type was declared). A project may register its own through `config.services`.
- Types: `App.Event` (declared as `App.Events` by mistake), and `back()`, `forward()`, `current()`, `addNavigationGuard()` of `App.Router`.

# Saola Client v1.22.1

- **Fix:** state set in `mounted()` is kept when the client builds the view. The `@state` defaults were committed after `mounted()`, so a page reached by navigation, its layout and its components lost what the hook had just set, while a page drawn by the server kept it. Setting it again in `started()` is no longer needed. `mount()` of `@saolabs/client/testing` follows the same order.
- **Fix:** what a view writes inside a component tag (`@children`, `@slot`) follows new data in a `@foreach` row that keeps its key. Such a row went on showing the text of its first render.

# Saola Client v1.22.0

- **Fix:** `App.Http.post/put/patch/delete` ask for JSON (`Accept: application/json`) unless the caller sets `Accept`. Without it a route outside the `api` context answered a validation error with a redirect, `fetch` followed it, and the call looked successful. `get` is unchanged: a page that needs sign-in still follows the server's redirect.
- `App.Http.listen` (server-sent events, cookie or bearer) is declared in `HttpServiceInterface`, so `saola check` accepts it.
- Docs: code shared by every context is `resources/saola/_common`, imported as `@common/…` (`@saolabs/builder` 2.1).

# Saola Client v1.21.0

- **`import { href, go, text, trans } from '@saolabs/client'`** for `.ts` files: the same calls as `App.Router.href`, `App.Router.go`, `App.Helper.text` and `App.Helper.trans`. Each call reads the running application, so a module may import them before boot. In a `.sao` view of a Rust project they need no import (`saola-compiler` 0.0.22). On iOS, macOS and Android the import needs `saola-native` 0.4.14.
- **A page whose data cannot be loaded says so** instead of staying blank: no connection, page not found (404), no access (403) or a server error, with «Try again» and a way back. It tries again by itself when the connection returns.
- **Fix:** `App.Auth` requests (session and bearer) send `Accept-Language` with the language on screen. On a device set to English, an app in Vietnamese got its sign-in errors in English.

# Saola Client v1.20.0

- **`App.Auth.oauth(start, exchange, scheme, query)`** in Tauri apps, the call the native apps already have: the sign-in page opens in the person's own browser (Google refuses web views) and comes back through the app's URL scheme. The page gets a secret `state`; the exchange sends it with the ticket, so the server can refuse a ticket the app did not start. `App.Auth.canOauth` tells whether it works here; on the website keep a plain link. Needs `saola-tauri` 0.2.
- **Fix:** `App.Native.openUrl` opens the browser in a Tauri app (`saola-tauri` 0.2).

# Saola Client v1.19.0

- **`App.Http.upload(url, field, name, fields)`**: multipart upload of a file kept by `App.Native` (`pickFile`, `pickImage`, `capture`); same signature as on iOS and Android.
- **`App.Router.current()`**: `{ name, path, params, query }` of the open route, the shape the native runtimes return.
- **`App.Native`**: `info()` also returns `uuid`, `timezone` and `today`; `sleep(ms)` and `blob(name)` added.
- **Fix:** an `@useBlock` whose outlet sits inside a condition (`#if="drawer"`) is filled when the outlet appears; layout chains sharing a root are resumed and reused correctly when navigating between them.
- **Fix:** during hydration a route parameter no longer replaces a server object of the same name (`/ui/{group}` and the `group` object).

Validation: 807 of 807 tests pass (120 files), typecheck, build and packed-consumer export check.

# Saola Client v1.18.0

- **`App.Native`** (`NativeService`): the calls the native apps have (`App.Native.*`), on the web through browser APIs: notifications, files (IndexedDB), image picker and camera, audio record and play, speech, clipboard, share, links, contacts, location, biometrics, motion, vibration, torch, wake lock and status. Every call returns `{ ok, error, … }` and never throws; a browser without a feature answers `ok: false`. Views shared with native targets run unchanged on the web.
- **`App.Auth.restore()`, `signIn(username, password)`, `signOut()`**: the same names as on the native runtimes.
- **`App.Http.listen(url, show)`**: server-sent events over `fetch`, so the bearer token is sent. One stream per URL; returns a stop function; `cancelAll()` closes them.
- **`App.Router.navigate()` / `replace()` accept route names** as well as paths.
- **Fix (security): bearer sign-out now revokes the token.** The default logout endpoint of `BearerAuthClient` was `/api/auth/token`, so the server never revoked anything; it is now `/api/auth/logout`, matching `saola-kit`. An app that relies on another route should set `auth.options.endpoints.logout`.

Validation: 794 of 795 tests pass (115 files); `tests/compiled/admin-settings.test.ts` still fails as on `main`, unrelated. Checked in the browser on `saola-example` (dist build of the mobile context): device screens, files, camera viewfinder with a fake stream, login, live list updates and logout (`POST /api/auth/logout` 204).

# Saola Client v1.17.0

- **Page cache follows the signed-in user**: on an Auth `login` or `logout` (a different user id, not a profile update), `ViewManager.invalidateAuth()` clears the `PageCache`, and the page on screen is destroyed when it is left instead of being cached. Before, logging out and back in restored the page cached at logout (its data already cleared) without fetching, so the list came back empty — and a second user could be shown the first user's page.

Validation: 2 new tests; the rest of the suite as in 1.16.0 (`tests/compiled/admin-settings.test.ts` still fails as on `main`, unrelated). Checked in the browser on `saola-example`: logout → login as the same user and as another user each show that user's own list.

# Saola Client v1.16.0

- **`ElectronSafeStorage`**: inside an Electron app whose preload exposes `window.saolaSecureStorage` (`get`/`set`/`delete`), the bearer session persists through Electron's `safeStorage` (OS keychain encryption) and is picked up automatically, like `KeychainTokenStorage` under Tauri. A failing bridge keeps the session in memory for that run and logs one warning. Sample shell: `@saolabs/builder` `examples/electron-shell`. Exported from the package entry with the `SecureStorageBridge` type.

Validation: 3 new tests; the rest of the suite as in 1.15.0 (`tests/compiled/admin-settings.test.ts` still fails as on `main`, unrelated). TypeScript build and packed consumer export checks pass.

# Saola Client v1.15.0

Auth for dist and app builds, and `href()` across origins.

- **`App.Router.href()` across origins**: the router reads `origins` (`{ context: { url, hash? } }`) from the boot config. A dist build resolves links to the same context as relative paths and to other contexts / `api` as full URLs from `productionUrl` / `apiUrl`, so views never carry an origin. Boot config `origins` and `auth` now survive SSR bootstrap.
- **Bearer sessions with rotating refresh** (`BearerAuthClient`): a short-lived access token plus a refresh token spent on every use. The client rotates before expiry, adopts a concurrent rotation from another tab (409) by re-reading storage, and drops the session on a replayed or invalid refresh. Tokens persist as `{a, r, e}` JSON in a `TokenStorage`. `app.ts` turns it on when the boot config says `auth.mode: 'bearer'` and restores the session before the router starts. Pairs with `saola-kit` refresh tokens (`POST /auth/refresh`).
- **`refreshCookie`** (`BearerAuthConfig`, `auth.options.refreshCookie`): for an app on the API's own site, the refresh token stays in an HttpOnly cookie the server sets (header `x-saola-refresh: cookie`, `credentials: 'include'`); only the access token is in memory and a reload restores it from the cookie.
- **`KeychainTokenStorage`**: inside Tauri (`__TAURI_INTERNALS__`) the tokens live in the OS keychain through the `secure_get` / `secure_set` / `secure_delete` commands; a keychain failure keeps the session in memory for that run and logs one warning. Browsers keep memory only unless `auth.options.storage` is given. Exported from the package entry.
- **`AuthTabSync`** (cookie web pages): a logout or expired session in another tab is noticed on focus, on a 401/419 from `HttpService`, and when page data says the user is gone, so the tab no longer fails silently on back/forward or the next link. Throttled; `shared('authSync') === false` turns it off. `AuthService` gains `reportUnauthorized()`, and `beforeRequest()` may return a promise to await.

Validation: tests for origins, rotation, replay, keychain and tab sync; `tests/compiled/admin-settings.test.ts` still fails as on `main` (unrelated).

# Saola Client v1.14.0

Views no longer have to import the runtime or extend its classes.

- **View descriptors** (`ViewDescriptor`, `isViewDescriptor`, `viewFactoryFromDescriptor`): a module can export a plain object `{ path, type?, config?, setup({ App, view, data, systemData }) }` with no `import` from `@saolabs/client` and no `extends`. The runtime owns `View` and `ViewController`, builds a new View per call (same instance rules as compiled factories: own state, own view id, one controller class per view) and passes `App` at run time. `ViewManager.registerView`, `setViewRegistry` and a lazy `import()` that resolves to `{ default: descriptor }` all accept descriptors; factory functions keep working. A bundle built separately (a theme, a zip installed from the admin) cannot pull in a second copy of the runtime, so it needs neither `external` nor an import map. Pairs with `saola/compiler` 3.11 (`viewFormat: descriptor`) and `@saolabs/builder` 1.9.
- **Bundle `css`**: a bundle manifest may declare `css: string[]`. `loadBundles` merges them in bundle order (app, then theme) without duplicates and `applyBundleCss` appends one `<link rel="stylesheet">` each to `<head>` before `App.init`, so a theme overrides the app. A link the server already printed in the HTML is reused; a stylesheet that fails or takes more than 5 seconds does not block boot.
- `applyBundleCss`, `isViewDescriptor`, `viewFactoryFromDescriptor` and the `ViewDescriptor` type are exported from the package entry.

No behaviour change for views compiled by earlier compilers.

Validation: 757 of 758 client tests pass (107 files). `tests/compiled/admin-settings.test.ts` fails the same way on `main` without this release's changes (checked by stashing them), so it is not caused by this release. TypeScript build and packed consumer export checks pass. Browser gate in `saola/` (`test:e2e`) with this client: 76 passed, 7 skipped (the demo-theme suite, which needs the demo theme active); two theme suites (aurora `/ping`, demo `/abc`) exercise descriptor views through SSR hydration, SPA navigation and events.

# Saola Client v1.13.1

- `App.Router.href()` honors route-level domain overrides supplied by `saola/core` 2.13.1, including links to a module on a different host within the current context.
- Named route parameters and nested query values follow Laravel's URL encoding. A missing required parameter logs an error and returns an empty string, so `App.Router.go()` stops navigation.

Validation includes the shared PHP and Client regression cases, the TypeScript build, and packed consumer export checks.

# Saola Client v1.13.0

- `App.Router.href(name, params?, { absolute? })` builds URLs from route names across contexts with the same rule as `href()` in `saola/core` 2.13: full or unique short names, a relative path in the current context, an absolute URL on the right host otherwise. Unknown or ambiguous names log to the console and return `''`.
- `App.Router.go(name, params?)` navigates within the SPA in the current context and loads the page otherwise.
- The router reads `context`, `links`, `contexts` and `primary` from the boot config (`router`) and from `saola:view-context` changes. `HrefError` and `HrefOptions` are exported; `RouterInterface` gains `href` and `go`.
- `tests/routers/href-cases.test.ts` runs the cases shared with core (`core/tests/fixtures/href-cases.json`).

Validation: 738 client tests (105 files), TypeScript build, packed consumer export checks.

# Saola Client v1.12.0

- State changes batch in a microtask. Text bindings and structural regions update in the same flush, and long update chains across views yield to the browser.
- The event bus indexes multi-event subscriptions by event name. A `once` subscription is consumed before the callback runs, including during a recursive emit.
- Keyed lists keep identical literal whitespace in place during reordering and retain the existing row DOM and handlers.
- Navigation guards receive an `AbortSignal` as their fourth argument. Use it to cancel asynchronous work when a newer navigation supersedes the guard. Existing three-argument guards still work.

Validation: 717 client tests, TypeScript build, and packed consumer export checks.

# Saola Client v1.11.0

Page data now travels as `{data, view?, auth?}` only, with revisions in response headers (pairs with `saola/core` 2.12 and `saola/compiler` 3.9).

- Same-origin page requests send `X-Saola-Client: 2`. When `X-Saola-View-Revision` differs from the one the tab holds, `HttpService` fetches `GET /_saola/context/{context}` once per revision and dispatches the usual `saola:view-context` event; the Router then applies it or reloads as before.
- `X-Saola-Language-Revision` (`scope;vi=7`) makes the client install the missing catalogs through `APP_CONFIGS.i18n.dictionary`; without a dictionary URL it dispatches `saola:language-stale`.
- `extractAsyncData` recognises the envelope by `X-Saola-Envelope`; the previous in-body envelope (`viewContext`, `i18n`) from older servers is still understood.
- System variable `__site`: replaced as a whole on view-context changes, never taken from view data, readable outside views with `App.site(group?)` / `ViewManager.getSite()`. Shared data from the view context sits underneath view data.
- `mount(factory, data, systemData?)` in `@saolabs/client/testing` accepts system data such as `{ __site }`.

Validation: 712 client tests (103 test files); gehihi-app `test:ui` 294/294 and browser QA on 22 pages against this build.

# Saola Client v1.10.1

No runtime change; the published code is the same as 1.10.0. This release brings the package in line with `main`: the compiled-views test now follows the compiler's contract that `{{ fn() }}` in a template is a helper call (`App.Helper.fn`), even when the script declares a method of the same name.

Validation: 706/706 client tests (102 test files).

# Saola Client v1.10.0

`@foreach` list creation is now on par with React 18 on the 1,000-row benchmark.

- **Fused rows** (`FusedRow`, `ViewController.__fused`): for loop bodies that `saola/compiler` 3.8.0 fuses, each root element of a row is one object instead of one `Html` / `Output` / text object per node. The row is cloned from a template built once from the compiler's descriptor, dynamic holes are written by child-index path, one listener object serves every event of the row (modifiers supported), one state subscription serves all its bindings, and a row that re-runs with a new item is patched in place. Hydration claims the server DOM by walking template and DOM in parallel; a structural mismatch rebuilds only that row. The DOM is byte-identical to the regular path.
- `@foreach` row template cloning: the first new row of a loop is built normally and becomes a template; later rows `cloneNode` the whole subtree and their `Html` / `Output` / static text objects adopt the existing nodes, built before the row is attached. Only rows made of plain elements, static text and escaped `{{ }}` qualify (no components, `@if` blocks, nested loops, `@bind` or form controls, transitions, computed class names); anything else takes the normal path. `ViewController.rowCloning = false` turns it off. `Html` child factories run in their row scope without a wrapping closure.
- **Behaviour change:** client-created elements write `class` before other attributes, the order Blade emits. 1.9.0 wrote it after, so client-rendered DOM differed from server-rendered DOM in attribute order.
- A state setter called after its view was destroyed is now a no-op. An `async mounted()` that kept running after the user navigated away used to throw `Cannot read properties of undefined (reading 'value')` (present since at least 1.8.0).
- `bench/run.mjs` compiles with fused rows; `BENCH_FUSE=0` measures the regular path.

Benchmark (1,000-row table, Chrome, script ms, 1.9.0 → 1.10.0; React 18.3 / Vue 3.5 for reference): create 10.8 → 4.3 (4.3 / 3.2), append 1,000 12.1 → 6.4 (5.4 / 4.6), replace 2,000 39.3 → 14.8 (21.1 / 11.1), clear 2,000 10.4 → 5.0 (7.2 / 3.7), create 10,000 130 → 49 (130 / 34). No operation got slower.

Fused output needs this client: views compiled with `fuseRows` call `this.__fused`, which older clients do not have. `@saolabs/builder` 1.7.0 turns the option on only when the project's installed client is ≥ 1.10. Output from older compilers runs unchanged. Built `dist` is included in this release.

Validation: 706/706 client tests (102 test files), including fused-vs-regular DOM equality on real compiler output, events, teardown, hydration and SVG rows; admin views compile fused under strict TypeScript; TypeScript build. Starter browser gate 70/70 (SSR↔CSR parity, hydration, grid, emit, styles) run twice with local client 1.10.0 + builder 1.7.0 + compiler 3.8.0. gehihi-app browser pass with client 1.10.0 + builder 1.7.0 + compiler 3.8.0 (32 views fused): 46 web and admin pages, direct load and SPA navigation, no console errors and text / element / row counts identical to client 1.8.0 + builder 1.6.1 + compiler 3.6.1 on all 92 visits.

# Saola Client v1.9.0

Faster list creation and teardown, and `@foreach` rows are kept far more often.

- `__foreach` accepts the compiler's captured-state list (7th argument, `saola/compiler` 3.7.0) and compares only those states; output from older compilers keeps the previous "any other state" rule. `StateManager.revisionOf(keys)` is the new counter; quiet `updateRealState` writes now bump per-key versions too.
- **Behaviour change:** elements created on the client no longer carry the hydrate class `{viewId}-{id}`. That class exists to claim server-rendered DOM; nothing claims client-created elements, and one unique class per element was about a third of list creation time. Server-rendered elements keep it. Tooling that identifies compiler-owned elements by that class in client-rendered DOM (the SSR↔CSR parity gate does) must set `window.__SAOLA_CSR_HYDRATE_CLASS__ = true` before the app boots (`Html.csrHydrateClass`).
- Element registry keys live on the element instead of two `WeakMap`s; `Html` no longer allocates tracking `Set`s per element (stale attrs / classes / styles / props are derived from the previous config on update); static text allocates no closure or key array.
- Event listeners are no longer bound to an `AbortSignal`; a view removes its listeners explicitly on destroy. `elementEventHandlers` values are now `EventInvoker` records.
- `bench/profile.mjs` prints self time per function; `BENCH_ONLY=saola` runs one side of `bench/run.mjs`.

Benchmark (1,000-row table, Chrome, script ms, before → after; React 18.3 / Vue 3.5 for reference): create 18.8 → 9.2 (4.2 / 3.2), swap two rows after a selection 9.1 → 1.3 (4.8 / 1.1), replace 2,000 rows 69.5 → 36.0 (22.1 / 11.1), clear 2,000 rows 13.9 → 9.4 (7.6 / 3.7).

Pairs with `saola/compiler` 3.7.0. Built `dist` is included in this release.

Validation: 689 client tests (101 test files; one compiled-fixture test needs the starter on builder ≥ 1.6 when its compiler is 3.7), TypeScript build; gehihi-app browser pass over 46 web and admin pages (direct load and SPA navigation) identical to 1.8.0.

# Saola Client v1.8.0

`__foreach` honours the compiler's memo mode (`1` / `2`): a row whose item is
the same reference is kept when no other state, in-place mutation or parent data
changed since (`ViewController.foreachMemo = false` turns it off). Uses a single
root listener per `(element, event)` reading the current handler list so
re-renders no longer remove and re-add listeners; `@click.once` now fires once
for the life of the element. Reordering moves only out-of-place nodes, removing
a subtree detaches its root first, and hoisted static config objects (`__scN`)
are skipped when identical.

Pairs with `saola/compiler` 3.6.0. Built `dist` is included in this release.

Validation: 680 client tests (100 test files), TypeScript build and packed
native ESM/CJS/NodeNext export checks.

# Saola Client v1.7.1

Fixes a page restored from PageCache leaving the shared layout with the
previous page's `@extends` data (for example `side: false` of an editor page
hiding the side panel of the list page). A restored page does not re-render, so
the data it passed to `extendView()` is now kept and re-applied to its layout.
Data is still merged: keys a page omits keep the layout's current value, so pass
layout options explicitly.

Validation: 666 client tests (2 pre-existing compiled admin-settings failures
unrelated), TypeScript build.

# Saola Client v1.7.0

Adds client route middleware with project-owned aliases, groups, parameters,
async cancellation and SPA redirects. Declare middleware directly through
`defineBundle({middleware})`, or register it manually on the Router. Compiled
`@middleware(...)` page metadata is checked before setup, hydration and cache
restoration. Route policies precede page policies.

Use saola/core 2.9.0 for module `clientMiddleware()` declarations, compiler
3.5.0 for the `.sao` directive and builder 1.5.0 for lazy-loader metadata.
Server authorization remains independent. See docs/CLIENT_MIDDLEWARE.md.

Validation: 665 client tests, TypeScript and packed ESM/CJS/NodeNext exports.

# Saola Client v1.6.0

Adds App.Auth and auth() with shared SSR state, guard-aware events and reactive computed dependencies. App.Auth.client provides same-origin session login/logout/refresh and Google/GitHub redirects using the Core Auth API. Includes CSRF rotation across existing HTTP/API instances, serialized auth mutations, stale-response protection and cleanup on application reset.

Pairs with saola/core 2.8.0 and saola/compiler 3.3.0. Applications can keep custom authentication and report confirmed changes through App.Auth. See docs/AUTH.md. Built dist is included in this release.

Validation: 647 client tests, TypeScript build and packaged native ESM/CJS/NodeNext export checks.

# Saola Client v1.5.2

Declares the language dictionaries the app holds (`X-Saola-Language`, kept in step on init, page-data refresh and language install) so a server on saola/core ≥ 2.7.1 stops re-sending them with every page. A page-data `i18n` without catalogs leaves the installed ones untouched.

Validation: TypeScript, 623 tests (new case in `language-catalog.test.ts`), build. Includes built dist in the GitHub tag used by consumer applications.

# Saola Client v1.5.1

Applies declared option selection after mounting and hydration so native selects retain the correct configured value. Updates compiled admin fixtures and input registry coverage.

Validation: TypeScript, 622 runtime/compiled tests, build and 12 packaged consumer tests passed. Includes built dist in the GitHub tag used by consumer applications.

# Saola Client v1.3.0

Adds scoped versioned DB language snapshots, text(), runtime load/changeLanguage with asynchronous guards and stale-request cancellation. Page-data refreshes the active catalog before rendering. Router.addNavigationGuard returns an independent disposer and restores history/hash URLs when Back is canceled.

Legacy trans()/choice()/__ and Laravel-style dictionary data remain supported. Compile new .sao __() calls with saola/compiler >=3.0 and prepare catalogs with saola/core >=2.4. This coordinated release is distributed by the GitHub v1.3.0 tag with built dist; npm publication is a separate operation and is not claimed here.

Validation: runtime TypeScript build, packed native ESM/CJS dynamic-import/NodeNext consumer, and the ecosystem client suite including actual admin SSR/hydration, language and form guards.
