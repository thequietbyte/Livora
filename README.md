[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-thequietbyte-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/thequietbyte)

# Livora

Livora tells you whether you can afford to move out. Pick a country, a province
and the cities you're considering, enter your net income and employer benefits,
and Livora adds up rent and living costs there and shows what you'd have left
each month and how much money you need to move in. Every cost can be overwritten
with what you actually pay.

Countries so far: Belgium, Canada, South Korea. Languages: English, Dutch.

## Where the prices come from

Rent and living costs come from official statistics and open government data,
refreshed three times a year. Each figure in the app is labelled as *Official
data*, *Yearly figure* or *Estimate*. The current files in `public/data/` are
**sample figures** (marked `"sample": true`) until the data pipeline is
connected. The planned sources per country are:

- **Belgium:** FOD Financiën open data (registered lease rents per municipality),
  Brussels and Walloon rent grids, regulator energy prices, BIPT telecom prices.
- **Canada:** Statistics Canada quarterly rent statistics, CMHC Rental Market
  Survey, Market Basket Measure (table 11-10-0066), CRTC price data.
- **South Korea:** MOLIT rental transaction API (data.go.kr), household
  spending survey via KOSIS.

## Develop

```sh
npm install
npm run dev          # local site at http://localhost:5173
npm test             # calculation tests
npm run build        # production build in dist/
npm run data:sample  # regenerate the sample data files
```

The site is a static React app (Vite + TypeScript). Pushing to `main` builds
and deploys it to GitHub Pages through `.github/workflows/deploy.yml`.

## Code map

- `src/calc.ts`: all money logic (costs, sharing, benefits, verdict, move-in money)
- `src/i18n.ts`: English and Dutch text
- `src/App.tsx`: the page
- `public/data/*.json`: one price file per country (format in `src/types.ts`)
- `scripts/`: data scripts
