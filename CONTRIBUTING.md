# Contributing to KillerMaxCLI

Thanks for helping improve MAX!

## Development

- Install Node.js 24+ and npm. Windows x64 and Microsoft Edge are the tested Desktop platform.
- Run `npm ci`, `npm --prefix desktop ci`, `npm run build` and `npm test` from the repository root.
- Build the Desktop interface with `npm run build`. Use `npm run test:release`, `npm run test:studio-ux` and `npm run test:studio-engine` when changing the interface, setup, runtime or scene editor.
- Tests use isolated workspaces and simulated CLI providers. Do not send real model requests or include credentials in a test.
- For optional browser test evidence set `KM_QA_DIR`, `KM_AUDIT_DIR`, or `KM_STUDIO_EVIDENCE` to an appropriate temporary directory.

## Style and localization

Use English for technical comments, documentation, identifiers, commit messages and issue descriptions. Keep Russian and other translated strings in user-facing interface text, language dictionaries, and the tests that verify that text. Do not translate user content or silently change its meaning.

Keep changes focused. Add tests for regressions and describe how you verified the public entry point. Do not commit generated distributions, dependency directories, private `.killermax` or `.agents` state, local credentials, or personal session data.

All contributions to the original project are licensed under the [MIT License](LICENSE). Third-party dependencies and bundled assets retain their respective licenses and notices.
