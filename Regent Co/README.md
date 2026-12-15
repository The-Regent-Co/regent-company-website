# Regent Co

Everything made in the "Regent collection web" project, kept in one folder and separate from the
DVLCI pages and the live site files at the repo root. Nothing in here changes the website: no page
links to these files.

## What is in this folder

| Folder | What it holds |
| --- | --- |
| `redesign-screenshots/` | Before and after shots of the home page for the redesign (PR 3, merged 11 Dec) |
| `unslop/` | Before and after shots for the Unslop polish (PR 4) |
| `tech-showcase/` | Technology page, live home console and facelift shots, plus the Lighthouse before/after table (PR 5) |
| `liquid-glass/` | `liquid-glass.js` (WebGL2 glass refraction), a how-to guide, and screenshots of the hero and rising footer (PR 5) |
| `verify-scripts/` | The 32 journey tests, the Lighthouse runner, the preview builder and the local server used to check every change |

## Where the website code itself lives

The site changes are on their own branches and pull requests, and they are left exactly as they are:

| Work | Branch | Pull request |
| --- | --- | --- |
| Redesign: obsidian, ice grey and racing red palette, glass navigation, route cards | `claude/regent-redesign-20261211` | #3, merged into `main` |
| Unslop polish: design tokens, ink hairlines, spacing and copy | `claude/project-thread-wtnscp` | #4, open, targets the redesign branch |
| Technology page, live measurements, speed work, liquid glass, rising footer | `claude/project-thread-9k83yz` | #5, open, targets `main` |

## Running the checks

From the repo root, with Node and Playwright installed:

```sh
node "Regent Co/verify-scripts/serve.js" . 8731                          # serves the site at http://127.0.0.1:8731
node "Regent Co/verify-scripts/journeys.js"                              # runs the 32 journey tests against it (BASE overrides the address)
node "Regent Co/verify-scripts/lh.js" http://127.0.0.1:8731 lh.json      # runs Lighthouse (mobile) on every page
```
