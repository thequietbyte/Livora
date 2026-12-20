// Writes sample country data to public/data/<code>.json.
//
// These files have the same shape the real data pipeline will produce, so the
// website works end to end before the official sources are wired in. Every file
// is marked "sample": true and the site shows a notice while that is the case.
//
// Run: npm run data:sample
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
mkdirSync(outDir, { recursive: true });

const slug = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

// Deterministic spread around a regional base rent, so sample figures differ per
// city without being random between runs. The first city listed (the regional
// centre) sits a little above the base.
function cities(base, round, list) {
  return list.split('|').map((name, i) => {
    let h = 0;
    for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 997;
    const factor = i === 0 ? 1.12 : 0.86 + (h % 25) / 100;
    return { id: slug(name), name, rent: Math.round((base * factor) / round) * round };
  });
}

const regions = (round, rows) =>
  rows.map(([id, name, deposit, base, list]) => ({ id, name, deposit, cities: cities(base, round, list) }));

const today = new Date().toISOString().slice(0, 10);

const countries = {
  be: {
    code: 'BE', name: { en: 'Belgium', nl: 'België' }, currency: 'EUR', locale: 'nl-BE',
    regionLabel: { en: 'Province', nl: 'Provincie' },
    deposit: { kind: 'months' }, furnishing: 1500, defaults: { salary: 2300, savings: 4000 },
    costs: {
      util: { value: 45, type: 'estimate' }, energy: { value: 140, type: 'estimate' },
      internet: { value: 50, type: 'estimate' }, mobile: { value: 20, type: 'estimate' },
      food: { value: 360, type: 'estimate' }, transport: { value: 35, type: 'estimate' },
    },
    rentType: 'official',
    regions: regions(10, [
      ['antwerp', 'Antwerp', 3, 860, 'Antwerp|Mechelen|Lier|Turnhout|Mol|Herentals|Geel|Boom|Kapellen|Schoten|Brasschaat|Mortsel|Kontich|Edegem|Heist-op-den-Berg|Hoogstraten|Westerlo|Willebroek'],
      ['east-flanders', 'East Flanders', 3, 830, 'Ghent|Aalst|Sint-Niklaas|Dendermonde|Oudenaarde|Lokeren|Ninove|Geraardsbergen|Ronse|Eeklo|Wetteren|Deinze|Zele|Temse|Merelbeke-Melle'],
      ['west-flanders', 'West Flanders', 3, 760, 'Bruges|Kortrijk|Ostend|Roeselare|Ypres|Waregem|Knokke-Heist|Menen|Izegem|Tielt|Torhout|Poperinge|Diksmuide|Harelbeke|Blankenberge|Wevelgem'],
      ['flemish-brabant', 'Flemish Brabant', 3, 900, 'Leuven|Vilvoorde|Halle|Tienen|Zaventem|Aarschot|Diest|Dilbeek|Grimbergen|Asse|Machelen|Overijse|Tervuren|Kraainem|Landen'],
      ['limburg', 'Limburg', 3, 750, 'Hasselt|Genk|Sint-Truiden|Tongeren-Borgloon|Beringen|Lommel|Maasmechelen|Bilzen-Hoeselt|Heusden-Zolder|Houthalen-Helchteren|Diepenbeek|Maaseik|Pelt|Bree'],
      ['brussels', 'Brussels-Capital', 2, 980, 'Brussels City|Anderlecht|Auderghem|Berchem-Sainte-Agathe|Etterbeek|Evere|Forest|Ganshoren|Ixelles|Jette|Koekelberg|Molenbeek-Saint-Jean|Saint-Gilles|Saint-Josse-ten-Noode|Schaerbeek|Uccle|Watermael-Boitsfort|Woluwe-Saint-Lambert|Woluwe-Saint-Pierre'],
      ['walloon-brabant', 'Walloon Brabant', 2, 880, "Wavre|Ottignies-Louvain-la-Neuve|Nivelles|Braine-l'Alleud|Waterloo|Tubize|Rixensart|Jodoigne|Genappe|Court-Saint-Étienne|La Hulpe|Perwez"],
      ['hainaut', 'Hainaut', 2, 640, 'Charleroi|Mons|La Louvière|Tournai|Mouscron|Binche|Ath|Soignies|Châtelet|Thuin|Braine-le-Comte|Enghien|Fleurus|Chimay'],
      ['liege', 'Liège', 2, 680, 'Liège|Verviers|Seraing|Herstal|Huy|Spa|Waremme|Eupen|Ans|Visé|Malmedy|Chaudfontaine|Flémalle'],
      ['luxembourg', 'Luxembourg', 2, 670, 'Arlon|Bastogne|Marche-en-Famenne|Libramont-Chevigny|Virton|Neufchâteau|Durbuy|Bouillon|La Roche-en-Ardenne|Aubange'],
      ['namur', 'Namur', 2, 690, 'Namur|Dinant|Gembloux|Andenne|Ciney|Sambreville|Philippeville|Couvin|Rochefort|Fosses-la-Ville|Eghezée'],
    ]),
  },
  ca: {
    code: 'CA', name: { en: 'Canada', nl: 'Canada' }, currency: 'CAD', locale: 'en-CA',
    regionLabel: { en: 'Province or territory', nl: 'Provincie of territorium' },
    deposit: { kind: 'months' }, furnishing: 2000, defaults: { salary: 3800, savings: 6000 },
    costs: {
      util: { value: 35, type: 'estimate' }, energy: { value: 110, type: 'estimate' },
      internet: { value: 80, type: 'estimate' }, mobile: { value: 50, type: 'estimate' },
      food: { value: 460, type: 'estimate' }, transport: { value: 156, type: 'estimate' },
    },
    rentType: 'official',
    regions: regions(10, [
      ['alberta', 'Alberta', 1, 1450, 'Calgary|Edmonton|Red Deer|Lethbridge|St. Albert|Medicine Hat|Grande Prairie|Airdrie|Spruce Grove|Fort McMurray|Canmore'],
      ['british-columbia', 'British Columbia', 0.5, 2000, 'Vancouver|Burnaby|Surrey|Richmond|Victoria|Kelowna|Coquitlam|Abbotsford|Nanaimo|Kamloops|North Vancouver|Prince George|Chilliwack'],
      ['manitoba', 'Manitoba', 0.5, 1350, 'Winnipeg|Brandon|Steinbach|Thompson|Portage la Prairie|Winkler'],
      ['new-brunswick', 'New Brunswick', 1, 1250, 'Moncton|Saint John|Fredericton|Dieppe|Miramichi|Bathurst'],
      ['newfoundland-and-labrador', 'Newfoundland and Labrador', 0.75, 1100, "St. John's|Mount Pearl|Corner Brook|Conception Bay South|Gander|Grand Falls-Windsor"],
      ['nova-scotia', 'Nova Scotia', 0.5, 1600, 'Halifax|Dartmouth|Sydney|Truro|New Glasgow|Kentville|Bridgewater'],
      ['ontario', 'Ontario', 1, 1800, 'Toronto|Ottawa|Mississauga|Brampton|Hamilton|London|Markham|Vaughan|Kitchener|Waterloo|Windsor|Oakville|Burlington|Oshawa|Barrie|Guelph|Kingston|Sudbury|Thunder Bay|St. Catharines'],
      ['prince-edward-island', 'Prince Edward Island', 1, 1300, 'Charlottetown|Summerside|Stratford|Cornwall'],
      ['quebec', 'Quebec', 0, 1300, 'Montreal|Quebec City|Laval|Gatineau|Longueuil|Sherbrooke|Trois-Rivières|Lévis|Saguenay|Terrebonne|Drummondville|Saint-Jérôme|Rimouski'],
      ['saskatchewan', 'Saskatchewan', 1, 1200, 'Saskatoon|Regina|Prince Albert|Moose Jaw|Swift Current|Yorkton'],
      ['northwest-territories', 'Northwest Territories', 1, 1900, 'Yellowknife|Hay River|Inuvik'],
      ['nunavut', 'Nunavut', 1, 2200, 'Iqaluit|Rankin Inlet'],
      ['yukon', 'Yukon', 1, 1700, 'Whitehorse|Dawson City|Watson Lake'],
    ]),
  },
  kr: {
    code: 'KR', name: { en: 'South Korea', nl: 'Zuid-Korea' }, currency: 'KRW', locale: 'ko-KR',
    regionLabel: { en: 'Province or city', nl: 'Provincie of stad' },
    deposit: { kind: 'amount' }, furnishing: 1500000, defaults: { salary: 2800000, savings: 15000000 },
    costs: {
      util: { value: 80000, type: 'estimate' }, energy: { value: 90000, type: 'estimate' },
      internet: { value: 30000, type: 'estimate' }, mobile: { value: 45000, type: 'estimate' },
      food: { value: 450000, type: 'estimate' }, transport: { value: 65000, type: 'estimate' },
    },
    rentType: 'official',
    regions: regions(10000, [
      ['seoul', 'Seoul', 10000000, 620000, 'Gangnam-gu|Gangdong-gu|Gangbuk-gu|Gangseo-gu|Gwanak-gu|Gwangjin-gu|Guro-gu|Geumcheon-gu|Nowon-gu|Dobong-gu|Dongdaemun-gu|Dongjak-gu|Mapo-gu|Seodaemun-gu|Seocho-gu|Seongdong-gu|Seongbuk-gu|Songpa-gu|Yangcheon-gu|Yeongdeungpo-gu|Yongsan-gu|Eunpyeong-gu|Jongno-gu|Jung-gu|Jungnang-gu'],
      ['busan', 'Busan', 5000000, 430000, 'Haeundae-gu|Suyeong-gu|Busanjin-gu|Dongnae-gu|Nam-gu|Yeonje-gu|Saha-gu|Sasang-gu|Buk-gu|Geumjeong-gu|Gangseo-gu|Jung-gu|Seo-gu|Dong-gu|Yeongdo-gu|Gijang-gun'],
      ['daegu', 'Daegu', 4000000, 400000, 'Suseong-gu|Jung-gu|Dong-gu|Seo-gu|Nam-gu|Buk-gu|Dalseo-gu|Dalseong-gun|Gunwi-gun'],
      ['incheon', 'Incheon', 5000000, 450000, 'Yeonsu-gu|Jung-gu|Dong-gu|Michuhol-gu|Namdong-gu|Bupyeong-gu|Gyeyang-gu|Seo-gu|Ganghwa-gun'],
      ['gwangju', 'Gwangju', 3000000, 370000, 'Seo-gu|Dong-gu|Nam-gu|Buk-gu|Gwangsan-gu'],
      ['daejeon', 'Daejeon', 3000000, 380000, 'Yuseong-gu|Dong-gu|Jung-gu|Seo-gu|Daedeok-gu'],
      ['ulsan', 'Ulsan', 3000000, 400000, 'Nam-gu|Jung-gu|Dong-gu|Buk-gu|Ulju-gun'],
      ['sejong', 'Sejong', 3000000, 420000, 'Sejong City'],
      ['gyeonggi', 'Gyeonggi-do', 7000000, 520000, 'Seongnam|Suwon|Goyang|Yongin|Bucheon|Ansan|Anyang|Namyangju|Hwaseong|Pyeongtaek|Uijeongbu|Siheung|Paju|Gimpo|Gwangmyeong|Gwangju|Hanam|Gunpo|Osan|Icheon'],
      ['gangwon', 'Gangwon', 2000000, 330000, 'Chuncheon|Wonju|Gangneung|Donghae|Sokcho|Samcheok|Taebaek'],
      ['north-chungcheong', 'North Chungcheong', 2000000, 340000, 'Cheongju|Chungju|Jecheon|Eumseong|Jincheon'],
      ['south-chungcheong', 'South Chungcheong', 2000000, 350000, 'Cheonan|Asan|Seosan|Dangjin|Gongju|Nonsan|Boryeong'],
      ['north-jeolla', 'North Jeolla', 2000000, 320000, 'Jeonju|Iksan|Gunsan|Jeongeup|Namwon|Gimje'],
      ['south-jeolla', 'South Jeolla', 2000000, 320000, 'Suncheon|Yeosu|Mokpo|Gwangyang|Naju'],
      ['north-gyeongsang', 'North Gyeongsang', 2000000, 330000, 'Pohang|Gumi|Gyeongju|Andong|Gimcheon|Gyeongsan|Yeongju'],
      ['south-gyeongsang', 'South Gyeongsang', 3000000, 360000, 'Changwon|Gimhae|Jinju|Yangsan|Geoje|Tongyeong|Sacheon|Miryang'],
      ['jeju', 'Jeju', 3000000, 450000, 'Jeju City|Seogwipo'],
    ]),
  },
};

for (const [file, c] of Object.entries(countries)) {
  const data = { ...c, sample: true, updated: today, sources: [] };
  writeFileSync(join(outDir, `${file}.json`), JSON.stringify(data, null, 1) + '\n');
  const n = c.regions.reduce((a, r) => a + r.cities.length, 0);
  console.log(`${file}.json: ${c.regions.length} regions, ${n} places`);
}
