# Livora layouts

| Look | Where it lives | Status |
|------|----------------|--------|
| **v1** (navy and coral, Bricolage Grotesque + Figtree) | This folder (`layouts/v1/`) and commit `4443efe` on `main` | Backup |
| **v2** (grey and white, a colour per cost, Schibsted Grotesk + Atkinson Hyperlegible Next) | `src/` | Live |

## Going back to v1

The v1 files here are exact copies of the files that v2 changed. To switch back:

```sh
cp layouts/v1/index.html index.html
cp layouts/v1/src/*.tsx layouts/v1/src/*.ts layouts/v1/src/*.css src/
rm src/ui.tsx
```

Then set `"version"` in `package.json` back to `0.1.0`, run `npm test` and `npm run build`, and commit.

Only the layout files are kept here. The data, the calculations (`calc.ts`, `buy.ts`,
`fx.ts`, `share.ts`) and the data scripts are shared by both looks. If they changed after
v2 came out, check that the v1 files still compile with them.

You can also see v1 as it was at any time on GitHub: open commit `4443efe` and choose
"Browse files".
