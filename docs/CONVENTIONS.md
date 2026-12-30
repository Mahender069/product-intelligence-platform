# Conventions

- TypeScript strict. No `any` without a reason in a comment. Validate at every boundary with Zod.
- Files `kebab-case.ts`, types `PascalCase`, functions `camelCase`, DB `snake_case`.
- Python: type hints, ruff, pydantic models.
- Functions small and explicit. Inject clients (db, llm, ml, clock) so they can be faked.
- Use the `clock` dependency, never `new Date()` in core logic.
- Comments explain why, not what.
- Magic numbers go in config.
- New dependency: check it is maintained and needed, then note why in the commit.
- Branch per phase, small commits, no force push to main.
