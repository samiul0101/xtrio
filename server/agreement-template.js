// Client service agreement: fields, defaults and the agreement text.
// Shared by the server (what the client signs) and the admin (live preview).
// Plain ES module with no imports, so the browser can use it too.

export const AGREEMENT_VERSION = '2026-12-a';

export const DEFAULT_SERVICES = [
  'A branded ordering website for the Client, with menu, basket, checkout, collection and delivery options, and order tracking',
  'An installable mobile web app (and native app store listings where included in the Order Details)',
  'Card payments into the Client\'s own Stripe account through Stripe Connect',
  'An order management screen for the kitchen, with notifications for new orders',
  'Hosting, SSL certificate, security updates and backups of the Platform',
  'Reasonable menu, price and opening-hours updates on request',
  'Email and WhatsApp support during Business Hours',
].join('\n');

export const DEFAULT_RUNNING_COSTS = [
  'Domain name registration and renewal',
  'SMS and text message charges',
  'Native app store developer accounts (Apple and Google), if used',
  'Any third-party service the Client asks XTRIO to connect (for example delivery or printer services)',
].join('\n');

/** Fields of an agreement, with defaults for a new one. */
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
  // Commercial terms
  plan: 'A', // A = setup fee upfront, B = setup fee recovered per card order, C = all-in-one, commission only
  allInPercent: '9', // Plan C commission on every order
  allInPeakPercent: '10', // Plan C commission on Fri/Sat and after 10pm
  callHours: "The Client's opening hours",
  setupFee: '',
  setupRecoveryPence: '20',
  orderFeePence: '30',
  orderFeePercent: '3',
  planFee: '299',
  planFeePeriod: 'year',
  startDate: '',
  // Exit and transfer charges (only when the client asks for them)
  domainTransferFee: '50',
  codeBuyoutFee: '995',
  codeFreeAfterMonths: '36',
  appTransferFee: '250',
  hourlyRate: '25',
  minimumTermMonths: '12',
  noticeDays: '30',
  paymentDays: '14',
  services: DEFAULT_SERVICES,
  runningCosts: DEFAULT_RUNNING_COSTS,
  specialTerms: '',
};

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
  for (const k of ['domainTransferFee', 'codeBuyoutFee', 'codeFreeAfterMonths', 'appTransferFee', 'hourlyRate', 'allInPercent', 'allInPeakPercent', 'setupFee', 'planFee', 'setupRecoveryPence', 'orderFeePence', 'orderFeePercent', 'minimumTermMonths', 'noticeDays', 'paymentDays']) {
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

/** The full agreement as HTML. Every value is escaped. */
export function renderAgreement(input, { reference = '' } = {}) {
  const a = cleanAgreement(input);
  const xtrio = `${f(a.providerName)} trading as ${f(a.providerTradingAs || 'XTRIO')}`;
  const individual = a.clientType === 'individual';
  const client = individual
    ? `${f(a.clientLegalName)}, an individual running the business in their own name`
    : a.clientCompanyNumber
      ? `${f(a.clientLegalName)}, a company registered in England and Wales with company number ${esc(a.clientCompanyNumber)}`
      : f(a.clientLegalName);
  const trading = a.clientTradingName && a.clientTradingName !== a.clientLegalName ? `, trading as ${esc(a.clientTradingName)}` : '';
  const period = a.planFeePeriod === 'month' ? 'month' : 'year';
  const orderFee = `${pence(a.orderFeePence)} plus ${f(a.orderFeePercent)}%`;
  const min = f(a.minimumTermMonths);
  const notice = f(a.noticeDays);
  const pay = f(a.paymentDays);

  const isC = a.plan === 'C';
  const allIn = `${f(a.allInPercent)}%`;
  const allInPeak = a.allInPeakPercent ? `${esc(a.allInPeakPercent)}%` : allIn;
  const planClause = isC
    ? `<p><b>Plan C (all-in-one, commission only).</b> The Setup Fee of ${money(a.setupFee)} is payable on signing. There is no Plan Fee. Instead of the Order Fee, a commission of ${allIn} of the order total applies to every Online Order and every Phone Order, rising to ${allInPeak} for orders placed on Fridays and Saturdays and after 10pm on any day. There is no monthly cap. Stripe's processing fees on Card Orders are included: XTRIO reduces its Application Fee on each Card Order by the Stripe fee on that order, so the Client pays no more than the commission on it. Orders the Client takes itself (calls it answers, dine-in, table and walk-in orders) are free.</p>`
    : a.plan === 'B'
    ? `<p><b>Plan B (setup fee spread over orders).</b> The Setup Fee of ${money(a.setupFee)} is not paid upfront. Instead, an extra charge of up to ${pence(a.setupRecoveryPence)} is added to the Application Fee on each Card Order until the Setup Fee has been paid in full. XTRIO will show the Client the balance still owed on request. Any balance still owed when this Agreement ends becomes payable at once.</p>`
    : `<p><b>Plan A (setup fee upfront).</b> The Setup Fee of ${money(a.setupFee)} is payable on signing this Agreement. XTRIO is not required to start work, or to make the Platform live, until it has been paid.</p>`;

  return `
<article class="agreement">
  <header class="ag-head">
    <p class="ag-kicker">Client service agreement${reference ? ` · Ref. ${esc(reference)}` : ''}</p>
    <h1>Website, ordering app and payments service agreement</h1>
    <p class="ag-sub">Between ${esc(a.providerTradingAs || 'XTRIO')} and ${f(a.clientTradingName || a.clientLegalName)}</p>
  </header>

  <section>
    <h2>Order Details</h2>
    <table class="ag-table">
      <tr><th>Provider ("XTRIO")</th><td>${xtrio}<br>${f(a.providerAddress)}<br>${f(a.providerEmail)}${a.providerWebsite ? ` · ${esc(a.providerWebsite)}` : ''}</td></tr>
      <tr><th>Client</th><td>${client}${trading}<br>${individual ? 'Address' : 'Registered or main address'}: ${f(a.clientRegisteredAddress)}${a.clientTradingAddress ? `<br>Trading address: ${esc(a.clientTradingAddress)}` : ''}</td></tr>
      <tr><th>Client contact</th><td>${f(a.clientSignatoryName)}${a.clientSignatoryPosition ? `, ${esc(a.clientSignatoryPosition)}` : ''}<br>${f(a.clientEmail)}${a.clientPhone ? ` · ${esc(a.clientPhone)}` : ''}</td></tr>
      <tr><th>Client website domain</th><td>${a.clientDomain ? esc(a.clientDomain) : 'To be agreed'}</td></tr>
      <tr><th>Plan</th><td>${isC ? 'Plan C: all-in-one (website, apps, phone order service, kitchen screen, marketing, monthly report), setup fee then commission only' : a.plan === 'B' ? 'Plan B: no upfront setup fee, setup fee recovered from card orders' : 'Plan A: setup fee paid upfront'}</td></tr>
      <tr><th>Setup Fee</th><td>${money(a.setupFee)}${a.plan === 'B' ? `, recovered at up to ${pence(a.setupRecoveryPence)} per Card Order` : ', payable on signing'}</td></tr>
      ${isC
        ? `<tr><th>Plan Fee</th><td>None</td></tr>
      <tr><th>Commission</th><td>${allIn} of the order total on every Online Order and Phone Order (${allInPeak} on Fridays, Saturdays and after 10pm), Stripe fees included, no monthly cap</td></tr>
      <tr><th>Phone order service hours</th><td>${f(a.callHours)}</td></tr>`
        : `<tr><th>Plan Fee</th><td>${money(a.planFee)} per ${period}</td></tr>
      <tr><th>Order Fee</th><td>${orderFee} of the order total, on every Online Order (card and cash), with no monthly cap</td></tr>`}
      <tr><th>Start Date</th><td>${a.startDate ? esc(formatDate(a.startDate)) : blank}</td></tr>
      <tr><th>Minimum Term</th><td>${min} months from the Start Date, then rolling until ended by either party on ${notice} days' written notice</td></tr>
      <tr><th>Payment terms</th><td>Invoices are due within ${pay} days</td></tr>
    </table>
    <p>All amounts are in pounds sterling. XTRIO is not currently registered for VAT, so no VAT is charged. If XTRIO becomes VAT registered, VAT will be added at the applicable rate from the date of registration and XTRIO will tell the Client in writing.</p>
  </section>

  <section>
    <h2>1. Definitions</h2>
    <p>In this Agreement:</p>
    <ul class="ag-defs">
      <li><b>Agreement</b> means these terms together with the Order Details above and any Special Terms.</li>
      <li><b>Application Fee</b> means the amount XTRIO collects automatically through Stripe Connect on each Card Order, made up of the Order Fee and, on Plan B, the setup recovery charge.</li>
      <li><b>Business Day</b> means Monday to Friday, excluding public holidays in England, and <b>Business Hours</b> means 9am to 6pm on a Business Day.</li>
      <li><b>Card Order</b> means an Online Order paid by card or another electronic method through the Platform.</li>
      <li><b>Cash Order</b> means an Online Order placed through the Platform but paid for in cash or otherwise outside the Platform.</li>
      <li><b>Client Content</b> means the menu, prices, photos, logos, text, allergen and other information the Client provides or approves for the Platform.</li>
      <li><b>Customer</b> means a person who orders from the Client through the Platform.</li>
      <li><b>Online Order</b> means any order placed through the Platform, whether a Card Order or a Cash Order, that is not cancelled and fully refunded before it is fulfilled.</li>
      <li><b>Phone Order</b> means an order taken by XTRIO's phone order service under clause 2.6 (Plan C only).</li>
      <li><b>Platform</b> means the website, web app, apps, ordering system, admin screens and related software that XTRIO provides under this Agreement.</li>
      <li><b>Services</b> means the services in clause 2.</li>
      <li><b>Stripe</b> means Stripe Payments UK Ltd and its group companies.</li>
    </ul>
  </section>

  <section>
    <h2>2. The Services</h2>
    <p>2.1 From the Start Date XTRIO will provide the following Services to the Client:</p>
    ${list(a.services)}
    <p>2.2 XTRIO will provide the Services with reasonable skill and care, in line with good industry practice.</p>
    <p>2.3 XTRIO will aim to have the Platform available at all times but does not promise uninterrupted or error-free service. Planned maintenance will, where possible, take place outside the Client's opening hours. XTRIO will use reasonable efforts to fix faults that stop Customers ordering within one Business Day of being told about them.</p>
    <p>2.4 Work outside the Services, such as new features, redesigns or extra apps, is not included. XTRIO will quote for it in writing before starting.</p>
    <p>2.5 XTRIO may use subcontractors and third-party providers (such as hosting, email and payment providers) to provide the Services, and remains responsible for the Services it provides.</p>
    ${isC ? `<p>2.6 <b>Plan C extras.</b> On Plan C, XTRIO also provides: (a) native iPhone and Android apps published in the Client's name; (b) a phone order service: the Client sets its phone line to divert to the number XTRIO gives it when the line is busy or not answered within about 3 rings, and XTRIO staff take the order using the Client's menu and prices, read it back to the customer and send it straight to the kitchen screen or printer, during ${f(a.callHours)}; (c) a kitchen screen or printer link for all orders; (d) marketing, being a Google Business profile and text and email offers to customers who have agreed to receive them; and (e) a monthly report of orders, sales and calls handled.</p>
    <p>2.7 <b>Phone orders.</b> XTRIO staff never write down or keep card numbers: customers pay by a secure Stripe payment link sent by text, or in cash on delivery or collection. Calls may be recorded for training and to settle disputes; callers are told this, and recordings are deleted after 90 days. Staff pass on any allergy the customer mentions and never guess. If XTRIO staff take an order wrongly, XTRIO will refund its commission on it and pay the cost of remaking it, up to the order value. XTRIO pays for its own phone staff and phone system; the Client pays for its own phone line and any divert charges.</p>` : ''}
  </section>

  <section>
    <h2>3. Client responsibilities</h2>
    <p>3.1 The Client will:</p>
    <ul>
      <li>(a) provide accurate and up-to-date Client Content and check the Platform before it goes live;</li>
      <li>(b) make sure menu descriptions, prices, allergen and dietary information on the Platform are accurate and comply with food information, food safety, licensing and trading standards law, including the Food Information Regulations 2014 and rules on alcohol sales;</li>
      <li>(c) be responsible for preparing, delivering and fulfilling orders, for its dealings with Customers, and for Customer refunds and complaints;</li>
      <li>(d) comply with consumer protection law in its dealings with Customers, including clear pricing and delivery charges;</li>
      <li>(e) keep its admin passwords secure and tell XTRIO promptly about any unauthorised access;</li>
      <li>(f) have the right to use all Client Content, and not upload anything unlawful or that infringes anyone's rights;</li>
      <li>(g) respond to XTRIO's reasonable requests for information and approvals in good time;</li>
      <li>(h) be entitled to run the business at the trading address and to use the trading name, and hold any licences, registrations and permissions the business needs, including food business registration and any premises licence.</li>
    </ul>
    <p>3.2 XTRIO is not responsible for delays or failures caused by the Client not meeting these responsibilities.</p>
  </section>

  <section>
    <h2>4. Payments and Stripe</h2>
    <p>4.1 Card Orders are paid into the Client's own Stripe account, connected to XTRIO's platform through Stripe Connect. The Client must open and keep a Stripe account in its own name and accept Stripe's terms, including the Stripe Connected Account Agreement. The Client's relationship with Stripe is directly between the Client and Stripe.</p>
    <p>4.2 Stripe charges its own processing fees to the Client's Stripe account. ${isC ? 'On Plan C these are included in the commission, as set out in clause 5.' : 'These are separate from, and in addition to, XTRIO\'s fees.'}</p>
    <p>4.3 The Client authorises XTRIO to collect the Application Fee automatically from each Card Order through Stripe Connect. Where an order is refunded in full before fulfilment, XTRIO will refund its Order Fee for that order.</p>
    <p>4.4 The Client is responsible for chargebacks, disputes and Stripe fees on its account, and for any Customer refunds it chooses to give.</p>
    <p>4.5 XTRIO never holds the Client's money. Payouts are made by Stripe to the Client's bank account on Stripe's schedule.</p>
  </section>

  <section>
    <h2>5. Fees</h2>
    <p>5.1 The Client will pay XTRIO the Setup Fee, ${isC ? 'the commission' : 'the Plan Fee, the Order Fee'} and the running costs, as set out in the Order Details and this clause.</p>
    ${planClause}
    ${isC ? `<p>5.2 <b>Cash orders.</b> For Online Orders and Phone Orders paid in cash, XTRIO will invoice the commission monthly in arrears, based on the order records in the Platform. For Card Orders it is collected automatically as the Application Fee.</p>` : `<p>5.2 <b>Plan Fee.</b> The Plan Fee of ${money(a.planFee)} per ${period} is invoiced in advance, first on the Start Date and then at the start of each ${period}.</p>
    <p>5.3 <b>Order Fee.</b> An Order Fee of ${orderFee} of the order total (including delivery charges, before any tip) applies to every Online Order. There is no monthly cap. For Card Orders it is collected automatically as part of the Application Fee. For Cash Orders, XTRIO will invoice the Order Fees monthly in arrears, based on the order records in the Platform.</p>`}
    <p>5.4 <b>Running costs.</b> The following third-party costs are passed on to the Client at cost, with no mark-up, and invoiced monthly or when they fall due:</p>
    ${list(a.runningCosts)}
    <p>XTRIO will tell the Client before taking on any new running cost over £20 per month.</p>
    <p>5.5 Invoices are due within ${pay} days of the invoice date. If the Client pays late, XTRIO may charge interest and compensation under the Late Payment of Commercial Debts (Interest) Act 1998. If an invoice is more than 30 days overdue, XTRIO may suspend the Services after giving the Client 7 days' written notice.</p>
    <p>5.6 XTRIO may change its fees once a year by giving at least 60 days' written notice. During the Minimum Term, fees will not increase except to pass on increases in third-party running costs. If the Client does not accept an increase, it may end this Agreement by written notice before the increase takes effect, without the charges in clause 9.3.</p>
  </section>

  <section>
    <h2>6. Intellectual property and the domain</h2>
    <p>6.1 The Client owns the Client Content, its trade marks and its Customer data. The Client gives XTRIO a non-exclusive licence to use the Client Content to provide the Services, and to show the Client's name, logo and website as an example of XTRIO's work unless the Client asks it not to.</p>
    <p>6.2 XTRIO (or its licensors) owns the Platform, its software, code, designs and templates. During this Agreement XTRIO gives the Client a non-exclusive, non-transferable licence to use the Platform for its business. This licence ends when this Agreement ends.</p>
    <p>6.3 The Client's domain name belongs to the Client. While this Agreement runs, XTRIO registers and manages it in XTRIO's account so it can run the Platform. When the Client asks, XTRIO will transfer the domain to the Client (or its new provider) within 14 days, once all amounts owed under this Agreement have been paid, together with the domain transfer fee in clause 9.6.</p>
  </section>

  <section>
    <h2>7. Data protection</h2>
    <p>7.1 Each party will comply with the UK GDPR and the Data Protection Act 2018. For Customer personal data processed through the Platform (such as names, addresses, phone numbers and order history), the Client is the controller and XTRIO is the processor.</p>
    <p>7.2 As processor, XTRIO will: (a) process Customer personal data only on the Client's documented instructions, which are set out in this Agreement; (b) make sure anyone processing it is bound by confidentiality; (c) take appropriate technical and organisational security measures; (d) use sub-processors (such as hosting, email, SMS and Stripe) only under written terms that protect the data, and tell the Client before adding or replacing a sub-processor so the Client can object; (e) help the Client respond to Customers exercising their data rights and meet its security, breach-notification and impact-assessment duties; (f) tell the Client without undue delay, and in any case within 48 hours, after becoming aware of a personal data breach; (g) at the Client's choice, delete or return the data when this Agreement ends, unless the law requires XTRIO to keep it; and (h) give the Client the information it reasonably needs to show compliance, and allow reasonable audits.</p>
    <p>7.3 The Client is responsible for having a lawful basis for its processing, for its privacy notice to Customers, and for any marketing it sends.</p>
    <p>7.4 XTRIO will not sell Customer data or use it for its own marketing.</p>
  </section>

  <section>
    <h2>8. Confidentiality</h2>
    <p>Each party will keep the other's confidential information (including fees, business information and Customer data) secret and use it only for this Agreement, except where disclosure is required by law or the information is already public. This clause continues for 2 years after this Agreement ends.</p>
  </section>

  <section>
    <h2>9. Term, cancellation and ending the Agreement</h2>
    <p>9.1 This Agreement starts when both parties have signed it. The Services start on the Start Date and continue for the Minimum Term of ${min} months. After that the Agreement continues on a rolling basis until either party ends it by giving at least ${notice} days' written notice. Notice given during the Minimum Term cannot take effect before the Minimum Term ends.</p>
    <p>9.2 <b>Refunds.</b> The Setup Fee pays for work done to set up the Platform and is not refundable once XTRIO has started that work, except where this Agreement ends under clause 9.4 because of XTRIO's breach. ${isC ? 'Commission already collected is not refundable, except as set out in clauses 4.3 and 2.7.' : ''} Plan Fees paid in advance are not refundable for the current ${period}, except where this Agreement ends under clause 9.4 because of XTRIO's breach or under clause 5.6, when XTRIO will refund the unused part on a pro rata basis.</p>
    <p>9.3 <b>Ending early.</b> If the Client ends this Agreement before the end of the Minimum Term (other than under clause 5.6 or 9.4), the Client will pay: (a) any unpaid Setup Fee balance; (b) ${isC ? 'any commission owed up to the end date' : 'the Plan Fees for the rest of the Minimum Term'}; and (c) any Order Fees and running costs owed up to the end date. The parties agree this is a genuine pre-estimate of XTRIO's loss and not a penalty.</p>
    <p>9.4 Either party may end this Agreement immediately by written notice if the other: (a) commits a serious breach that cannot be put right, or does not put right a breach within 14 days of being asked to in writing; or (b) becomes insolvent, enters administration, liquidation or a similar process, or stops trading.</p>
    <p>9.5 When this Agreement ends: (a) the Client's licence to use the Platform ends and the Platform will be taken offline; (b) all unpaid amounts become due at once; (c) for 30 days XTRIO will, on request, give the Client an export of its menu and Customer and order data in a common format, and help move the domain; and (d) clauses 5, 6.1, 6.3, 7, 8, 9 (including the charges in 9.6), 10 and 12 continue to apply.</p>
    <p>9.6 <b>Exit and transfer charges.</b> If the Client asks for any of the following, it pays these charges, which are on top of anything owed under clauses 9.2 and 9.3 (including the fees for the rest of the Minimum Term if it ends early):</p>
    <table class="ag-table">
      <tr><th>Domain name transfer</th><td>${money(a.domainTransferFee)} per domain, payable before the transfer</td></tr>
      <tr><th>Copy of the website code and design</th><td>${money(a.codeBuyoutFee)}${a.codeFreeAfterMonths ? `, or free once the Client has been on a plan for ${esc(a.codeFreeAfterMonths)} months` : ''}. The Client receives a copy to run elsewhere; XTRIO keeps the right to reuse its own code</td></tr>
      <tr><th>Moving the apps to the Client's own App Store or Google Play account</th><td>${money(a.appTransferFee)} per app</td></tr>
      <tr><th>Export of menu, customer and order data (CSV)</th><td>Free</td></tr>
      <tr><th>Help moving to another provider, or work outside the Services</th><td>${money(a.hourlyRate)} an hour, agreed before work starts</td></tr>
    </table>
    <p>Transfers are made within 14 days after all amounts owed have been paid. Removing a phone divert is free.</p>
  </section>

  <section>
    <h2>10. Liability</h2>
    <p>10.1 Nothing in this Agreement limits liability for death or personal injury caused by negligence, fraud or fraudulent misrepresentation, or any liability that cannot be limited by law.</p>
    <p>10.2 Subject to clause 10.1, neither party is liable for any loss of profit, revenue, business, goodwill or anticipated savings, or for any indirect or consequential loss.</p>
    <p>10.3 Subject to clause 10.1, each party's total liability under or in connection with this Agreement in each contract year is limited to the total fees paid and payable by the Client to XTRIO in the 12 months before the event giving rise to the claim. This cap does not apply to the Client's duty to pay the fees.</p>
    <p>10.4 XTRIO is not liable for the acts or omissions of Stripe, the Client's bank, delivery partners or other third parties it does not control, or for losses caused by Client Content, including inaccurate allergen information.</p>
    <p>10.5 The Client will compensate XTRIO for reasonable losses and costs arising from claims by third parties that Client Content infringes their rights or that the Client's food or service caused them loss.</p>
  </section>

  <section>
    <h2>11. Events outside a party's control</h2>
    <p>Neither party is liable for delay or failure caused by events outside its reasonable control, such as failures of internet, hosting or payment networks not caused by that party, power cuts, extreme weather, pandemic or government action. If such an event lasts more than 30 days, either party may end this Agreement by written notice.</p>
  </section>

  <section>
    <h2>12. General</h2>
    <p>12.1 <b>Notices</b> under this Agreement must be in writing and may be sent by email to the addresses in the Order Details (or a new address one party gives the other). An email is treated as received at 9am on the next Business Day after it is sent. WhatsApp messages are fine for day-to-day requests but are not formal notice.</p>
    <p>12.2 <b>Whole agreement.</b> This Agreement is the whole agreement between the parties about its subject and replaces any earlier discussions or proposals. Each party confirms it has not relied on any statement not set out in this Agreement.</p>
    <p>12.3 <b>Changes</b> to this Agreement are only valid if agreed in writing (including by email) by both parties.</p>
    <p>12.4 <b>Transfer.</b> The Client may not transfer this Agreement without XTRIO's written consent, which will not be unreasonably withheld (for example on a sale of the restaurant). XTRIO may transfer this Agreement to a company it controls, on written notice.</p>
    <p>12.5 <b>Status.</b> Nothing in this Agreement creates a partnership, joint venture or employment relationship. No one else has rights under this Agreement under the Contracts (Rights of Third Parties) Act 1999.</p>
    <p>12.6 <b>Severance and waiver.</b> If any part of this Agreement is found to be invalid, the rest stays in force. A delay in enforcing a right is not a waiver of it.</p>
    <p>12.7 <b>Electronic signature.</b> The parties agree that this Agreement may be signed electronically, that an electronic signature (including a typed name and a drawn signature) is as valid as a handwritten one, and that the electronic record kept by XTRIO is evidence of signing.</p>
    <p>12.8 <b>Authority to sign.</b> The person signing for the Client confirms that they are entitled to enter into this Agreement for the Client, to give XTRIO the Client Content, and to connect the business's domain and Stripe account to the Platform. ${individual ? 'Where the Client is an individual, they enter into this Agreement personally and are personally responsible for its obligations, including payment, even if the business is owned by, or later run through, another person or company.' : 'If they do not have that authority, they will be personally responsible to XTRIO for the Client\'s obligations under this Agreement.'} The Client will tell XTRIO in writing within 14 days if it stops running the business or the business changes hands; until this Agreement is ended or transferred under clause 12.4, the Client remains responsible for it.</p>
    <p>12.9 <b>Disputes.</b> The parties will first try in good faith to settle any dispute by talking to each other. This Agreement and any dispute arising from it are governed by the law of England and Wales, and the courts of England and Wales have exclusive jurisdiction.</p>
  </section>

  ${a.specialTerms ? `<section><h2>13. Special Terms</h2><p>The following Special Terms apply and take priority over the rest of this Agreement where they conflict:</p>${paras(a.specialTerms)}</section>` : ''}
</article>`;
}
