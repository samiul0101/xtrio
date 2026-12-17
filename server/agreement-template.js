// Client service agreement: fields, defaults and the agreement text.
// Shared by the server (what the client signs) and the admin (live preview).
// Plain ES module with no imports, so the browser can use it too.

export const AGREEMENT_VERSION = '2026-12-d';

export const DEFAULT_SERVICES = [
  "The Restaurant's website with online ordering, table booking, admin panel and staff apps (till, kitchen, rider)",
  'The domain name, hosting, security updates and backups',
  'Support: fixing faults, and small changes (for example prices, menu, opening hours, text)',
].join('\n');

export const DEFAULT_RUNNING_COSTS = [
  'Online advertising (for example Google Ads, Facebook, Instagram, leaflets)',
  'Text messages and address finder lookups',
  "The Restaurant's own phone line and any call divert charges",
  'On Plans A and B: Stripe card fees, and phone and call costs (for example Twilio)',
].join('\n');

/** Fields of an agreement, with defaults for a new one. Prices can be changed in admin, as defaults and per client. */
export const AGREEMENT_DEFAULTS = {
  // XTRIO (provider)
  providerName: '',
  providerTradingAs: 'XTRIO',
  providerAddress: '',
  providerEmail: 'xtrio.co.uk@gmail.com',
  providerWebsite: 'xtrio.co.uk',
  providerSignatory: '',
  // Client
  clientType: 'company', // company = a limited company; individual = a person (sole trader or operator)
  clientLegalName: '',
  clientCompanyNumber: '',
  clientRegisteredAddress: '',
  clientTradingName: '',
  clientTradingAddress: '',
  clientSignatoryName: '',
  clientSignatoryPosition: 'Director',
  clientEmail: '',
  clientPhone: '',
  clientDomain: '',
  // Support (section 2)
  supportHoursMonth: '2',
  supportTimes: 'Mon-Sat, 10am-6pm',
  urgentHours: '4',
  appWorkPrice: '',
  // Plan and prices
  plan: 'A', // A = setup fee upfront, B = setup fee recovered per card order, C = all-in-one, commission only
  setupFee: '',
  setupRecoveryPence: '20',
  planFee: '299', // yearly fee, Plans A and B
  monthlyFee: '25', // or monthly, Plans A and B
  planFeePeriod: 'year', // which one the client pays
  orderFeePence: '30',
  orderFeePercent: '3',
  orderFeeCap: '150', // monthly cap on commission, Plans A and B ('' = no cap)
  freeMonths: '3', // months with no commission at the start, Plans A and B
  feeIncludesDelivery: 'yes',
  allInPercent: '9', // Plan C commission on every order
  allInPeakPercent: '10', // Plan C commission on Fri/Sat and after 10pm
  callHours: "The Restaurant's opening hours",
  planCMinMonthly: '100', // Plan C minimum commission per month (£)
  planCExitMinMonthly: '100', // Plan C early exit fee: at least this per month left (£)
  repayFreeMonths: 'yes', // Plans A and B: free months repaid if leaving in the first term
  closureExitMonths: '3', // if the business closes for good, early exit fee capped at this many months
  // Service levels and protections
  goLiveWeeks: '4', // aim to go live within this many weeks of getting the menu and content
  designRounds: '2', // rounds of design changes included before go-live
  uptimeTarget: '99.5', // % of each month the ordering system is available
  uptimeCreditPercent: '10', // credit if uptime is missed
  normalResponseDays: '2', // working days to reply to normal requests
  priceCapPercent: '3', // yearly price rise capped at CPI + this %
  nonSolicitMonths: '12',
  // Term
  startDate: '',
  minimumTermMonths: '12',
  noticeDays: '30',
  paymentDays: '14',
  // Exit and transfer charges
  domainTransferFee: '50',
  codeOption: 'buy', // buy = client may buy a copy of the code; none = site switched off
  codeBuyoutFee: '995',
  codeFreeAfterMonths: '36',
  appTransferFee: '250',
  hourlyRate: '25',
  // Wording
  services: DEFAULT_SERVICES,
  runningCosts: DEFAULT_RUNNING_COSTS,
  specialTerms: '',
};

/** The price and term fields WAIS can set as defaults for new agreements in admin. */
export const PRICE_FIELDS = [
  ['setupFee', 'Setup fee (£)'], ['setupRecoveryPence', 'Plan B: extra per card order (p)'],
  ['planFee', 'Yearly fee (£, Plans A and B)'], ['monthlyFee', 'Or monthly fee (£, Plans A and B)'],
  ['orderFeePence', 'Commission: pence per online order'], ['orderFeePercent', 'Commission: % of order'],
  ['orderFeeCap', 'Monthly commission cap (£, empty = no cap)'], ['freeMonths', 'Free months (no commission)'],
  ['allInPercent', 'Plan C commission (%)'], ['allInPeakPercent', 'Plan C peak commission (%)'],
  ['planCMinMonthly', 'Plan C minimum commission (£ a month)'], ['planCExitMinMonthly', 'Plan C early exit: at least (£ per month left)'],
  ['closureExitMonths', 'Business closes for good: early exit capped at (months)'],
  ['goLiveWeeks', 'Go live within (weeks of getting content)'], ['designRounds', 'Design change rounds before go-live'],
  ['uptimeTarget', 'Uptime promise (% a month)'], ['uptimeCreditPercent', 'Credit if uptime is missed (% of the month)'],
  ['normalResponseDays', 'Normal requests answered within (working days)'], ['priceCapPercent', 'Yearly price rise cap (CPI + %)'],
  ['nonSolicitMonths', 'No poaching staff for (months after end)'],
  ['supportHoursMonth', 'Small changes included (hours a month)'], ['urgentHours', 'Urgent faults looked at within (hours)'],
  ['appWorkPrice', 'Phone app work, Plans A and B (£)'], ['minimumTermMonths', 'Minimum term (months)'],
  ['noticeDays', 'Notice to end (days)'], ['paymentDays', 'Invoices due in (days)'],
  ['domainTransferFee', 'Domain transfer (£)'], ['codeBuyoutFee', 'Copy of website code (£)'],
  ['codeFreeAfterMonths', 'Code copy free after (months)'], ['appTransferFee', 'App store transfer (£ per app)'],
  ['hourlyRate', 'Hourly rate for extra work (£)'],
];

/** Fields that must be filled before the agreement can be sent. The client fills in their own details. */
export const REQUIRED_FIELDS = {
  providerName: 'Your full legal name',
  providerAddress: 'Your business address',
  providerEmail: 'Your email',
  setupFee: 'Setup fee',
  planFee: 'Plan fee',
  startDate: 'Start date',
};

/** Fields the client fills in (or corrects) on the signing page. */
export const CLIENT_FIELDS = ['clientType', 'clientLegalName', 'clientCompanyNumber', 'clientRegisteredAddress', 'clientTradingName', 'clientTradingAddress', 'clientSignatoryName', 'clientSignatoryPosition', 'clientEmail', 'clientPhone'];

/** Fields the client must fill before signing. */
export const CLIENT_REQUIRED = {
  clientLegalName: 'Legal name',
  clientRegisteredAddress: 'Address',
  clientTradingName: 'Business trading name',
  clientSignatoryName: 'Your full name',
  clientEmail: 'Your email',
};

export function missingClientFields(a) {
  const out = Object.entries(CLIENT_REQUIRED).filter(([k]) => !String(a[k] ?? '').trim()).map(([, label]) => label);
  if (a.clientType === 'company' && !String(a.clientCompanyNumber ?? '').trim()) out.push('Company number');
  if (a.clientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.clientEmail)) out.push('A valid email');
  return out;
}

const MAX = { services: 3000, runningCosts: 2000, specialTerms: 5000 };

export function cleanAgreement(input = {}) {
  const out = {};
  for (const [k, def] of Object.entries(AGREEMENT_DEFAULTS)) {
    const v = input[k] === undefined ? def : input[k];
    out[k] = String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX[k] || 300);
  }
  if (!['A', 'B', 'C'].includes(out.plan)) out.plan = 'A';
  if (!['company', 'individual'].includes(out.clientType)) out.clientType = 'company';
  if (out.clientType === 'individual') out.clientCompanyNumber = '';
  if (!['year', 'month'].includes(out.planFeePeriod)) out.planFeePeriod = 'year';
  if (!['yes', 'no'].includes(out.feeIncludesDelivery)) out.feeIncludesDelivery = 'yes';
  if (!['buy', 'none'].includes(out.codeOption)) out.codeOption = 'buy';
  if (!['yes', 'no'].includes(out.repayFreeMonths)) out.repayFreeMonths = 'yes';
  for (const k of ['goLiveWeeks', 'designRounds', 'uptimeTarget', 'uptimeCreditPercent', 'normalResponseDays', 'priceCapPercent', 'nonSolicitMonths', 'planCMinMonthly', 'planCExitMinMonthly', 'closureExitMonths', 'supportHoursMonth', 'urgentHours', 'appWorkPrice', 'monthlyFee', 'orderFeeCap', 'freeMonths', 'domainTransferFee', 'codeBuyoutFee', 'codeFreeAfterMonths', 'appTransferFee', 'hourlyRate', 'allInPercent', 'allInPeakPercent', 'setupFee', 'planFee', 'setupRecoveryPence', 'orderFeePence', 'orderFeePercent', 'minimumTermMonths', 'noticeDays', 'paymentDays']) {
    out[k] = out[k].replace(/[£p%,\s]/gi, '');
    if (out[k] && !/^\d+(\.\d{1,2})?$/.test(out[k])) out[k] = '';
  }
  if (out.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(out.startDate)) out.startDate = '';
  return out;
}

export function missingFields(a) {
  const req = a.plan === 'C'
    ? { ...Object.fromEntries(Object.entries(REQUIRED_FIELDS).filter(([k]) => k !== 'planFee')), allInPercent: 'Plan C commission' }
    : REQUIRED_FIELDS;
  return Object.entries(req).filter(([k]) => !String(a[k] ?? '').trim()).map(([, label]) => label);
}

/* ---------- text helpers ---------- */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const blank = '<span class="ag-blank">[to be completed]</span>';
const f = (v) => (String(v ?? '').trim() ? esc(v) : blank);
const money = (v) => (String(v ?? '').trim() ? `£${Number(v).toLocaleString('en-GB', { minimumFractionDigits: Number(v) % 1 ? 2 : 0, maximumFractionDigits: 2 })}` : blank);
const pence = (v) => (String(v ?? '').trim() ? `${esc(v)}p` : blank);
const list = (text) => {
  const items = String(text ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  return items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p>None.</p>';
};
const paras = (text) => String(text ?? '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  .map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
export function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

const ul = (items) => `<ul>${items.filter(Boolean).map((i) => `<li>${i}</li>`).join('')}</ul>`;

/**
 * The full agreement as HTML (plain-English version, Plans A, B and C).
 * Every value is escaped. Sections that don't apply to the chosen plan are left out
 * and the rest are numbered in order.
 */
export function renderAgreement(input, { reference = '' } = {}) {
  const a = cleanAgreement(input);
  const plan = a.plan;
  const isC = plan === 'C';
  const AB = !isC;
  const brand = esc(a.providerTradingAs || 'XTRIO');
  const rest = a.clientTradingName ? esc(a.clientTradingName) : 'the Restaurant';
  const individual = a.clientType === 'individual';
  const domain = a.clientDomain ? esc(a.clientDomain) : "the Restaurant's website";
  const devUrl = a.clientDomain ? `${esc(a.clientDomain)}/dev` : "the website's /dev page";
  const yearly = a.planFeePeriod !== 'month';
  const allIn = `${f(a.allInPercent)}%`;
  const allInPeak = a.allInPeakPercent ? `${esc(a.allInPeakPercent)}%` : allIn;
  const delivery = a.feeIncludesDelivery === 'yes' ? 'including the delivery charge' : 'on the food total only, not the delivery charge';

  // Sections in order; each is [key, title, body(ref)]. ref(key) gives a section's number.
  const S = [];
  const add = (key, title, body) => S.push({ key, title, body });

  const feesLine = isC
    ? `Setup fee ${money(a.setupFee)}, then ${allIn} commission (${allInPeak} at peak times), minimum ${money(a.planCMinMonthly)} a month. No yearly fee.`
    : `Setup fee ${money(a.setupFee)}${plan === 'B' ? ` (paid off at up to ${pence(a.setupRecoveryPence)} per card order)` : ''}, then ${yearly ? `${money(a.planFee)} a year` : `${money(a.monthlyFee)} a month`} plus ${pence(a.orderFeePence)} + ${f(a.orderFeePercent)}% per online order${a.orderFeeCap ? ` (capped at ${money(a.orderFeeCap)} a month)` : ''}.`;
  add('glance', 'At a glance', (ref) => `
    <p>A short summary. The full terms below are what count.</p>
    <table class="ag-table">
      <tr><th>Plan</th><td>Plan ${plan}: ${isC ? 'All-in-one (website, apps, phone orders, kitchen link, marketing)' : plan === 'B' ? 'website and ordering, no setup fee upfront' : 'website and ordering, setup fee upfront'}</td></tr>
      <tr><th>What it costs</th><td>${feesLine}</td></tr>
      <tr><th>How long</th><td>${f(a.minimumTermMonths)} months, then renews each year. ${f(a.noticeDays)} days' notice to end (section ${ref('ending')}).</td></tr>
      <tr><th>What the Developer promises</th><td>Live within ${f(a.goLiveWeeks)} weeks of getting the menu and content; ${f(a.uptimeTarget)}% uptime or a credit; urgent faults looked at within ${f(a.urgentHours)} hours; prices only rise once a year, capped (section ${ref('prices')}).</td></tr>
      <tr><th>Your data</th><td>Customer and order data belongs to the Restaurant. A full copy is free at any time and when the agreement ends (section ${ref('owns')}).</td></tr>
      <tr><th>No hidden costs</th><td>Running costs and third-party costs are listed (sections ${isC ? ref('costs') : ref('fee')} and ${ref('third')}). Anything else is quoted and agreed in writing first.</td></tr>
    </table>`);

  add('parties', 'Who this is between', () => `
    <table class="ag-table">
      <tr><th>The Developer ("${brand}")</th><td>${f(a.providerName)}, trading as ${brand}, web development services<br>${f(a.providerAddress)}<br>${f(a.providerEmail)}${a.providerWebsite ? ` · ${esc(a.providerWebsite)}` : ''}</td></tr>
      <tr><th>The Restaurant</th><td>${individual
        ? `${f(a.clientLegalName)}, personally${a.clientTradingName ? `, trading as ${esc(a.clientTradingName)}` : ''}`
        : `${f(a.clientLegalName)}${a.clientCompanyNumber ? `, company number ${esc(a.clientCompanyNumber)}` : ''}${a.clientTradingName && a.clientTradingName !== a.clientLegalName ? `, trading as ${esc(a.clientTradingName)}` : ''}`}
        <br>${individual ? 'Address' : 'Registered address'}: ${f(a.clientRegisteredAddress)}${a.clientTradingAddress ? `<br>Business address: ${esc(a.clientTradingAddress)}` : ''}</td></tr>
      <tr><th>Restaurant contact</th><td>${f(a.clientSignatoryName)}${a.clientSignatoryPosition ? `, ${esc(a.clientSignatoryPosition)}` : ''}<br>${f(a.clientEmail)}${a.clientPhone ? ` · ${esc(a.clientPhone)}` : ''}</td></tr>
      <tr><th>Website</th><td>${a.clientDomain ? esc(a.clientDomain) : 'To be agreed'}</td></tr>
      <tr><th>Start date</th><td>${a.startDate ? esc(formatDate(a.startDate)) : blank}</td></tr>
    </table>`);

  add('provides', 'What the Developer provides', (ref) => `
    ${list(a.services)}
    <table class="ag-table">
      <tr><th>Small changes included</th><td>${f(a.supportHoursMonth)} hours a month</td></tr>
      <tr><th>Support hours</th><td>${f(a.supportTimes)}</td></tr>
      <tr><th>Urgent faults looked at within</th><td>${f(a.urgentHours)} hours</td></tr>
    </table>
    ${ul([
      `Setting up: the Developer aims to have the system live within ${f(a.goLiveWeeks)} weeks of receiving the menu, prices, photos and logins it needs. ${f(a.designRounds)} rounds of design changes are included before go-live. The Restaurant checks and approves the site before it goes live.`,
      `New features or big changes are not included. They are quoted and agreed in writing first (section ${ref('changes')}).`,
      isC
        ? `Phone apps (App Store and Google Play) are included in Plan C (section ${ref('plan')}).`
        : `Phone apps (App Store and Google Play): not included in the yearly fee. The Restaurant pays the store accounts in its own name (Apple Developer Program about £79 a year, Google Play a one-off fee of about £20). The Developer's work to build, publish and update the apps is a separate price, agreed in writing first${a.appWorkPrice ? `: ${money(a.appWorkPrice)}` : ''}.`,
    ])}`);

  add('plan', `Your plan: Plan ${plan}`, (ref) => {
    if (plan === 'A') return `<p><b>Plan A: setup fee paid upfront.</b> The setup fee of ${money(a.setupFee)} is paid on signing. Then the yearly (or monthly) fee in section ${ref('fee')} and the commission in section ${ref('commission')}.</p>`;
    if (plan === 'B') return `<p><b>Plan B: no setup fee upfront.</b> The setup fee of ${money(a.setupFee)} is paid off through an extra charge of up to ${pence(a.setupRecoveryPence)} on each card order until it is fully paid. Then the yearly (or monthly) fee in section ${ref('fee')} and the commission in section ${ref('commission')}. Any setup fee not yet paid off becomes due if the agreement ends.</p>`;
    return `<p><b>Plan C: All-in-one, A to Z.</b> The setup fee of ${money(a.setupFee)} is paid on signing. Then commission only: no yearly or monthly fee. Plan C includes everything in section ${ref('provides')}, plus:</p>
    ${ul([
      'Website and phone apps (App Store and Google Play), with loyalty and offers.',
      `XTRIO phone order service (section ${ref('phone')}): when the Restaurant is busy or does not answer, calls pass to XTRIO staff, who take the order and send it to the kitchen.`,
      'Kitchen screen or printer link, so web, app and phone orders arrive in one place.',
      `Card payments through Stripe, paid to the Restaurant (section ${ref('payments')}).`,
      'Marketing: Google Business profile, text and email offers to past customers, and win-back of customers who have stopped ordering.',
      'A monthly report of orders, sales, calls handled and money saved compared with delivery apps.',
    ])}
    <table class="ag-table">
      <tr><th>Commission on every order</th><td>${allIn}</td></tr>
      <tr><th>Peak commission (Fridays, Saturdays, and after 10pm)</th><td>${allInPeak}</td></tr>
    </table>
    ${ul([
      'Commission is charged on every order placed through the website or app, and every phone order taken by XTRIO staff. Calls the Restaurant answers itself, dine-in, table QR, till and walk-in orders are free.',
      `Commission is worked out on the total the customer pays, ${delivery}. If a whole order is refunded or cancelled, the commission on it is given back.`,
      `Stripe card fees are included: the Restaurant pays no more than the commission above on a card order. ${brand} reduces its fee on each card order by the Stripe fee for that order.`,
      'There is no monthly cap or free period on Plan C.',
      a.planCMinMonthly && Number(a.planCMinMonthly) > 0 ? `Minimum commission: ${money(a.planCMinMonthly)} a month, from the first full month after the system goes live. If the commission in a month is less than this, the Developer invoices the difference.` : '',
      `Plan C needs a lot of work from the Developer at the start (website, apps, phone service, kitchen link and marketing set-up), which is paid back through commission over the minimum term. That is why leaving early has the charge in section ${ref('ending')}.`,
    ])}`;
  });

  if (AB) {
    add('fee', 'Yearly fee and running costs', () => `
      <table class="ag-table">
        <tr><th>Yearly fee (paid in advance)</th><td>${money(a.planFee)}${yearly ? ' <b>(chosen)</b>' : ''}</td></tr>
        <tr><th>Or monthly</th><td>${money(a.monthlyFee)} a month${!yearly ? ' <b>(chosen)</b>' : ''}</td></tr>
      </table>
      ${ul([`Paid on the start date and each ${yearly ? 'year' : 'month'} after, within ${f(a.paymentDays)} days of the invoice.`])}
      <p>Running costs paid by the Restaurant, directly or passed on at cost with receipts (not part of the yearly fee):</p>${list(a.runningCosts)}`);
    add('commission', 'Commission on online orders', () => `
      <table class="ag-table">
        <tr><th>Fixed fee per online order</th><td>${pence(a.orderFeePence)}</td></tr>
        <tr><th>Plus percentage of order total</th><td>${f(a.orderFeePercent)}%</td></tr>
        <tr><th>Monthly cap</th><td>${a.orderFeeCap ? `${money(a.orderFeeCap)} in one calendar month` : 'No cap'}</td></tr>
        <tr><th>Free period (no commission)</th><td>${a.freeMonths && Number(a.freeMonths) > 0 ? `First ${esc(a.freeMonths)} months` : 'None'}</td></tr>
      </table>
      ${ul([
        'An online order is one placed through the website or app for delivery or collection (card or cash). No commission on dine-in, table QR, till, phone or walk-in orders. No online orders means no commission.',
        `Commission is worked out on the total the customer pays, ${delivery}.`,
        'If a whole order is refunded or cancelled, the commission on it is given back.',
      ])}`);
  } else {
    add('costs', 'Running costs', () => `<p>Running costs paid by the Restaurant, directly or passed on at cost with receipts:</p>${list(a.runningCosts)}<p>On Plan C, ${brand} pays the cost of its own phone staff and phone system.</p>`);
    add('phone', 'XTRIO phone order service', (ref) => ul([
      `How it works: the Restaurant's phone rings first. If nobody answers within about 3 rings, or the line is busy, the call passes to XTRIO staff. The Restaurant asks its phone provider to set up "divert on busy or no answer" to the number ${brand} gives it.`,
      `Service hours: ${f(a.callHours)}.`,
      "XTRIO staff take the order using the Restaurant's menu and prices, read it back to the customer, and send it straight to the kitchen screen or printer, marked as a phone order.",
      'Card payments by phone: staff never write down or keep card numbers. The customer pays by a secure Stripe payment link sent by text, or pays cash on delivery or collection.',
      'Calls may be recorded for training and to settle disputes. Customers hear a short message saying so. Recordings are kept for 90 days, then deleted.',
      `Mistakes: if XTRIO staff take an order wrongly, ${brand} gives back the commission on it and pays the cost of remaking it, up to the order value.`,
      `Allergies: staff pass on any allergy the customer mentions and never guess. Allergy information comes from the Restaurant's menu (section ${ref('part')}).`,
      "Limits: XTRIO staff aim to answer every diverted call, but cannot promise to when many calls come at once or the phone network fails. XTRIO is not responsible for calls that are not diverted, for orders the kitchen cannot make, or for the food, delivery or the customer's payment. XTRIO's responsibility for a phone order is limited to what is set out under Mistakes above.",
    ]));
  }

  add('payments', 'How payments and commission are paid', () => ul([
    `Card orders: the Restaurant links its own Stripe account to the Developer's Stripe Connect platform. On each card order, Stripe takes the commission${plan === 'B' ? ' and the setup charge' : ''} automatically as an application fee and pays the rest to the Restaurant's bank.`,
    `The Restaurant is the seller ("merchant of record"). It is responsible for its own Stripe account, refunds, disputes and chargebacks${AB ? ', and Stripe fees' : ''}.`,
    `Cash orders (online orders${isC ? ', and phone orders taken by XTRIO' : ''}): the Developer sends a monthly invoice, paid within ${f(a.paymentDays)} days.`,
    'Both sides can see every order and fee in the admin panel and in Stripe.',
    `The Developer is not currently VAT registered, so no VAT is charged. If that changes, VAT is added from the date of registration and the Restaurant is told in writing.`,
  ]));

  add('service', 'Service levels and support', () => ul([
    `Uptime: the Developer aims to keep the online ordering system available ${f(a.uptimeTarget)}% of each month, not counting planned maintenance (done at quiet times, with notice where possible) and problems outside its control (section ${ref('force')}).`,
    `Credit: if uptime falls below that in a month, the Restaurant gets a credit of ${f(a.uptimeCreditPercent)}% of that month's fees${isC ? ' and commission' : ''}, taken off the next bill, if it asks within 30 days. This credit is the Restaurant's remedy for that downtime, unless section ${ref('ending')} lets it end the agreement.`,
    `Faults: urgent faults (customers cannot order or pay) are looked at within ${f(a.urgentHours)} hours during support hours (${f(a.supportTimes)}). Other requests are answered within ${f(a.normalResponseDays)} working days.`,
    'Backups and security: the system is backed up every day and backups are kept for at least 30 days. The site uses SSL (https). Card details are handled by Stripe and never stored by the Developer.',
    'Updates: the Developer keeps the software and hosting up to date and may improve the system over time, as long as the Restaurant does not lose features it relies on without being told first.',
  ]));

  add('changes', 'Changes and new work', () => ul([
    `Small changes: up to ${f(a.supportHoursMonth)} hours a month are included. Unused hours do not carry over.`,
    `Bigger changes or new features: the Restaurant asks by email or WhatsApp. The Developer replies with the price and timing. Work starts only when the Restaurant agrees in writing. Unless a fixed price is agreed, extra work is ${money(a.hourlyRate)} an hour.`,
    'Changes by others: if the Restaurant, or anyone it asks, changes the website code, hosting or settings and something breaks, the Developer can charge the hourly rate to fix it.',
  ]));

  add('third', 'Third-party services', () => ul([
    'The system uses services run by other companies, mainly Stripe (payments), Hostinger (hosting), Twilio (calls and texts), Apple and Google (app stores and maps) and a postcode lookup service. The Restaurant agrees to their terms where it needs its own account (for example Stripe and the app stores).',
    `The Developer chooses reliable providers and manages them, but is not responsible for their outages, decisions (for example an app store rejecting an update) or price changes. Their price rises can be passed on as in section ${ref('prices')}.`,
    `Stripe fees are charged by Stripe directly${isC ? ' and on Plan C are included in the commission' : ' to the Restaurant'}.`,
  ]));

  add('late', 'Late payment and pausing the service', () => ul([
    `If a bill is more than 30 days late, the Developer can pause support${isC ? ' and the phone order service' : ''} until it is paid, after 7 days' written notice. The website stays on for at least 30 more days.`,
    'Late payment interest: the Developer may charge interest on late bills at 8% a year above the Bank of England base rate, as UK law allows for business debts.',
  ]));

  add('prices', 'Price changes', () => ul([
    `Prices are fixed for the first ${f(a.minimumTermMonths)} months.`,
    `After that, the Developer can change its prices once a year, at renewal, with at least 30 days' written notice. A rise is limited to the UK Consumer Prices Index (CPI) rise for the last 12 months plus ${f(a.priceCapPercent)}%.`,
    'Costs charged by other companies (for example domain, hosting, texts, calls, app stores) can go up when theirs do, at cost, with receipts and 30 days\' notice.',
    'If the Restaurant does not accept a price rise, it can end the agreement at renewal without any early exit charge.',
  ]));

  add('term', 'How long this lasts', () => ul([
    `Starts on the start date and lasts ${f(a.minimumTermMonths)} months, then renews by itself for another 12 months each year, unless either side ends it.`,
    'Changing plan: the Restaurant can move to another plan at renewal, or sooner if both agree in writing. On moving from Plan B, any setup fee not yet paid off is paid first.',
  ]));

  add('ending', 'Ending the agreement', (ref) => {
    const term = f(a.minimumTermMonths);
    const early = [
      AB && yearly ? 'Plans A and B, paying yearly: the yearly fee already paid is kept, and nothing more is due for that year.' : '',
      AB && !yearly ? `Plans A and B, paying monthly: the monthly fees for the rest of the first ${term} months.` : '',
      plan === 'B' ? 'Plan B: any setup fee not yet paid off.' : '',
      AB && a.repayFreeMonths === 'yes' && Number(a.freeMonths) > 0 ? `Free months: the commission that would have been charged in the first ${esc(a.freeMonths)} free months, worked out from the order records.` : '',
      isC ? `Plan C early exit fee: the Restaurant's average monthly commission (over the last 3 full months, or since going live if shorter) multiplied by the months left in the first ${term} months, and at least ${money(a.planCExitMinMonthly)} for each month left.` : '',
      'Any unpaid bills and commission up to the end date.',
    ];
    return `${ul([
      `Notice to end: ${f(a.noticeDays)} days, in writing (email is fine). Notice given in the first ${term} months cannot end the agreement before the end of those months, except as below.`,
      'Either side can end it straight away if the other seriously breaks this agreement and does not fix it within 14 days of being told.',
      'The setup fee is not refunded once the work has started.',
    ])}
    <p><b>Leaving early.</b> If the Restaurant ends the agreement before the end of the first ${term} months (or the Developer ends it because the Restaurant seriously broke it), the Restaurant pays:</p>
    ${ul(early)}
    ${ul([
      `These are due within ${f(a.paymentDays)} days of the invoice. Late payment interest applies as in section ${ref('late')}.`,
      'Why: the Developer does most of the work and takes on most of the cost at the start, and recovers it over the first term. Both sides agree these amounts are a fair way to protect that, and are not a penalty.',
    ])}
    <p><b>Fair exits.</b></p>
    ${ul([
      'No early exit charge if the Restaurant ends the agreement because the Developer seriously broke it and did not fix it within 14 days of being told. Any yearly fee paid for unused months is then refunded.',
      `If the business closes for good (stops trading and does not reopen at the premises or under the same name within 6 months), the early exit charge is capped at ${f(a.closureExitMonths)} months' worth, plus any unpaid setup fee and bills.`,
      'The exit and transfer charges below are only for things the Restaurant asks for.',
    ])}`;
  });

  add('exit', 'Exit and transfer charges', () => `
    <p>These are only charged if the Restaurant asks for them. They are paid before the transfer, on top of any unpaid bills, commission and (if ending in the first year) the rest of the year's fee.</p>
    <table class="ag-table">
      <tr><th>Domain name transfer</th><td>${money(a.domainTransferFee)} per domain</td></tr>
      <tr><th>Copy of the website code and design</th><td>${a.codeOption === 'buy' ? `${money(a.codeBuyoutFee)}${a.codeFreeAfterMonths ? `, or free after ${esc(a.codeFreeAfterMonths)} months on a plan` : ''}` : 'Not available: the site is switched off after the notice period'}</td></tr>
      <tr><th>Moving the apps to the Restaurant's own App Store / Google Play</th><td>${money(a.appTransferFee)} per app</td></tr>
      <tr><th>Help moving to a new provider, or other extra work</th><td>${money(a.hourlyRate)} an hour, agreed before it starts</td></tr>
      <tr><th>Customer, order and menu data (CSV), removing the phone divert</th><td>Free</td></tr>
    </table>
    <p>Transfers are done within 14 days after everything owed has been paid.</p>`);

  add('owns', 'Who owns what', (ref) => ul([
    `Domain name: belongs to the Restaurant. While this agreement runs, the Developer registers and manages it in its own account so it can run the site. When the Restaurant asks, the Developer moves it to the Restaurant (or its new provider) within 14 days, once all bills and the domain transfer fee in section ${ref('exit')} are paid.`,
    `If the Restaurant asks to move the domain before the first ${f(a.minimumTermMonths)} months are up, this counts as ending early. Before the move it pays: unpaid bills and commission to date${AB ? ", the rest of the year's fee if paying monthly (a yearly fee paid is not refunded)" : ''}${plan === 'B' ? ', any setup fee not yet paid off' : ''}, and the domain transfer fee.`,
    'Customer and order data: belongs to the Restaurant. When the agreement ends, the Developer gives a full copy within 14 days, free of charge, then deletes their copy within 30 days.',
    `Website and app code: belongs to the Developer. While this agreement runs, the Restaurant may use it. ${a.codeOption === 'buy' ? `When it ends, the Restaurant may buy a copy for the price in section ${ref('exit')}.` : 'When it ends, no copy of the code is given and the site is switched off after the notice period.'}`,
    'Logo, photos, menu and texts made for or given by the Restaurant belong to the Restaurant.',
    isC ? "Phone number: the number customers call stays the Restaurant's. When the agreement ends, the Restaurant removes the call divert." : '',
  ]));

  add('gdpr', 'Customer data and GDPR (data processing agreement)', (ref) => `
    <p>The Restaurant is the data controller: the customer data is theirs. The Developer is the data processor (UK GDPR Article 28). This section is the written data processing agreement between them.</p>
    ${ul([
      `What is processed: customers' names, phone numbers, email and delivery addresses, order history, payment status (card details are held by Stripe, never by the Developer)${isC ? ', phone call records and marketing choices' : ''}, and staff logins. It is processed to take, deliver and support orders, for as long as this agreement runs plus the return and deletion period below.`,
      `Instructions: the Developer only uses customer data to run, support and improve the website and apps${isC ? ', the phone order service and marketing' : ''}, as set out in this agreement, and follows the Restaurant's written instructions about it.`,
      `Confidentiality: the Developer, and anyone working for the Developer${isC ? ' (including phone staff)' : ''}, keeps the data private. It is never sold, shared or used for anything else.`,
      'Security: the Developer keeps data safe (strong passwords, secure hosting, backups, access only for people who need it).',
      'Data breach: if the Developer finds a data breach, it tells the Restaurant without delay, and within 72 hours at the latest, with what it knows.',
      'Other providers: the Developer uses these trusted providers to run the service: Hostinger (hosting), Stripe (payments), Twilio (calls), text message and postcode services. It tells the Restaurant before adding a new one, and the Restaurant may object for a good reason. The Developer stays responsible for them and makes them follow the same data rules.',
      'Outside the UK: data is kept in the UK or EEA where possible. If a provider handles it elsewhere, the Developer makes sure legal safeguards approved under UK law are in place (for example the UK International Data Transfer Addendum).',
      isC ? 'Marketing: texts and emails are only sent to customers who have agreed to receive them, and every message has a way to unsubscribe.' : '',
      'Helping the Restaurant: the Restaurant keeps its privacy notice up to date and answers customer data requests. The Developer helps with these, and with any breach, when asked.',
      'Proof: the Developer gives the Restaurant the information it reasonably needs to show this section is being followed.',
      `At the end: the Developer returns a full copy of the data and then deletes its own copies, as in section ${ref('owns')}, unless the law says it must keep something.`,
    ])}`);

  add('limits', 'Limits of responsibility', (ref) => ul([
    'Nothing in this agreement limits responsibility for death or injury caused by carelessness, for fraud, or for anything else the law does not allow to be limited.',
    "Neither side is responsible to the other for lost profit, lost orders, lost business or goodwill, or indirect losses.",
    `Each side's total responsibility to the other in any 12 months is limited to the total fees and commission paid and payable in those 12 months. This limit does not apply to the Restaurant's duty to pay the Developer's bills, or to the cover in section ${ref('part')}.`,
    "The Developer is not responsible for the Restaurant's own content (prices, menu, allergy information, offers, photos, texts), or for anything done by the Restaurant's staff, riders or anyone else the Restaurant gives a login to.",
    `The Developer does its best to keep the system running and fixes faults quickly, but cannot promise it will never go down. The uptime credit in section ${ref('service')} is the remedy for downtime.`,
  ]));

  add('force', 'Events outside our control', () => ul([
    'Neither side is responsible for a delay or failure caused by something outside its reasonable control, such as a failure of the internet, power, phone networks or a major provider (for example Stripe or Hostinger) that it did not cause, extreme weather, fire, flood, pandemic or government action.',
    'The side affected tells the other as soon as it can and does what it reasonably can to keep going. If the problem lasts more than 30 days, either side can end the agreement with no early exit charge.',
  ]));

  add('part', "The Restaurant's part", (ref) => ul([
    `Keep prices, menu, allergy information and opening hours correct in the admin panel (or tell the Developer).${isC ? ' Tell XTRIO straight away about items sold out, closures and changes to opening hours, so phone staff do not take orders the kitchen cannot make.' : ''}`,
    'Give the Developer the menu, photos, logins and approvals it needs, in good time.',
    'Content: the Restaurant has the right to use everything it gives the Developer (logo, photos, menu, texts), and it is accurate and lawful.',
    'Laws: follow food safety, allergy, licensing (including alcohol), trading standards and consumer laws, and hold the registrations the business needs.',
    'Fair use: not use the system to sell anything illegal, to send spam, or in a way that harms the system or other people.',
    'Keep admin passwords and staff PINs private, and tell the Developer straight away if a login may have been misused.',
    `No getting round the commission: while this agreement runs, the Restaurant will not switch online payments to another Stripe account or payment service, or turn off or reduce the commission, without the Developer's written agreement.${isC ? ` It will not remove the call divert without giving notice under section ${ref('ending')}.` : ''}`,
    "Cover: if anyone makes a claim against the Developer because of the Restaurant's content, food, service or breaking these laws, the Restaurant covers the Developer's reasonable costs.",
  ]));

  add('confidential', 'Confidentiality', () => ul([
    "Each side keeps the other's private business information (such as prices, sales figures, customer data, logins and how the system works) confidential, and only uses it for this agreement.",
    "This does not apply to information that is already public, or that the law, a court or a regulator requires to be shared.",
    'This continues for 3 years after the agreement ends (and for as long as needed for customer data and logins).',
  ]));

  add('access', 'Developer access and testing', (ref) => ul([
    `Written permission: by signing, the Restaurant gives ${brand} written permission to access the website, admin panel, staff apps, hosting, database and payment settings for the work in this agreement. This is the permission the Computer Misuse Act 1990 needs. It lasts until access is removed as below.`,
    `Developer login: ${brand} keeps its own developer login (at ${devUrl}) with full access.`,
    `Access at any time: ${brand} may log in at any time, without asking or telling the Restaurant first, to look after the site, fix faults, test and build new features.`,
    `Access log: the website keeps a log of each developer login (date and time). ${brand} shows it to the Restaurant on request.`,
    `Test accounts: ${brand} may keep test accounts for every type of user (for example admin, till, kitchen, rider and customer) and place test orders to any address.`,
    "Test data only: testing uses made-up names, phone numbers and addresses, and Stripe test mode or no payment at all. Real customers' details are never used for testing.",
    "Test orders kept apart: test orders are marked as tests and kept apart from real orders. They are not sent to the kitchen or riders as real orders, no real money is taken, and they do not count in the Restaurant's sales, reports, stamp cards or commission.",
    "Not shown in Admin: the developer login and test accounts do not appear in the Restaurant's Admin or staff list. The Restaurant knows about them and agrees to them by signing this agreement.",
    `Confidentiality: ${brand} only looks at customer and order data when the work needs it, and follows section ${ref('gdpr')}. ${brand} keeps its login details safe and is responsible for anything done with them.`,
    `When the agreement ends: the Restaurant can ask in writing for ${brand}'s access to be removed. ${brand} then removes its developer login and test accounts within 7 days, after the handover in section ${ref('owns')}, and confirms this in writing.`,
  ]));

  add('staff', 'Staff', () => ul([
    `While this agreement runs and for ${f(a.nonSolicitMonths)} months after it ends, neither side will hire or try to hire anyone who worked for the other side on this work${isC ? ' (including XTRIO phone staff)' : ''}, without the other side's written agreement. Normal job adverts that someone answers on their own are fine.`,
  ]));

  add('disputes', 'If there is a problem', () => ul([
    'Talk first: either side can raise a problem in writing. Both sides will try in good faith to sort it out within 14 days, with the owner of each business involved.',
    'Mediation: if that does not work, either side can suggest mediation with an independent mediator (for example through CEDR or the Civil Mediation Council), with the cost shared equally. Nobody has to agree to mediation, but both sides will consider it before going to court.',
    'Courts: either side can go to court at any time to recover unpaid bills or to protect its rights urgently.',
  ]));

  add('identity', 'Identity check', () => ul([
    'Before signing, the person signing for the Restaurant uploads a clear photo or scan of their passport or UK driving licence (photo card). The name on it must match the name they sign with.',
    'They may also upload a proof of address dated in the last 3 months (for example a utility bill, bank or council tax letter), which the Developer may ask for if the ID does not show a current address.',
    'This is so the Developer knows who it is contracting with, can confirm they are entitled to sign, and can recover unpaid bills if needed. The agreement cannot be signed online without it.',
    `The Developer keeps these documents private and secure, only uses them for this purpose, and deletes them 6 years after the agreement ends (the time UK law allows for contract claims), unless a dispute is still open. For these documents the Developer is the data controller, and the signer has their usual UK data protection rights (for example to see what is held).`,
    'If the details given turn out to be false, the Developer can end the agreement straight away, and the person who signed is personally responsible for any money owed.',
  ]));

  add('general', 'General', (ref) => ul([
    'Any change to this agreement must be in writing and agreed by both. This agreement is the whole agreement between the two sides about this work.',
    `Notices: formal notices are sent by email to the addresses in section ${ref('parties')}. WhatsApp is fine for day-to-day requests but is not formal notice.`,
    `Who signs: the person signing for the Restaurant confirms they are entitled to sign this agreement for the business, and to connect its domain and Stripe account. ${individual ? 'As the agreement is with them personally, they are personally responsible for it, including paying, even if the business is owned by or later run through someone else.' : 'If they are not, they are personally responsible for it.'} The Restaurant tells the Developer within 14 days if it stops running the business or the business changes hands.`,
    'Transfer: the Restaurant cannot pass this agreement to someone else (for example on a sale of the business) without the Developer\'s written agreement, which will not be unreasonably refused. The Developer can pass it to a company it owns or controls, after telling the Restaurant in writing.',
    'Signing online: both sides agree this agreement can be signed electronically, that an electronic signature is as valid as a handwritten one, and that the Developer\'s record of signing is evidence of it.',
    'Severance and waiver: if a court finds part of this agreement unenforceable, the rest still applies. Not enforcing a right straight away does not mean giving it up.',
    'Only the two sides to this agreement can enforce it (no rights for anyone else under the Contracts (Rights of Third Parties) Act 1999).',
    'Partnership: this agreement does not make the two sides partners, and neither can make commitments for the other.',
    'What continues after the end: the sections on payments owed, exit charges, ownership, data, confidentiality, responsibility, staff and disputes keep applying after the agreement ends.',
    'This agreement is under the law of England and Wales, and the courts of England and Wales deal with any dispute.',
  ]));

  if (a.specialTerms) add('special', 'Special terms', () => `<p>These special terms apply and take priority over the rest of this agreement where they differ:</p>${paras(a.specialTerms)}`);

  const num = Object.fromEntries(S.map((x, i) => [x.key, i + 1]));
  const ref = (k) => num[k] ?? '?';
  return `
<article class="agreement">
  <header class="ag-head">
    <p class="ag-kicker">Service agreement${reference ? ` · Ref. ${esc(reference)}` : ''} · Plan ${plan}</p>
    <h1>Service Agreement</h1>
    <p class="ag-sub">Between ${brand} (web developer) and ${rest} (restaurant). Plain-English agreement. Both sides keep a signed copy.</p>
  </header>
  ${S.map((x, i) => `<section><h2>${i + 1}. ${esc(x.title)}</h2>${x.body(ref)}</section>`).join('\n  ')}
</article>`;
}
