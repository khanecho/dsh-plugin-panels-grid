# Contributing

Thanks for taking a look. This is a small plugin, so the process is small too.

## Before you start

- **Bug reports** are most useful with: your DeepSeek Harness version
  (`dsh --version`), your browser, what you expected the sidebar to look like, and
  what it looked like instead. If the layout itself is odd, mention whether the
  panel you expected is sitting in the tray (the inbox button with the count badge)
  instead of the grid.
- **Feature ideas** are welcome, but this plugin deliberately stays narrow: it
  arranges the existing panel buttons, it does not add panels, panels' contents or
  a second sidebar.
- Read [`AGENTS.md`](AGENTS.md) first — it lists the invariants the tests pin, and
  a change that breaks one of them will fail CI.

## Development setup

```sh
git clone git@github.com:khanecho/dsh-plugin-panels-grid.git
cd dsh-plugin-panels-grid
npm install                                  # react + react-dom, for the tests
dsh plugin --profile web add link:$PWD        # live link into your profile
```

`link:` keeps your profile pointed at the working copy: edits to `lib/client.js`
apply after a page reload, edits to `lib/index.js` after a host restart.

## Checks to run before opening a pull request

```sh
npm run check     # syntax of both halves
npm test          # 31 unit/host tests
```

If you touched anything the user can see, also run the live check against a
running Web UI — it is the only thing that verifies the parts SSR cannot reach
(hidden native rows, the space the workspace list gains, drag & drop, the
settings dialog, the console):

```sh
DSH_VERIFY_URL="http://127.0.0.1:3080/?token=…" npm run verify:browser
```

## What a good change looks like

- **Small and single-purpose.** One behaviour per pull request; a refactor and a
  fix in the same diff is hard to review.
- **No new dependencies.** The host half must keep importing `node:*` only, and
  the client half only the shell's baseline modules (`react`, `react-dom`). A test
  fails otherwise, and there is a reason: a `link:`-installed plugin resolves its
  imports from its own ancestor directories, where the Harness `node_modules` is
  not present.
- **Theme tokens, not colours.** Use `--dsw-alias-*` (and `--pg-*` for the
  plugin's own variables) so both themes keep working.
- **Tests with the behaviour.** The existing suites show how: the client half runs
  under real React with an SSR render, a stand-in React with persistent `useState`
  drives the drag & drop path, and the browser check asserts the live DOM.
- **Docs in both languages.** `README.md` and `README.ru.md` are a pair; update
  both. Add a `CHANGELOG.md` entry under `## [Unreleased]`.

## Reporting a compatibility break

If a Harness update changes the sidebar shell's markup, the symptom is specific:
the native panel rows reappear next to the grid instead of being hidden. The
plugin keeps working — the structural CSS rules in `lib/client.js` simply stop
matching. A useful report includes the `nav` element's children as your browser
sees them (`[...document.querySelector('nav').children].map(n => n.tagName + '.' + n.className)`).

## License

By contributing you agree that your work is licensed under the [MIT License](LICENSE).
