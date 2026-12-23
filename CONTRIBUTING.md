# Contributing

Ideas, problem reports and code are all welcome. You don't need to write code to help: telling me where a question was confusing is useful.

## Report a problem or suggest an idea

Open an [issue](https://github.com/amirelion/humanagentcollab/issues/new/choose). Please leave out anything private from your screenshots and decisions, because issues are public.

## Change the code

For anything bigger than a small fix, open an issue first so we can agree on the idea.

1. Fork the repository and make your change.
2. Check it:

   ```bash
   claude plugin validate .
   ```

   ```bash
   claude plugin test .
   ```

   Loading the mod writes Claude Code's typings to `.claude-plugin/types/`. With those in place, check the types too:

   ```bash
   npx -p typescript@5.9 tsc -p .
   ```

3. To try it in a real session, start Claude Code with your copy:

   ```bash
   claude --plugin-dir .
   ```

4. Open a pull request that says what changes for the person using it. The same checks run automatically.

Add a test for each behavior you change. A mod runs with the user's own permissions, so pull requests that read files, run commands or contact a server need a clear reason.

## Add a control

1. Write a file in `hooks/controls/` that exports a `Control` (see `hooks/controls/types.ts`).
2. List it in `hooks/controls/index.ts`.
3. Give its `kind` a data shape in `SHAPES` in `hooks/model.ts`.

If you change `hooks/model.ts`, rebuild the Antigravity plugin too, which uses the same code: see [its README](antigravity/README.md#rebuild-from-source-for-contributors). A question both versions must read the same way belongs in `tests/cases.ts`, which tests both.

## Releases

Raise `version` in `.claude-plugin/plugin.json` and add a line to `CHANGELOG.md`. Without a new version number, people keep the copy they have. Then tag the release with `claude plugin tag .` and push the tag.

To redraw the example images after changing how cards look, see the top of `docs/images/make-images.ts`.
