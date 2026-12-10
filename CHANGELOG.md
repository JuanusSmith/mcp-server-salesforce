# Changelog

All notable changes to this fork are documented here.

## [1.3.2] - 2026-12-09

### Fixed
- **Salesforce CLI sign-in with newer sf versions**: sf 2.161 hides the access token in `sf org display --json`, so `Salesforce_CLI` sign-in failed. When the token is hidden, the server now gets it with `sf org auth show-access-token` for the same org. Older sf versions that still return the token skip the extra call.
- **Colored sf output**: when `FORCE_COLOR` is set (some terminals and tools such as OrgDeck set it), sf wraps its JSON in color codes and the server couldn't read it. sf now runs with color and auto-update turned off, and any color codes left are removed before parsing.
- **Windows: finding sf**: the lookup for `sf.cmd` used `require('fs')`, which isn't defined in this ES module, so it crashed before sf could run.
- **Windows: paths with spaces**: `C:\Program Files\sf\bin\sf.cmd` (or an `SF_CLI_PATH` with a space) split at the space when run through the shell. It's quoted now.
- **Reported server version**: the server told MCP clients it was version 1.1.0. It now reports the version in `package.json`.

### Added
- **`SALESFORCE_TARGET_ORG` environment variable**: pins a `Salesforce_CLI` server entry to one org by sf username or alias. It takes precedence over `SF_TARGET_ORG` and the `target-org` config. Values with characters that aren't safe for the shell are refused.

### Changed
- **Clearer sign-in errors**: an org whose sf login has expired now fails at sign-in with the `sf org login web --alias <org>` command to fix it, instead of "Connected" followed by "Session expired or invalid". When `sf org display` fails, the error includes sf's own reason, for example "No authorization information found for NoSuchOrg".
- **README and the built-in setup guide**: documented `SALESFORCE_TARGET_ORG` and fixed the Claude Code example, which used `SF_CLI` (not a connection type this server recognizes), and `SALESFORCE_ORG_ALIAS` (not read).

## [1.3.1] - 2026-07-20

### Added
- **`Access_Token` connection type**: Connect directly with a pre-issued Salesforce access token and instance URL (`SALESFORCE_ACCESS_TOKEN` / `SALESFORCE_INSTANCE_URL`), without needing username/password or OAuth client credentials. (cherry-picked from upstream)
- **`SALESFORCE_API_VERSION` environment variable**: Pin a specific Salesforce API version for any authentication method, avoiding failures on newer standard objects (e.g., `AccountPlan`) that require an API version newer than jsforce's default. (cherry-picked from upstream)

## [1.3.0] - 2026-07-19

### Added
- **Describe result caching**: `salesforce_describe_object` now caches results per object for 10 minutes, avoiding repeated live API calls for schema that rarely changes mid-session.
- **`forceRefresh` parameter**: Optionally bypass the cache and fetch current metadata directly from Salesforce — useful right after adding or changing a field.
- **`fields` parameter**: Optionally return only specific fields instead of the full object schema, significantly reducing response size for large objects (e.g., Account, Opportunity) when only a few fields are needed.

### Changed
- `salesforce_describe_object` responses now indicate whether the result came from cache or was freshly fetched.
- When a `fields` filter is used, the response also reports any requested field names that weren't found on the object.

## [1.2.0] and earlier
See git history for changes prior to this changelog's introduction.
