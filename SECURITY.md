# Security Policy

## Supported Versions

| Version | Supported |
|---------|-----------|
| 0.54.x  | ✅ Current |
| < 0.54  | ❌ Not supported. Upgrade to the latest release. |

## Reporting a Vulnerability

If you discover a security vulnerability in DocGuard, please report it responsibly:

1. **Do NOT** open a public GitHub issue for security vulnerabilities
2. **Report via** [GitHub Security Advisories](https://github.com/raccioly/docguard/security/advisories/new) (private, preferred)
3. Include:
   - Description of the vulnerability
   - Steps to reproduce
   - Potential impact
   - Suggested fix (if any)

We will acknowledge your report within 48 hours. We will then give you a timeline for a fix.

## Security Model

DocGuard is a **local CLI tool** with a minimal attack surface:

- **One exact-pinned, vetted dependency** (`@babel/parser`, loaded optionally with a regex fallback). This keeps the supply-chain surface small.
- **No network requests in the core.** Analysis runs offline. Two commands can reach the network, and only when you run them. `docguard upgrade` reads the latest version from `registry.npmjs.org`. `docguard upgrade --pr` uses your own `gh` login. See [PRIVACY.md](./PRIVACY.md).
- **No authentication.** There are no credentials to compromise. The optional HTTP MCP server accepts an `--api-key` that you set.
- **No remote data storage.** DocGuard keeps no data off your machine. Local state goes in `.docguard/` (caches, score history, fix memory). Committed state files (the spec registry, baseline and anchor lock) sit at the repository root. After `docguard upgrade --consolidate-state` they sit in `.docguard/`.
- **Read-mostly.** Most commands only read files. `init`, `generate`, `fix --write`, `sync`, `upgrade --write` and `specs --write` write files.
- **Write confinement.** Every write goes through `safeWrite()`. It refuses a write that resolves outside the project root. It follows a symlink inside the project only when the real target stays inside the root. It refuses a dangling symlink and a symlink that points outside the root.
- **HTTP MCP host check.** `docguard mcp --transport http` binds to loopback by default. It will not start on another address without an `--api-key`. It answers `403` when the `Host` header is not allowed. Set the allowed names with `--allowed-hosts` or `DOCGUARD_ALLOWED_HOSTS`. The tools are read only and stay inside the served project roots (`--root`).

For more detail, see [docs-canonical/SECURITY.md](./docs-canonical/SECURITY.md).

## Best Practices for Users

- Keep Node.js updated (DocGuard requires ≥ 18)
- Review generated git hooks before you enable them (`docguard init --with hooks`)
- Review generated documentation before you commit it
