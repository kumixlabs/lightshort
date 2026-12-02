## Summary

<!-- Briefly describe what this PR changes and why. -->

## Type of change

<!-- Check the relevant item(s). -->

- [ ] Bug fix (non-breaking)
- [ ] New feature (non-breaking)
- [ ] Breaking change (fix or feature that would cause existing behavior to change)
- [ ] Documentation
- [ ] Refactor / chore

## Checklist

- [ ] Lint passes (`bun run lint`)
- [ ] Type-check passes (`bun run types:check`)
- [ ] Unit tests pass (`bun test` and `cargo test --locked` in `src-tauri/`)
- [ ] Frontend build succeeds (`bun run build`)
- [ ] Rust format, check, and clippy pass (`cargo fmt --check`, `cargo check --locked`, and `cargo clippy --locked --all-targets -- -D warnings` in `src-tauri/`)
- [ ] Commit messages follow conventional commits
- [ ] Documentation updated (README / AGENTS.md, if needed)
- [ ] Version bumped in `package.json` + `src-tauri/tauri.conf.json` + `src-tauri/Cargo.toml` (if user-facing — keep all three in sync)

## Related issues

<!-- e.g. "Fixes #123", "Closes #456", or "N/A". -->

## Notes for reviewers

<!-- Anything reviewers should pay extra attention to, edge cases, or how you tested (especially on Windows). -->
