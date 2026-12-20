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
data*, *Yearly figure* or *Estimate*.

`.github/workflows/update-prices.yml` runs the fetch scripts on 15 January, May
and September (or by hand from the Actions tab) and commits the new files.

- **Belgium (live):** `scripts/fetch_be.py`. Median registered rent per
  municipality, FOD Financiën open data. Campus towns and places with too few
  leases use the province median, labelled.
- **Canada (live):** `scripts/fetch_ca.py`. Average asking rent of a
  one-bedroom in 42 big cities (Statistics Canada table 46-10-0092), and the
  CMHC average rent (table 34-10-0133) raised to new-lease level for about 160
  smaller centres, labelled. The territories use hand estimates where neither
  table has a figure.
- **South Korea (sample):** planned: MOLIT rental transaction API (data.go.kr,
  needs a `DATA_GO_KR_KEY` repository secret), spending survey via KOSIS.

Costs other than rent are still country-wide estimates in the data files.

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
