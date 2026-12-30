---
name: web-artifacts-builder
description: "Build elaborate, multi-component local HTML web apps with React, TypeScript, Vite, Tailwind CSS and shadcn/ui. Use for interactive apps needing state, routing or rich components — not simple single-file HTML/JSX snippets. Includes cross-platform Node scripts to scaffold a project and bundle it into one self-contained HTML file for delivery in DSH."
license: Complete terms in LICENSE.txt
---

# Web Artifacts Builder (DSH adaptation)

> **DSH runtime note.** This skill was adapted from Anthropic's public skills repository. The upstream bash scripts and claude.ai artifact hosting do not apply here; use the Node scripts listed below and deliver a local HTML file with DSH's `present` tool. Run shell commands with `pwsh` on Windows. Check that `node` and `pnpm` are available before starting; do not claim the scripts ran unless they actually did.

Build elaborate, interactive frontend artifacts as a local, self-contained HTML file. Follow these steps:

1. Initialize the project with `scripts/init-artifact.mjs`
2. Develop the app by editing the generated source
3. Bundle everything into a single `bundle.html` with `scripts/bundle-artifact.mjs`
4. Deliver `bundle.html` to the user with the `present` tool (or point them to the file)
5. Optionally test the page in a browser

**Stack**: React 18 + TypeScript + Vite 5 + Tailwind CSS 3 + shadcn/ui, bundled into one file with `html-inline`.

## Design & Style Guidelines

VERY IMPORTANT: To avoid what is often referred to as "AI slop", avoid excessive centered layouts, purple gradients, uniform rounded corners, and Inter font. Make design decisions that fit the artifact's subject and audience; use a deliberate palette, typography hierarchy and spacing.

## Quick Start

### Step 1: Initialize the project

From your workspace, run the bundled initializer and pass a project name:

```powershell
node "<path-to-this-skill>/scripts/init-artifact.mjs" my-artifact
cd my-artifact
```

The script checks Node.js 18+, creates the Vite/React/TypeScript project, installs Tailwind and the bundled shadcn/ui components, and runs `pnpm install`. For pnpm 10/11 it also writes `pnpm-workspace.yaml` so the `esbuild` install script is allowed (without this pnpm blocks esbuild and Vite cannot run).

The generated project includes:
- React 18 + TypeScript + Vite 5
- Tailwind CSS with shadcn/ui CSS variables and `tailwindcss-animate`
- `@/` path aliases
- 40+ shadcn/ui components under `src/components/ui`, plus `src/lib/utils.ts` and hooks
- A minimal `src/App.tsx` you should replace with the real app

**Requirements**: Node.js 18+, `pnpm` on PATH, and network access for npm packages. The source includes upstream `init-artifact.sh` / `bundle-artifact.sh` for reference, but the `.mjs` scripts are the supported DSH path on Windows, macOS and Linux.

### Step 2: Develop the artifact

Edit files under `src/`. Keep routes, state and data inside the app; avoid depending on a dev server at runtime because the final artifact will be a single HTML file opened directly.

### Step 3: Bundle to a single HTML file

From the project directory:

```powershell
node "<path-to-this-skill>/scripts/bundle-artifact.mjs"
```

This installs `html-inline`, runs `vite build` with assets inlined, removes the external module script tag, and writes `bundle.html` next to `package.json`. It fails loudly if external `<script src=...>` or stylesheet links remain.

**Notes**:
- Import images and fonts from `src/` so Vite can inline them. Files in `public/` referenced by absolute URL are copied but not inlined.
- `bundle.html` can be large; that is expected for a self-contained app. Do not paste the whole file into chat — deliver it as a file.
- If bundling fails, read the error; do not present a broken or half-built HTML file as complete.

### Step 4: Deliver the artifact

Call DSH's `present` tool with the absolute path of `bundle.html` so the user gets a file card and can open it. In your final message include a short summary of what the app does and how to use it.

### Step 5: Testing/visualizing (optional)

Only test upfront when the user asks for it or the app is complex. When testing, use DSH tools to open the built page in a browser or run a Playwright test if Playwright is available. After delivering, fix issues the user reports. Do not claim browser testing happened unless you actually ran it.

## Reference

- **shadcn/ui components**: https://ui.shadcn.com/docs/components
- **Upstream project**: https://github.com/anthropics/skills/tree/main/skills/web-artifacts-builder
