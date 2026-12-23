// Clients: the businesses XTRIO works for. Each client has contact and business details,
// a plan and fees, a status, notes, documents and linked agreements.
import crypto from 'node:crypto';
import { newId } from './collection.js';

export const CLIENT_STATUSES = {
  lead: 'Lead',
  onboarding: 'Onboarding',
  active: 'Active',
  paused: 'Paused',
  ended: 'Ended',
};
/** Business categories a new installation starts with. The admin can add, rename and delete them (Clients → Categories). */
export const INDUSTRIES = {
  'indian-takeaway': 'Indian restaurant and takeaway',
  restaurant: 'Restaurant / takeaway',
  retail: 'Shop / retail',
  services: 'Services',
  property: 'Property',
  transport: 'Transport / taxi',
  other: 'Other',
};
/** Documents the admin can attach to a client (client uploads of ID come through agreements). */
export const CLIENT_FILE_KINDS = {
  id: 'Photo ID',
  address: 'Proof of address',
  contract: 'Contract / agreement',
  invoice: 'Invoice / receipt',
  other: 'Other',
};

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const money = (v) => { const s = str(v, 12).replace(/[£,\s]/g, ''); return /^\d+(\.\d{1,2})?$/.test(s) ? s : ''; };
const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
const pick = (v, obj, dflt) => (Object.hasOwn(obj, v) ? v : dflt);

/** Only the fields the admin form can set. Notes are handled separately. */
export function cleanClient(input = {}, categories = INDUSTRIES) {
  const tags = Array.isArray(input.tags) ? input.tags : String(input.tags ?? '').split(',');
  return {
    name: str(input.name, 120) || 'Untitled client',
    legalName: str(input.legalName, 160),
    type: input.type === 'individual' ? 'individual' : 'company',
    companyNumber: str(input.companyNumber, 20),
    industry: pick(input.industry, categories, ['restaurant', 'other'].find((k) => Object.hasOwn(categories, k)) || Object.keys(categories)[0]),
    status: pick(input.status, CLIENT_STATUSES, 'lead'),
    contactName: str(input.contactName, 120),
    contactRole: str(input.contactRole, 80),
    email: str(input.email, 160),
    phone: str(input.phone, 40),
    businessPhone: str(input.businessPhone, 40),
    address: str(input.address, 300),
    website: str(input.website, 160),
    source: str(input.source, 80),
    planId: str(input.planId, 24),
    planName: str(input.planName, 80),
    setupFee: money(input.setupFee),
    planFee: money(input.planFee),
    planFeePeriod: input.planFeePeriod === 'month' ? 'month' : 'year',
    orderFee: str(input.orderFee, 60),
    startDate: date(input.startDate),
    renewalDate: date(input.renewalDate),
    contractEnd: date(input.contractEnd),
    contractRenews: input.contractRenews === 'no' ? 'no' : 'yes',   // yes = carries on after the end date until someone cancels
    nextAction: str(input.nextAction, 200),
    nextActionDue: date(input.nextActionDue),
    tags: [...new Set(tags.map((t) => str(t, 30).toLowerCase()).filter(Boolean))].slice(0, 12),
  };
}

export function newClient(input = {}, categories = INDUSTRIES) {
  const now = new Date().toISOString();
  return { id: newId(), ...cleanClient(input, categories), notes: [], createdAt: now, updatedAt: now };
}

/** The category list from the admin: { key: label }. Existing keys are kept, so clients stay in their category after a rename. */
export function cleanCategories(input) {
  const out = {};
  for (const c of (Array.isArray(input) ? input : []).slice(0, 60)) {
    const label = str(c?.label, 60); if (!label || Object.values(out).some((l) => l.toLowerCase() === label.toLowerCase())) continue;
    const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'category';
    let key = /^[a-z][a-z0-9-]{0,39}$/.test(String(c?.key || '')) ? String(c.key) : `c-${slug}`;
    while (Object.hasOwn(out, key)) key = `c-${slug}-${crypto.randomBytes(2).toString('hex')}`;
    out[key] = label;
  }
  return out;
}

export function newNote(text) {
  return { id: crypto.randomBytes(4).toString('hex'), text: str(text, 4000), at: new Date().toISOString() };
}

/** Monthly value of a client's plan fee, in pounds. */
export function monthlyValue(c) {
  const fee = Number(c.planFee || 0);
  return c.planFeePeriod === 'month' ? fee : fee / 12;
}

/** Client details taken from an agreement, for the first import and for "fill from agreement". */
export function clientFromAgreement(a) {
  const d = a.data || {};
  const status = a.status === 'signed' ? 'active' : a.status === 'cancelled' ? 'lead' : 'onboarding';
  return {
    name: d.clientTradingName || d.clientLegalName,
    legalName: d.clientLegalName,
    type: d.clientType,
    companyNumber: d.clientCompanyNumber,
    contactName: d.clientSignatoryName,
    contactRole: d.clientSignatoryPosition,
    email: d.clientEmail,
    phone: d.clientPhone,
    address: d.clientTradingAddress || d.clientRegisteredAddress,
    website: d.clientDomain,
    planName: d.plan ? `Plan ${d.plan}` : '',
    setupFee: d.setupFee,
    planFee: d.planFee,
    planFeePeriod: d.planFeePeriod,
    orderFee: d.orderFeePence || d.orderFeePercent ? `${d.orderFeePence || 0}p + ${d.orderFeePercent || 0}%` : '',
    startDate: d.startDate,
    status,
  };
}

/** Agreement fields pre-filled from a client, for "New agreement" on a client page. */
export function agreementFromClient(c) {
  const plan = /\bC\b/.test(c.planName) ? 'C' : /\bB\b/.test(c.planName) ? 'B' : 'A';
  const fee = /^(\d+(?:\.\d+)?)p\s*\+\s*(\d+(?:\.\d+)?)%$/.exec(c.orderFee || '');
  const out = {
    clientType: c.type,
    clientLegalName: c.legalName,
    clientCompanyNumber: c.companyNumber,
    clientTradingName: c.name,
    clientTradingAddress: c.address,
    clientSignatoryName: c.contactName,
    clientSignatoryPosition: c.contactRole,
    clientEmail: c.email,
    clientPhone: c.phone,
    clientDomain: c.website.replace(/^https?:\/\//, '').replace(/\/$/, ''),
    plan,
    setupFee: c.setupFee,
    ...(c.planFeePeriod === 'month' ? { monthlyFee: c.planFee } : { planFee: c.planFee }),
    planFeePeriod: c.planFeePeriod,
    startDate: c.startDate,
  };
  if (fee) { out.orderFeePence = fee[1]; out.orderFeePercent = fee[2]; }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== '' && v !== undefined && v !== null));
}
