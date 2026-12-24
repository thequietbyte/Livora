import type { BenefitType, Lang } from './types';
import type { RowKey, RowTag, Verdict } from './calc';

export type BuyRow = 'price' | 'duty' | 'notary' | 'deed' | 'total' | 'loan' | 'cash' | 'savings';

type BuyDict = {
  modeLabel: string; rent: string; buy: string; onlyBelgium: string;
  intro: string; step: string; type: string; price: string;
  priceHint: (median: string, year: string, n: number) => string; priceArea: (median: string, year: string) => string;
  priceNone: string; usePrice: string; priceRange: (lo: string, hi: string) => string;
  onlyHome: string; onlyHomeHint: string; partner: string; savings: string;
  rules: string; rulesHint: string;
  rate: string; rateNote: (period: string) => string; years: string; maxShare: string; maxShareNote: string;
  ltv: string; ltvNote: string; owner: string; ownerNote: string;
  upTo: (city: string) => string; cannot: (city: string) => string; upToSub: string;
  verdict: Record<Verdict, string>; verdictText: Record<Verdict, string>;
  shortCash: (amount: string) => string; shortLoan: string;
  cashNeeded: string; youHave: (a: string) => string; loan: string;
  loanByIncome: string; loanByLtv: (pct: number) => string;
  payment: string; years2: (n: number) => string; rentHere: (a: string) => string;
  compareTitle: string; compareHint: string; typical: string; reach: string; outOfReach: string;
  breakdownTitle: (city: string, price: string) => string; breakdownHint: string;
  rows: Record<BuyRow, [string, string]>;
  dutyNote: Record<'flanders' | 'wallonia' | 'brussels', [string, string]>;
  dutyNotOwn: (pct: string) => string;
  left: string; short: string;
  monthTitle: string; monthPayment: string; monthOwner: string; monthLiving: string; monthLivingNote: string;
  monthTotal: string; monthLeft: string; monthShort: string;
  vsRent: (payment: string, rent: string, city: string) => string;
  tipMore: (amount: string) => string; tipCheaper: (city: string, price: string) => string;
  tipFirst: string;
  note: string;
};

type Dict = {
  title1: string; title2: string; title3: string; intro: string;
  where: string; income: string; country: string; citiesLabel: string;
  search: (n: number, region: string) => string; selected: (n: number) => string;
  selectAll: string; clear: string; noMatch: string;
  salary: string; benefits: string; addBenefit: string; remove: string;
  living: string; alone: string; shared: string; savings: string;
  pickCity: string; youWouldHave: (city: string) => string; youWouldBeShort: (city: string) => string;
  afterBills: string; moneyIn: string; salaryPlus: (b: string) => string; costsMonth: string;
  ofMoneyIn: (pct: string) => string; moveIn: string;
  depositMonths: (m: number) => string; depositAmount: (a: string) => string; noDeposit: string;
  plusFirstRent: string; leftOver: string;
  compareTitle: string; compareHint: string; left: string; rent: string;
  breakdownTitle: (city: string) => string; breakdownHint: (date: string) => string;
  totalMonth: string; reset: string; resetLabel: (row: string) => string;
  tipsTitle: string; tipCheaper: (city: string, amount: string, focus: string) => string;
  tipShare: (amount: string) => string; tipSave: (amount: string, months: number | null) => string;
  sampleNotice: string; footer: string; support: string; supportAria: string; supportFooter: string; sources: string; loading: string; loadError: string;
  verdict: Record<Verdict, string>;
  verdictText: Record<Verdict, string>;
  tags: Record<RowTag, string>;
  tagHelp: Record<RowTag, string>;
  rows: Record<RowKey, [string, string]>;
  rowsKR: Partial<Record<RowKey, [string, string]>>;
  rowsPH: Partial<Record<RowKey, [string, string]>>;
  rowsRO: Partial<Record<RowKey, [string, string]>>;
  benefitNames: Record<BenefitType, [string, string]>;
  perMonth: (label: string) => string;
  rentRange: (lo: string, hi: string) => string;
  rentEstimated: string;
  rentRooms: (official: string) => string;
  rentAdjusted: (official: string) => string;
  rentAsking: (registered: string) => string;
  rentRegistered: (registered: string) => string;
  rentAds: (n: string) => string;
  rentHand: string;
  rentScaled: (type: string, usual: string) => string;
  rentScaledFrom: (usual: string) => string;
  homeType: string; homeTypeLive: string; homeTypeListings: string; homeTypeEstimate: string;
  sharedAlso: (n: number, amount: string) => string;
  inCurrency: (name: string, symbol: string) => string;
  fx: {
    title: string; rate: (r: string) => string; source: (name: string, date: string) => string;
    benefitsToo: string; edit: string; savingsFrom: (from: string, to: string) => string;
    about: (amount: string) => string; salaryWas: (amount: string) => string; failed: (from: string, to: string) => string;
  };
  /** Words added with the v2 layout. */
  v2: {
    homeStep: string; moneyStep: string; sharedShort: string; sharedHelp: string;
    whereGoes: (amount: string) => string; step: (n: number, of: number) => string;
    next: (what: string) => string; back: string; seeResults: string; editAnswers: string;
    youKeep: string; perMonthShort: string; canBuyUpTo: string; results: string;
    priceChart: string; priceChartHint: string; yourMax: (a: string) => string; median: string;
    version: string;
    landlord: (need: string, have: string) => string;
    toDark: string; toLight: string;
  };
  buy: BuyDict;
  share: {
    title: string; intro: (city: string) => string; sent: string; never: string;
    agree: string; button: string; sending: string; thanks: string; already: (date: string) => string;
    nothing: string; failed: string;
  };
};

const en: Dict = {
  title1: 'Can you afford your ', title2: 'own place', title3: '?',
  intro: "Choose where you'd like to live and tell us what you earn. We fill in rent and living costs from official figures and property sites, and you can correct anything you already know.",
  where: 'Where', income: 'Your income', country: 'Country', citiesLabel: "Cities you're considering",
  search: (n, r) => `Search ${n} places in ${r}`, selected: (n) => `${n} selected`,
  selectAll: 'Select all', clear: 'Clear', noMatch: 'No places match your search.',
  salary: 'Net monthly salary', benefits: 'Benefits from your employer', addBenefit: '+ Add a benefit', remove: 'Remove',
  living: 'Living', alone: 'Alone', shared: 'With a partner or roommate (split rent and bills)', savings: 'Savings for the move',
  pickCity: 'Pick at least one city on the left to see your costs.',
  youWouldHave: (c) => `In ${c} you would have`, youWouldBeShort: (c) => `In ${c} you would be short`,
  afterBills: 'each month after all bills', moneyIn: 'Money in', salaryPlus: (b) => `Salary + ${b} benefits`,
  costsMonth: 'Costs per month', ofMoneyIn: (p) => `${p} of money in`, moveIn: 'Needed to move in',
  depositMonths: (m) => `${m} month${m === 1 ? '' : 's'} deposit`, depositAmount: (a) => `${a} deposit`, noDeposit: 'No deposit',
  plusFirstRent: ' + first rent + basics', leftOver: 'Left over',
  compareTitle: 'Your cities side by side', compareHint: 'Choose a city to see its full breakdown.', left: 'left', rent: 'rent',
  breakdownTitle: (c) => `Monthly costs in ${c}`,
  breakdownHint: (d) => `Know what you'd pay? Type over our figure. Prices updated ${d}.`,
  totalMonth: 'Total per month', reset: 'Reset', resetLabel: (r) => `Reset ${r} to our figure`,
  tipsTitle: 'Worth knowing',
  tipCheaper: (c, a, f) => `Rent in ${c} is about ${a} a month lower than in ${f}.`,
  tipShare: (a) => `Sharing with one other person would save you about ${a} a month.`,
  tipSave: (a, m) => `You need about ${a} more saved before moving${m ? `, around ${m} month${m === 1 ? '' : 's'} at your current surplus` : ''}.`,
  sampleNotice: 'Early version: the prices below are sample figures while we connect the official data sources.',
  footer: 'Livora gives an estimate, not financial advice. Prices come from official statistics and property sites where available.',
  support: 'Buy me a coffee',
  supportAria: 'Buy me a coffee (opens in a new tab)',
  supportFooter: 'Livora is free. If it helped you, you can buy me a coffee.',
  sources: 'Sources', loading: 'Loading prices…', loadError: "We couldn't load the price data. Please try again.",
  verdict: { comfortable: 'Comfortable', tight: 'Tight', notYet: 'Not yet' },
  verdictText: {
    comfortable: 'You cover every bill and keep a healthy buffer.',
    tight: 'The bills are covered, but there is little room for surprises.',
    notYet: 'Your costs are too close to, or above, what comes in.',
  },
  tags: { official: 'Official data', yearly: 'Yearly figure', listings: 'Property sites', estimate: 'Estimate', shared: 'Shared by locals', yours: 'Yours', covered: 'Covered' },
  tagHelp: {
    official: 'fetched from government statistics', yearly: 'official yearly average', listings: 'asking rents in current ads', estimate: 'our best average', shared: 'median of what people here shared',
    yours: 'you typed it', covered: 'paid by your employer',
  },
  rows: {
    rent: ['Rent', 'One-bedroom home, typical rent'],
    util: ['Water, insurance, local taxes', 'Tenant insurance, water, waste tax'],
    energy: ['Electricity and heating', 'Average for a small home'],
    internet: ['Internet', 'Home connection'],
    mobile: ['Phone', 'Mobile subscription'],
    food: ['Food and drinks', 'One adult, eating out included'],
    transport: ['Transport', 'Monthly public transport pass'],
    other: ['Other fixed costs', 'Loans, subscriptions, gym, pets'],
  },
  rowsKR: {
    rent: ['Rent', 'Monthly rent (wolse), one-room'],
    util: ['Maintenance fee', 'Gwanribi, often includes water'],
  },
  rowsPH: {
    rent: ['Rent', 'Studio or one-bedroom flat'],
    util: ['Water and building fees', 'Water bill, association dues if not in the rent'],
    energy: ['Electricity', 'Average for a small flat'],
    transport: ['Transport', 'Jeepney, bus, MRT/LRT, tricycle'],
  },
  rowsRO: {
    rent: ['Rent', 'Landlords usually ask in euros'],
    util: ['Building fees and water', 'Întreținere: water, rubbish, cleaning, lift'],
    energy: ['Electricity and gas', 'Average for a small flat'],
  },
  benefitNames: {
    meal: ['Meal vouchers', 'Can only be spent on food'],
    eco: ['Eco vouchers', 'Yearly amount ÷ 12'],
    car: ['Company car with fuel card', 'Transport cost set to 0'],
    phone: ['Phone and internet paid by employer', 'Phone and internet set to 0'],
    commute: ['Commuting allowance', 'Per month'],
    other: ['Other benefit', 'Per month'],
  },
  perMonth: (l) => `${l} per month`,
  rentRange: (lo, hi) => `Most rents here are between ${lo} and ${hi}`,
  rentEstimated: 'Too few registered leases here, so we use the province figure',
  rentRooms: (o) => `Student rooms pull the official median down to ${o}, so we use the province figure for a flat`,
  rentAdjusted: (o) => `Current tenants pay ${o} on average; new leases cost more, so we raised it by the gap seen in the province's big cities`,
  rentAsking: (o) => `Too few ads here for an asking rent. Registered leases have a median of ${o}, and flats advertised in this region cost more, so we raised it by that gap`,
  rentRegistered: (o) => `Registered leases of all homes here have a median of ${o}`,
  rentAds: (n) => `Based on ${n} ads`,
  rentHand: 'No official rent figure for this place, so this is our own estimate. Change it if you know better',
  rentScaled: (type, usual) => `Estimate: there is no figure for “${type}” here, so we scaled this place's usual rent (${usual}) by how this kind of home typically compares`,
  rentScaledFrom: (usual) => `Estimate based on this place's usual rent of ${usual}`,
  homeType: 'Type of home', homeTypeLive: 'Rents from official data', homeTypeListings: 'Asking rents from property sites', homeTypeEstimate: 'Estimate',
  sharedAlso: (n, a) => `${n} people living here shared a median of ${a}`,
  inCurrency: (n, s) => `in ${n} (${s})`,
  fx: {
    title: 'We converted your salary to the local currency',
    rate: (r) => `Rate used: ${r}`,
    source: (n, d) => `${n}, ${d}`,
    benefitsToo: 'Your benefits were converted at the same rate.',
    edit: 'Will you earn a different amount there? Just type it over.',
    savingsFrom: (f, to) => `Converted from ${f} to ${to}, same rate as above.`,
    about: (a) => `That's about ${a}`,
    salaryWas: (a) => `Your salary: ${a}, converted`,
    failed: (f, to) => `We couldn't get an exchange rate to convert your ${f} amounts, so we put in a typical salary instead. Please type yours in ${to}.`,
  },
  v2: {
    homeStep: 'Your home', moneyStep: 'Your money', sharedShort: 'With someone',
    sharedHelp: 'Living with a partner or roommate splits the rent and bills in two.',
    whereGoes: (a) => `Where your ${a} goes each month`, step: (n, of) => `Step ${n} of ${of}`,
    next: (w) => `Next: ${w.toLowerCase()}`, back: 'Back', seeResults: 'See my results', editAnswers: 'Change my answers',
    youKeep: 'Left each month', perMonthShort: '/mo', canBuyUpTo: 'You could buy up to', results: 'Results',
    priceChart: 'Your budget against real sale prices', priceChartHint: 'Bar: middle half of sales. Line: typical price. Green: the most you could pay.',
    yourMax: (a) => `Your max ${a}`, median: 'typical price',
    version: 'Livora v2',
    toDark: 'Switch to dark mode', toLight: 'Switch to light mode',
    landlord: (n, h) => `Heads-up: most landlords want a net income of at least 3× the rent (${n}). Your salary is ${h}, so have a recent payslip or a guarantor ready.`,
  },
  buy: {
    modeLabel: 'I want to', rent: 'Rent', buy: 'Buy', onlyBelgium: 'Buying: Belgium only for now',
    intro: 'See what you could buy with your savings and a mortgage. We use official sale prices, tax rules and interest rates, and you can change every figure.',
    step: 'Buying', type: 'Type of home', price: 'Price of the home',
    priceHint: (m, y, n) => `Typical price here: ${m}, the median of ${n} sales in ${y} (Statbel).`,
    priceArea: (m, y) => `Too few sales here in ${y}, so we use the area's median: ${m}. Estimate.`,
    priceNone: 'No sale prices for this kind of home here. Type a price.',
    usePrice: 'Use typical price', priceRange: (lo, hi) => `Half of the sales were between ${lo} and ${hi}`,
    onlyHome: 'This will be my only home', onlyHomeHint: 'You own no other home. This lowers the registration tax a lot.',
    partner: 'Buying with a partner? Add their net salary to yours above.',
    savings: 'Savings you can put in',
    rules: 'Loan and bank rules', rulesHint: 'Typical figures. Change them to what your bank offers.',
    rate: 'Interest rate (% per year)',
    rateNote: (p) => `Average rate on new Belgian home loans with the rate fixed for over 10 years, National Bank of Belgium, ${p}.`,
    years: 'Loan term (years)',
    maxShare: 'Most of your net salary for the loan (%)',
    maxShareNote: 'Banks usually keep the monthly payment to about a third of your net income.',
    ltv: 'Most a bank lends (% of the price)',
    ltvNote: 'The National Bank asks banks to lend at most 90% of the price for a first home, and less for other homes.',
    owner: 'Owner costs per month',
    ownerNote: 'Property tax and mortgage life insurance. Repairs and upkeep are not included. Estimate.',
    upTo: (c) => `In ${c} you could buy a home up to`, cannot: (c) => `In ${c} you can't buy yet`,
    upToSub: 'with your savings and income, after taxes and fees',
    verdict: { comfortable: 'Within reach', tight: 'Possible, but tight', notYet: 'Not yet' },
    verdictText: {
      comfortable: 'You can pay the costs on the day, and the monthly payment leaves a healthy buffer.',
      tight: 'You could buy this, but after the payment and bills there is little room for surprises.',
      notYet: "With these figures this home isn't within reach yet.",
    },
    shortCash: (a) => `You need ${a} more in savings for this price.`,
    shortLoan: 'With your income the bank lends less, so more has to come from your savings.',
    cashNeeded: 'Needed on the day', youHave: (a) => `You have ${a}`, loan: 'Loan',
    loanByIncome: 'Limited by your income', loanByLtv: (p) => `${p}% of the price`,
    payment: 'Monthly payment', years2: (n) => `over ${n} years`, rentHere: (a) => `Renting here: about ${a}`,
    compareTitle: 'Your places side by side', compareHint: 'The most you could pay, next to the typical price.',
    typical: 'typical', reach: 'Within reach', outOfReach: 'Out of reach',
    breakdownTitle: (c, p) => `Buying in ${c} for ${p}`,
    breakdownHint: 'Know the real price or costs? Type over our figure.',
    rows: {
      price: ['Price of the home', ''],
      duty: ['Registration tax', ''],
      notary: ['Notary for the purchase', 'Legal fee scale, 21% VAT and admin costs'],
      deed: ['Mortgage deed', '1.3% taxes on the loan plus 10%, notary fee scale, VAT and admin costs'],
      total: ['Total cost', ''],
      loan: ['Minus the loan', ''],
      cash: ['Needed from your savings', ''],
      savings: ['Your savings', ''],
    },
    dutyNote: {
      flanders: ['Flanders: 2% on your only home', 'Flanders: 12% when it is not your only home'],
      wallonia: ['Wallonia: 3% on your only home', 'Wallonia: 12.5% when it is not your only home'],
      brussels: ['Brussels: 12.5%, nothing on the first €200,000 for your only home up to €600,000', 'Brussels: 12.5% of the price'],
    },
    dutyNotOwn: (p) => `${p} of the price`,
    left: 'Savings left over', short: 'Savings short',
    monthTitle: 'Each month as an owner',
    monthPayment: 'Loan payment', monthOwner: 'Owner costs', monthLiving: 'Other living costs',
    monthLivingNote: 'Bills, food, phone and transport, from the renting view',
    monthTotal: 'Total per month', monthLeft: 'Left each month', monthShort: 'Short each month',
    vsRent: (p, r, c) => `The loan payment of ${p} compares with a typical rent of ${r} in ${c}.`,
    tipMore: (a) => `Saving ${a} more would cover the costs on the day.`,
    tipCheaper: (c, p) => `In ${c}, a typical home of this kind costs ${p}.`,
    tipFirst: 'The figures here are a first idea. A bank decides the actual loan, and a notary gives the exact costs.',
    note: 'Buying an existing home. A new build is taxed differently (21% VAT instead of registration tax).',
  },
  share: {
    title: 'Help others in your area',
    intro: (c) => `Typed in what you really pay? You can share those costs anonymously to make the estimates for ${c} more accurate.`,
    sent: 'What we send: the country and city, whether you live alone or share, and only the cost lines you typed yourself.',
    never: 'Never sent or saved: your salary, benefits, savings or anything that identifies you. They stay in your browser.',
    agree: 'I agree to share my typed costs anonymously',
    button: 'Share my costs', sending: 'Sharing…', thanks: 'Thank you! Your costs will help once at least 5 people in this area have shared.',
    already: (d) => `You shared your costs for this place on ${d}. Thank you!`,
    nothing: 'Type over at least one cost above to share it.',
    failed: 'Sharing did not work. Please try again later.',
  },
};

const nl: Dict = {
  title1: 'Kun je een ', title2: 'eigen plek', title3: ' betalen?',
  intro: 'Kies waar je wilt wonen en vul in wat je verdient. Wij vullen huur en levenskosten in op basis van officiële cijfers en immosites, en je kunt alles aanpassen wat je zelf al weet.',
  where: 'Waar', income: 'Je inkomen', country: 'Land', citiesLabel: 'Gemeenten die je overweegt',
  search: (n, r) => `Zoek in ${n} plaatsen in ${r}`, selected: (n) => `${n} geselecteerd`,
  selectAll: 'Alles selecteren', clear: 'Wissen', noMatch: 'Geen plaatsen gevonden.',
  salary: 'Netto maandloon', benefits: 'Extralegale voordelen', addBenefit: '+ Voordeel toevoegen', remove: 'Verwijderen',
  living: 'Wonen', alone: 'Alleen', shared: 'Met partner of huisgenoot (huur en rekeningen delen)', savings: 'Spaargeld voor de verhuis',
  pickCity: 'Kies links minstens één gemeente om je kosten te zien.',
  youWouldHave: (c) => `In ${c} hou je over`, youWouldBeShort: (c) => `In ${c} kom je tekort`,
  afterBills: 'per maand na alle rekeningen', moneyIn: 'Inkomsten', salaryPlus: (b) => `Loon + ${b} voordelen`,
  costsMonth: 'Kosten per maand', ofMoneyIn: (p) => `${p} van je inkomsten`, moveIn: 'Nodig om te verhuizen',
  depositMonths: (m) => `${m} maand${m === 1 ? '' : 'en'} waarborg`, depositAmount: (a) => `${a} waarborg`, noDeposit: 'Geen waarborg',
  plusFirstRent: ' + eerste huur + basisinrichting', leftOver: 'Over',
  compareTitle: 'Je gemeenten naast elkaar', compareHint: 'Kies een gemeente om alle kosten te zien.', left: 'over', rent: 'huur',
  breakdownTitle: (c) => `Maandelijkse kosten in ${c}`,
  breakdownHint: (d) => `Weet je wat je zou betalen? Typ over ons bedrag. Prijzen bijgewerkt op ${d}.`,
  totalMonth: 'Totaal per maand', reset: 'Herstel', resetLabel: (r) => `Zet ${r} terug naar ons bedrag`,
  tipsTitle: 'Goed om te weten',
  tipCheaper: (c, a, f) => `De huur in ${c} ligt ongeveer ${a} per maand lager dan in ${f}.`,
  tipShare: (a) => `Samenwonen met één andere persoon bespaart je ongeveer ${a} per maand.`,
  tipSave: (a, m) => `Je moet nog ongeveer ${a} sparen voor je verhuist${m ? `, ongeveer ${m} maand${m === 1 ? '' : 'en'} aan je huidige overschot` : ''}.`,
  sampleNotice: 'Vroege versie: de prijzen hieronder zijn voorbeeldbedragen terwijl we de officiële gegevensbronnen koppelen.',
  footer: 'Livora geeft een schatting, geen financieel advies. Prijzen komen waar mogelijk uit officiële statistieken en van immosites.',
  support: 'Trakteer op een koffie',
  supportAria: 'Trakteer op een koffie (opent in een nieuw tabblad)',
  supportFooter: 'Livora is gratis. Heeft het je geholpen? Trakteer me dan op een koffie.',
  sources: 'Bronnen', loading: 'Prijzen laden…', loadError: 'De prijsgegevens konden niet geladen worden. Probeer het opnieuw.',
  verdict: { comfortable: 'Comfortabel', tight: 'Krap', notYet: 'Nog niet' },
  verdictText: {
    comfortable: 'Je betaalt alle rekeningen en houdt een gezonde buffer over.',
    tight: 'De rekeningen zijn betaald, maar er is weinig ruimte voor onverwachte kosten.',
    notYet: 'Je kosten liggen te dicht bij of boven wat er binnenkomt.',
  },
  tags: { official: 'Officiële data', yearly: 'Jaarcijfer', listings: 'Immosites', estimate: 'Schatting', shared: 'Gedeeld door bewoners', yours: 'Van jou', covered: 'Gedekt' },
  tagHelp: {
    official: 'uit overheidsstatistieken', yearly: 'officieel jaargemiddelde', listings: 'vraagprijzen in huidige zoekertjes', estimate: 'ons beste gemiddelde', shared: 'mediaan van wat mensen hier deelden',
    yours: 'zelf ingevuld', covered: 'betaald door je werkgever',
  },
  rows: {
    rent: ['Huur', 'Woning met één slaapkamer, gangbare huur'],
    util: ['Water, verzekering, gemeentebelasting', 'Brandverzekering huurder, water, afvalbelasting'],
    energy: ['Elektriciteit en verwarming', 'Gemiddelde voor een kleine woning'],
    internet: ['Internet', 'Thuisaansluiting'],
    mobile: ['Gsm', 'Gsm-abonnement'],
    food: ['Eten en drinken', 'Eén volwassene, uit eten inbegrepen'],
    transport: ['Vervoer', 'Maandabonnement openbaar vervoer'],
    other: ['Andere vaste kosten', 'Leningen, abonnementen, sport, huisdieren'],
  },
  rowsKR: {
    rent: ['Huur', 'Maandhuur (wolse), studio'],
    util: ['Beheerkosten', 'Gwanribi, vaak inclusief water'],
  },
  rowsPH: {
    rent: ['Huur', 'Studio of appartement met één slaapkamer'],
    util: ['Water en gebouwkosten', 'Waterfactuur, gemeenschappelijke kosten als die niet in de huur zitten'],
    energy: ['Elektriciteit', 'Gemiddelde voor een klein appartement'],
    transport: ['Vervoer', 'Jeepney, bus, MRT/LRT, tricycle'],
  },
  rowsRO: {
    rent: ['Huur', 'Verhuurders vragen meestal euro\'s'],
    util: ['Gebouwkosten en water', 'Întreținere: water, afval, schoonmaak, lift'],
    energy: ['Elektriciteit en gas', 'Gemiddelde voor een klein appartement'],
  },
  benefitNames: {
    meal: ['Maaltijdcheques', 'Alleen voor voeding'],
    eco: ['Ecocheques', 'Jaarbedrag ÷ 12'],
    car: ['Bedrijfswagen met tankkaart', 'Vervoerskosten op 0 gezet'],
    phone: ['Gsm en internet van je werkgever', 'Gsm en internet op 0 gezet'],
    commute: ['Woon-werkvergoeding', 'Per maand'],
    other: ['Ander voordeel', 'Per maand'],
  },
  perMonth: (l) => `${l} per maand`,
  rentRange: (lo, hi) => `De meeste huurprijzen liggen hier tussen ${lo} en ${hi}`,
  rentEstimated: 'Te weinig geregistreerde huurcontracten, dus we gebruiken het cijfer van de provincie',
  rentRooms: (o) => `Studentenkoten trekken de officiële mediaan omlaag tot ${o}, dus we gebruiken het provinciecijfer voor een appartement`,
  rentAdjusted: (o) => `Huidige huurders betalen gemiddeld ${o}; een nieuw huurcontract kost meer, dus we tellen het verschil uit de grote steden van de provincie erbij`,
  rentAsking: (o) => `Te weinig zoekertjes hier voor een vraagprijs. Geregistreerde huurcontracten hebben een mediaan van ${o}, en appartementen in zoekertjes in dit gewest zijn duurder, dus we tellen dat verschil erbij`,
  rentRegistered: (o) => `Geregistreerde huurcontracten van alle woningen hier hebben een mediaan van ${o}`,
  rentAds: (n) => `Op basis van ${n} zoekertjes`,
  rentHand: 'Geen officieel huurcijfer voor deze plaats, dus dit is onze eigen schatting. Pas het aan als je het beter weet',
  rentScaled: (type, usual) => `Schatting: er is hier geen cijfer voor “${type}”, dus we rekenden de gewone huur van deze plaats (${usual}) om volgens hoe deze soort woning doorgaans vergelijkt`,
  rentScaledFrom: (usual) => `Schatting op basis van de gewone huur van deze plaats, ${usual}`,
  homeType: 'Soort woning', homeTypeLive: 'Huurprijzen uit officiële data', homeTypeListings: 'Vraagprijzen van immosites', homeTypeEstimate: 'Schatting',
  sharedAlso: (n, a) => `${n} mensen die hier wonen deelden een mediaan van ${a}`,
  inCurrency: (n, s) => `in ${n} (${s})`,
  fx: {
    title: 'We hebben je loon omgerekend naar de lokale munt',
    rate: (r) => `Gebruikte koers: ${r}`,
    source: (n, d) => `${n}, ${d}`,
    benefitsToo: 'Je voordelen zijn aan dezelfde koers omgerekend.',
    edit: 'Verdien je daar een ander bedrag? Typ het gewoon over.',
    savingsFrom: (f, to) => `Omgerekend van ${f} naar ${to}, zelfde koers als hierboven.`,
    about: (a) => `Dat is ongeveer ${a}`,
    salaryWas: (a) => `Je loon: ${a}, omgerekend`,
    failed: (f, to) => `We konden geen wisselkoers ophalen om je bedragen in ${f} om te rekenen, dus vulden we een gangbaar loon in. Typ het jouwe in ${to}.`,
  },
  v2: {
    homeStep: 'Je woning', moneyStep: 'Je geld', sharedShort: 'Samen',
    sharedHelp: 'Samenwonen met een partner of huisgenoot deelt de huur en rekeningen in twee.',
    whereGoes: (a) => `Waar je ${a} elke maand naartoe gaat`, step: (n, of) => `Stap ${n} van ${of}`,
    next: (w) => `Volgende: ${w.toLowerCase()}`, back: 'Terug', seeResults: 'Toon mijn resultaat', editAnswers: 'Mijn antwoorden aanpassen',
    youKeep: 'Over per maand', perMonthShort: '/mnd', canBuyUpTo: 'Je kunt kopen tot', results: 'Resultaat',
    priceChart: 'Je budget naast echte verkoopprijzen', priceChartHint: 'Balk: middelste helft van de verkopen. Lijn: gangbare prijs. Groen: het meeste dat je kunt betalen.',
    yourMax: (a) => `Jouw max ${a}`, median: 'gangbare prijs',
    version: 'Livora v2',
    toDark: 'Naar donkere modus', toLight: 'Naar lichte modus',
    landlord: (n, h) => `Let op: de meeste verhuurders vragen een netto-inkomen van minstens 3× de huur (${n}). Je loon is ${h}, dus houd een recente loonfiche of een borgsteller klaar.`,
  },
  buy: {
    modeLabel: 'Ik wil', rent: 'Huren', buy: 'Kopen', onlyBelgium: 'Kopen: voorlopig enkel België',
    intro: 'Bekijk wat je kunt kopen met je spaargeld en een woonlening. We gebruiken officiële verkoopprijzen, belastingregels en rentevoeten, en je kunt elk bedrag aanpassen.',
    step: 'Kopen', type: 'Soort woning', price: 'Prijs van de woning',
    priceHint: (m, y, n) => `Gangbare prijs hier: ${m}, de mediaan van ${n} verkopen in ${y} (Statbel).`,
    priceArea: (m, y) => `Te weinig verkopen hier in ${y}, dus we gebruiken de mediaan van het arrondissement: ${m}. Schatting.`,
    priceNone: 'Geen verkoopprijzen voor deze soort woning hier. Vul een prijs in.',
    usePrice: 'Gangbare prijs gebruiken', priceRange: (lo, hi) => `De helft van de verkopen lag tussen ${lo} en ${hi}`,
    onlyHome: 'Dit wordt mijn enige woning', onlyHomeHint: 'Je hebt geen andere woning. Dan betaal je veel minder registratiebelasting.',
    partner: 'Koop je samen met je partner? Tel het nettoloon van je partner bij het jouwe hierboven.',
    savings: 'Spaargeld dat je kunt inbrengen',
    rules: 'Lening en regels van de bank', rulesHint: 'Gangbare waarden. Pas ze aan naar wat je bank aanbiedt.',
    rate: 'Rentevoet (% per jaar)',
    rateNote: (p) => `Gemiddelde rente op nieuwe Belgische woonleningen met een vaste rente van meer dan 10 jaar, Nationale Bank van België, ${p}.`,
    years: 'Looptijd (jaren)',
    maxShare: 'Hoogstens van je nettoloon naar de lening (%)',
    maxShareNote: 'Banken houden de maandaflossing meestal op ongeveer een derde van je netto-inkomen.',
    ltv: 'Hoogstens geleend (% van de prijs)',
    ltvNote: 'De Nationale Bank vraagt banken hoogstens 90% van de prijs te lenen voor een eerste woning, en minder voor andere woningen.',
    owner: 'Kosten als eigenaar per maand',
    ownerNote: 'Onroerende voorheffing en schuldsaldoverzekering. Herstellingen en onderhoud zitten er niet in. Schatting.',
    upTo: (c) => `In ${c} kun je een woning kopen tot`, cannot: (c) => `In ${c} kun je nog niet kopen`,
    upToSub: 'met je spaargeld en inkomen, na belastingen en kosten',
    verdict: { comfortable: 'Haalbaar', tight: 'Haalbaar, maar krap', notYet: 'Nog niet' },
    verdictText: {
      comfortable: 'Je kunt de kosten bij de aankoop betalen, en na de afbetaling hou je een gezonde buffer over.',
      tight: 'Je zou dit kunnen kopen, maar na afbetaling en rekeningen blijft er weinig ruimte over.',
      notYet: 'Met deze cijfers is deze woning nog niet haalbaar.',
    },
    shortCash: (a) => `Je hebt ${a} meer spaargeld nodig voor deze prijs.`,
    shortLoan: 'Met je inkomen leent de bank minder, dus moet er meer uit je spaargeld komen.',
    cashNeeded: 'Nodig bij de aankoop', youHave: (a) => `Je hebt ${a}`, loan: 'Lening',
    loanByIncome: 'Beperkt door je inkomen', loanByLtv: (p) => `${p}% van de prijs`,
    payment: 'Maandaflossing', years2: (n) => `over ${n} jaar`, rentHere: (a) => `Huren hier: ongeveer ${a}`,
    compareTitle: 'Je gemeenten naast elkaar', compareHint: 'Wat je hoogstens kunt betalen, naast de gangbare prijs.',
    typical: 'gangbaar', reach: 'Haalbaar', outOfReach: 'Niet haalbaar',
    breakdownTitle: (c, p) => `Kopen in ${c} voor ${p}`,
    breakdownHint: 'Ken je de echte prijs of kosten? Typ over ons bedrag.',
    rows: {
      price: ['Prijs van de woning', ''],
      duty: ['Registratiebelasting', ''],
      notary: ['Notaris voor de aankoop', 'Wettelijk barema, 21% btw en aktekosten'],
      deed: ['Hypotheekakte', '1,3% belastingen op de lening plus 10%, notarisbarema, btw en aktekosten'],
      total: ['Totale kost', ''],
      loan: ['Min de lening', ''],
      cash: ['Nodig uit je spaargeld', ''],
      savings: ['Je spaargeld', ''],
    },
    dutyNote: {
      flanders: ['Vlaanderen: 2% op je enige eigen woning', 'Vlaanderen: 12% als het niet je enige woning is'],
      wallonia: ['Wallonië: 3% op je enige eigen woning', 'Wallonië: 12,5% als het niet je enige woning is'],
      brussels: ['Brussel: 12,5%, niets op de eerste € 200.000 voor je enige woning tot € 600.000', 'Brussel: 12,5% van de prijs'],
    },
    dutyNotOwn: (p) => `${p} van de prijs`,
    left: 'Spaargeld over', short: 'Spaargeld tekort',
    monthTitle: 'Elke maand als eigenaar',
    monthPayment: 'Afbetaling lening', monthOwner: 'Kosten als eigenaar', monthLiving: 'Andere levenskosten',
    monthLivingNote: 'Rekeningen, eten, telefoon en vervoer, uit de huurweergave',
    monthTotal: 'Totaal per maand', monthLeft: 'Over per maand', monthShort: 'Tekort per maand',
    vsRent: (p, r, c) => `De afbetaling van ${p} tegenover een gangbare huur van ${r} in ${c}.`,
    tipMore: (a) => `Met ${a} meer spaargeld betaal je de kosten bij de aankoop.`,
    tipCheaper: (c, p) => `In ${c} kost een gangbare woning van deze soort ${p}.`,
    tipFirst: 'Dit is een eerste idee. De bank beslist hoeveel je echt kunt lenen, en de notaris geeft de exacte kosten.',
    note: 'Aankoop van een bestaande woning. Voor nieuwbouw betaal je 21% btw in plaats van registratiebelasting.',
  },
  share: {
    title: 'Help anderen in je buurt',
    intro: (c) => `Heb je ingevuld wat je echt betaalt? Deel die kosten anoniem, zodat de schattingen voor ${c} nauwkeuriger worden.`,
    sent: 'Wat we versturen: het land en de stad, of je alleen woont of deelt, en alleen de kosten die je zelf hebt ingevuld.',
    never: 'Nooit verstuurd of bewaard: je loon, voordelen, spaargeld of iets dat jou herkenbaar maakt. Die blijven in je browser.',
    agree: 'Ik ga akkoord om mijn ingevulde kosten anoniem te delen',
    button: 'Deel mijn kosten', sending: 'Bezig met delen…', thanks: 'Bedankt! Je kosten tellen mee zodra minstens 5 mensen in deze buurt gedeeld hebben.',
    already: (d) => `Je hebt je kosten voor deze plaats gedeeld op ${d}. Bedankt!`,
    nothing: 'Vul eerst minstens één kost hierboven zelf in om te delen.',
    failed: 'Delen is niet gelukt. Probeer het later opnieuw.',
  },
};

export const dict: Record<Lang, Dict> = { en, nl };

export function initialLang(): Lang {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('livora.lang') : null;
  if (saved === 'en' || saved === 'nl') return saved;
  return typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('nl') ? 'nl' : 'en';
}
