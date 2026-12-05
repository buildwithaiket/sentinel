# SENTINEL

**Internal project workspace.**

SENTINEL is a privately maintained geospatial intelligence and situational-awareness application built around an interactive 3D globe. It brings together live and periodically refreshed public data sources so the operator can inspect activity, locations, infrastructure, environmental events, and other world signals in one interface.

This README is an internal orientation note for project maintenance. It is not a public landing page, contribution guide, product announcement, or community support page.

## Project direction

- Maintain the application exclusively on the `main` branch.
- Do not merge inherited feature branches or accept community pull requests.
- Implement required features directly in the project under our own direction.
- Keep the codebase understandable and maintainable before expanding scope.
- Treat data quality, source attribution, operational safety, and clear uncertainty indicators as core requirements.

## Current technical foundation

- **Frontend:** Vue 3, Pinia, Vite
- **Globe and geospatial rendering:** CesiumJS
- **Runtime:** Node.js (see the `engines` field in `package.json`)
- **Localization:** Vue I18n
- **Backend capabilities:** Node-based data providers, standalone services, and an MCP server
- **Testing and quality:** repository scripts for unit tests, QA checks, formatting, and import/package boundaries

The application is organized primarily across:

- `src/` — frontend application, data access, UI, and rendering
- `server/` — backend providers, standalone services, and MCP integration
- `public/` — static public assets
- `config/` — application configuration
- `scripts/` — development, build, test, and maintenance utilities
- `tools/` — supporting project tools

This is a high-level map only. Detailed architecture notes will be written after the codebase has been inspected and the current project structure has been deliberately documented.

## Local development

Use the Node.js version required by `package.json`. Install dependencies with the package manager corresponding to the committed lockfile.

Common commands:

```bash
npm run dev
npm run build
npm test
npm run format:check
npm run check:boundaries
```

Additional scripts are listed in `package.json`. Some checks and providers may require environment variables or external data-service credentials. Use `.env.example` as the configuration reference and never commit real secrets.

## Repository rules

- `main` is the only working branch.
- Make focused changes and verify them before moving to the next task.
- Do not introduce new documentation files until the internal documentation plan is agreed.
- Do not reintroduce public contribution templates, community PR automation, or inherited promotional material.
- Preserve upstream attribution, license terms, and third-party notices.

## Legal and third-party material

SENTINEL is derived from an existing project. The repository's `LICENSE` and `THIRD_PARTY_NOTICES.md` are retained and must remain intact. Changes to branding or project direction do not remove upstream copyright, attribution, or license obligations.
