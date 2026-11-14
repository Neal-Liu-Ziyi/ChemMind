# ChemMind identity

The product display name is **ChemMind**. Use the corrected C/M molecular mark
from the approved second logo revision. The platform subtitle is “AI Chemistry
Research” / “AI 化学研究”.

## Assets and surfaces

- `apps/web/src/v2/assets/chemmind-mark.svg`: approved mark on transparency.
- `chemmind-mark-dark.svg`: light outer C for the dark login/navigation surface.
- `chemmind-favicon.svg`, `chemmind-favicon-32.png`, `chemmind-mark-180.png`:
  browser and home-screen icons with a white backing.
- `apps/web/public/brand/`: corresponding assets for the original `/v1/` entry.
- The SVG containers embed the approved PNG artwork; they are not traced vectors.
- Old asset filenames retain the current artwork for compatibility with cached clients.

Updated surfaces include both web entry points, login, navigation, loading and
empty states, conversation assistant names, approval/status messages, model
identity prompts, MCP server/client/OAuth metadata and configuration examples,
Excel comment authors and workbook creator metadata, public-fetch user agents,
the controlled search instance, starter fixture labels and startup messages.

## Compatibility boundaries

Retain existing package scopes, schema/version identifiers, database names,
environment variable names, password salt, session cookies, local-storage keys,
Keychain service/account names, Python environment/model paths and executable
filenames. These are operational identifiers, not product display names.
Renaming them without a dedicated migration would invalidate stored credentials,
preferences or research provenance. Do not rewrite historical user messages,
source documents, exported artifacts or immutable research records.

MCP now announces `chemmind` and lists `chemmind://project/...` resources. Reading
old `autoresearch://project/...` resources remains supported. The loopback guard
rejects both old and new platform server names. Procurement robots checks retain
the old agent restrictions as well as checking the new ChemMind name.

## Validation and rollout

This change targets the local `http://localhost:4173` service. The public domain
and remote deployment are outside this rollout. Build with `npm run build:web`
and restart the local API after checking task queues. Frontend asset hashes
change on rebuild so refreshed pages load the new identity.

Checked: production web build, English/Chinese login, desktop/mobile layout,
workspace branding with isolated API fixtures, the live local login and `/v1/`
assets, MCP stdio discovery/calls, procurement restrictions, XLSX export and
research workflow regressions. Interactive computer-use access was unavailable;
page rendering was checked through the automated browser harness instead.
