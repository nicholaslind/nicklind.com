# Nick Lind

Personal portfolio site for **Nick Lind** — music, projects, and about.

## Stack
- Plain HTML, CSS, and vanilla JS. No framework, no build step.
- Dark theme, Space Grotesk + Inter fonts, wave background, and subtle motion.

## Structure
- `index.html` — home page (hero, music player, XRPL Developer Hub preview)
- `projects.html` — project list, newest first. The grid fills left to right, then top to bottom, three per row. Add a project by inserting its card first in the list.
- `music.html` — album details and streaming links
- `about.html` — bio
- `styles.css` — all styling
- `main.js` — motion helpers
- `avatar.jpg` — portrait
- `assets/xrpl-dev-preview.png` / `.webp` — homepage project screenshot
- `assets/layerforge-preview.png` / `.webp` — LayerForge project screenshot

## Run locally
Open `index.html` in a browser, or serve with any static server:
```
python -m http.server 8000
```

## Deploy
Push to `main`. The site is connected to Vercel at nicklind.com.
