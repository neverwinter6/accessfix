# Demo site

A React + Vite coffee shop (Bean & Leaf) with accessibility errors planted on purpose (see ISSUES.md).

The site has three pages so a crawl can follow real links:

- `/` — home, this week's roasts, story and newsletter
- `/cart` — cart with two coffees
- `/contact` — roastery address, opening hours and contact form

```bash
npm run demo   # from the repository root, http://localhost:5173
```

To check the intentional problems without calling the model:

```bash
npm run fix -- --url http://localhost:5173 --repo ./demo-site --dry-run --crawl
```

Photos are from Unsplash under the Unsplash License, the font is Instrument Sans under the SIL Open Font
License, and the wordmark and icons are original artwork. See [CREDITS.md](CREDITS.md) for sources.
