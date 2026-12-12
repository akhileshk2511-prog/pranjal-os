// M10 lane D seed: bank accounts, pricing schemes, milestones, payment plans, commission rules, a demo channel
// partner, bookings on units the projects seed marked booked or sold (with cost sheets, demands, payments, receipts,
// commissions and one invoice), two bookings still in progress, and expenses. All names and numbers are fake.
// Runs after the projects seed. Pure engines only: the seed runs outside Next, so no server-only modules.
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { generateCostSheet, type BankPurpose } from '@/modules/cost-sheets/engine';
import { computeCommissions, type Rule } from '@/modules/commissions/engine';
import { buildSchedule, type PlanStage } from '@/modules/payment-plans/schedule';
import { priceUnit, type FloorRiseRule, type OtherCharge, type PlcRule } from '@/modules/pricing/engine';
import { financialYear, gstSplit } from '@/modules/payments/money';
import type { CoreSeedResult } from './core';

type SeedDb = PostgresJsDatabase<typeof schema>;
const {
  bankAccounts, bookingApplicants, bookings, commissionRules, commissions, constructionMilestones, contacts, costSheets, demands,
  expenses, invoices, leads, partners, paymentPlanStages, paymentPlans, payments, pricingSchemes, projects, receipts, units,
} = schema;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const ymd = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

export async function seedBookings(db: SeedDb, core: CoreSeedResult, now = new Date()) {
  const org = core.orgId;
  const rand = rng(2010);
  const ps = await db.select({ id: projects.id, name: projects.name, status: projects.status, possession: projects.possessionDate }).from(projects).where(isNull(projects.deletedAt));
  if (!ps.length) return { bookings: 0 };

  // Bank accounts: firm-level collection, GST, stamp duty and brokerage; one RERA escrow per project. Fake numbers.
  const firmBanks = await db
    .insert(bankAccounts)
    .values([
      { organisationId: org, label: 'Collections', bankName: 'Demo Bank', accountName: 'Sample Developers Pvt Ltd (demo)', accountNumberMasked: 'XXXXXX1101', ifsc: 'DEMO0000001', purpose: 'collection' as const },
      { organisationId: org, label: 'GST', bankName: 'Demo Bank', accountName: 'Sample Developers Pvt Ltd (demo)', accountNumberMasked: 'XXXXXX1102', ifsc: 'DEMO0000001', purpose: 'gst' as const },
      { organisationId: org, label: 'Stamp duty (paid at registration)', bankName: 'Government of Maharashtra (GRAS)', accountName: 'Paid online at registration', accountNumberMasked: 'GRAS', ifsc: 'NA', purpose: 'stamp_duty' as const },
      { organisationId: org, label: 'Brokerage', bankName: 'Demo Bank', accountName: 'Pranjal Properties (demo account)', accountNumberMasked: 'XXXXXX2201', ifsc: 'DEMO0000002', purpose: 'brokerage' as const },
    ])
    .returning({ id: bankAccounts.id, purpose: bankAccounts.purpose });
  const escrows = await db
    .insert(bankAccounts)
    .values(ps.map((p, i) => ({ organisationId: org, projectId: p.id, label: `${p.name} RERA escrow (70%)`, bankName: 'Demo Bank', accountName: `${p.name} collection account`, accountNumberMasked: `XXXXXX33${String(i + 1).padStart(2, '0')}`, ifsc: 'DEMO0000003', purpose: 'rera_escrow' as const })))
    .returning({ id: bankAccounts.id, projectId: bankAccounts.projectId });
  const firm = Object.fromEntries(firmBanks.map((b) => [b.purpose, b.id])) as Partial<Record<BankPurpose, string>>;

  // Commission rules: 2% firm brokerage from the developer, agent incentive 10% of that, channel partner 1.5%.
  const ruleRows = await db
    .insert(commissionRules)
    .values([
      { organisationId: org, name: 'New projects: firm brokerage 2%', dealType: 'new_project' as const, beneficiary: 'firm' as const, basis: 'percent_of_value' as const, percent: 2, priority: 1 },
      { organisationId: org, name: 'New projects: agent incentive 0.2%', dealType: 'new_project' as const, beneficiary: 'agent' as const, basis: 'percent_of_value' as const, percent: 0.2, split: [{ role: 'closing_agent' as const, percent: 70 }, { role: 'listing_agent' as const, percent: 30 }], priority: 1 },
      { organisationId: org, name: 'New projects: channel partner 1.5%', dealType: 'new_project' as const, beneficiary: 'channel_partner' as const, basis: 'percent_of_value' as const, percent: 1.5, priority: 1 },
      { organisationId: org, name: 'Rentals: one month rent', dealType: 'rental' as const, beneficiary: 'firm' as const, basis: 'months_of_rent' as const, months: 1, priority: 1 },
      { organisationId: org, name: 'Resale: 1% of value', dealType: 'resale' as const, beneficiary: 'firm' as const, basis: 'percent_of_value' as const, percent: 1, priority: 1 },
    ])
    .returning();
  const rules = ruleRows as unknown as Rule[];

  // Demo channel partner.
  const [cpContact] = await db
    .insert(contacts)
    .values({ organisationId: org, kind: 'company' as const, fullName: 'Demo Realty Partners (demo)', primaryPhone: '+919000008901', primaryEmail: 'partners@example.com', roles: ['partner' as const] })
    .returning({ id: contacts.id });
  const [cp] = await db
    .insert(partners)
    .values({ organisationId: org, kind: 'channel_partner' as const, contactId: cpContact!.id, firmName: 'Demo Realty Partners (demo)', reraNumber: 'A51900000000 (demo)', status: 'active' as const, onboardedAt: now })
    .returning({ id: partners.id });

  const out = { bookings: 0, demands: 0, payments: 0, commissions: 0, invoices: 0, expenses: 0 };
  const agents = ['asha', 'ravi', 'neha'].map((k) => core.userIds[k]!).filter(Boolean);
  const leadPool = await db.select({ id: leads.id, contactId: leads.contactId, owner: leads.ownerUserId }).from(leads).where(isNull(leads.deletedAt)).limit(400);
  let leadIdx = 0;
  let bk = 1000;
  let dm = 1000;
  let rc = 1000;

  for (const [pi, p] of ps.entries()) {
    const premium = pi === 1;
    const floorRiseRules: FloorRiseRule[] = [{ fromFloor: 5, paisePerSqftPerFloor: premium ? 7500 : 5000 }];
    const plcRules: PlcRule[] = [
      { key: 'sea_view', label: 'Sea view PLC', paisePerSqft: premium ? 150000 : 100000 },
      { key: 'corner', label: 'Corner unit PLC', fixedPaise: 2_00_000_00 },
      { key: 'garden_facing', label: 'Garden facing PLC', paisePerSqft: 50000 },
    ];
    const otherCharges: OtherCharge[] = [
      { key: 'development', label: 'Development and infrastructure charges', fixedPaise: 3_50_000_00, gstPercent: 18 },
      { key: 'club', label: 'Clubhouse membership', fixedPaise: 2_00_000_00, gstPercent: 18 },
      { key: 'maintenance', label: 'Maintenance deposit (24 months)', fixedPaise: 1_44_000_00, gstPercent: 0 },
      { key: 'legal', label: 'Legal and documentation', fixedPaise: 25_000_00, gstPercent: 18 },
    ];
    const [scheme] = await db
      .insert(pricingSchemes)
      .values({ organisationId: org, projectId: p.id, name: 'Launch price list (demo)', validFrom: ymd(addDays(now, -120)), baseRatePaisePerSqft: premium ? 42_000_00 : 31_500_00, floorRiseRules, plcRules, parkingPaise: premium ? 12_00_000_00 : 8_00_000_00, otherCharges })
      .returning({ id: pricingSchemes.id });
    await db.update(units).set({ pricingSchemeId: scheme!.id }).where(and(eq(units.projectId, p.id), isNull(units.pricingSchemeId)));
    // Some units get PLC keys so cost sheets show them.
    await db.execute(sql`update units set plc_keys = case when (abs(hashtext(id::text)) % 5) = 0 then '{sea_view}'::text[] when (abs(hashtext(id::text)) % 7) = 0 then '{corner,garden_facing}'::text[] else plc_keys end where project_id = ${p.id} and plc_keys = '{}'`);

    let ms = await db.select({ id: constructionMilestones.id, name: constructionMilestones.name, sequence: constructionMilestones.sequence, achieved: constructionMilestones.achievedAt, planned: constructionMilestones.plannedDate }).from(constructionMilestones).where(eq(constructionMilestones.projectId, p.id));
    if (!ms.length) {
      const names = ['Plinth', '5th slab', '10th slab', '15th slab', 'Top slab', 'Brickwork and plaster', 'Possession'];
      ms = await db
        .insert(constructionMilestones)
        .values(names.map((name, i) => ({ organisationId: org, projectId: p.id, name, sequence: i + 1, plannedDate: ymd(addDays(now, -200 + i * 120)), achievedAt: i < 2 ? addDays(now, -200 + i * 120) : null })))
        .returning({ id: constructionMilestones.id, name: constructionMilestones.name, sequence: constructionMilestones.sequence, achieved: constructionMilestones.achievedAt, planned: constructionMilestones.plannedDate });
    }
    ms.sort((a, b) => a.sequence - b.sequence);

    const [clp] = await db.insert(paymentPlans).values({ organisationId: org, projectId: p.id, name: 'Construction linked plan', kind: 'construction_linked' as const }).returning({ id: paymentPlans.id });
    const clpStages = [
      { name: 'On booking', percent: 10, trigger: 'on_booking' as const },
      { name: 'Within 30 days of booking', percent: 10, trigger: 'days_after_booking' as const, daysOffset: 30 },
      ...ms.slice(0, 6).map((m, i) => ({ name: `On completion of ${m.name.toLowerCase()}`, percent: [10, 10, 10, 10, 15, 10][i]!, trigger: 'construction_milestone' as const, milestoneId: m.id })),
      { name: 'On possession', percent: 5, trigger: 'on_possession' as const },
    ];
    const stageRows = await db
      .insert(paymentPlanStages)
      .values(clpStages.map((s, i) => ({ organisationId: org, planId: clp!.id, sequence: i + 1, name: s.name, percent: s.percent, trigger: s.trigger, daysOffset: 'daysOffset' in s ? s.daysOffset : null, milestoneId: 'milestoneId' in s ? s.milestoneId : null })))
      .returning();
    const [dp] = await db.insert(paymentPlans).values({ organisationId: org, projectId: p.id, name: 'Down payment plan (3% off)', kind: 'down_payment' as const }).returning({ id: paymentPlans.id });
    await db.insert(paymentPlanStages).values([
      { organisationId: org, planId: dp!.id, sequence: 1, name: 'On booking', percent: 10, trigger: 'on_booking' as const },
      { organisationId: org, planId: dp!.id, sequence: 2, name: 'Within 45 days of booking', percent: 85, trigger: 'days_after_booking' as const, daysOffset: 45 },
      { organisationId: org, planId: dp!.id, sequence: 3, name: 'On possession', percent: 5, trigger: 'on_possession' as const },
    ]);

    const escrow = escrows.find((e) => e.projectId === p.id)!.id;
    const banks: Partial<Record<BankPurpose, string>> = { ...firm, rera_escrow: escrow };
    const msMap = Object.fromEntries(ms.map((m) => [m.id, { plannedDate: m.planned, achievedOn: m.achieved ? ymd(m.achieved) : null }]));

    // Bookings on units the projects seed already shows as booked or sold.
    const sold = (await db.execute(sql`
      select u.id, u.carpet_sqft, u.plc_keys, f.number as floor, f.floor_rise_paise_per_sqft as fr, u.status
      from units u join floors f on f.id = u.floor_id where u.project_id = ${p.id} and u.status in ('booked','sold') and u.deleted_at is null
      order by u.unit_number limit 5`)) as unknown as { id: string; carpet_sqft: string; plc_keys: string[]; floor: number; fr: string | null; status: string }[];
    const pending = (await db.execute(sql`
      select u.id, u.carpet_sqft, u.plc_keys, f.number as floor, f.floor_rise_paise_per_sqft as fr, u.status
      from units u join floors f on f.id = u.floor_id where u.project_id = ${p.id} and u.status = 'available' and u.deleted_at is null
      order by u.unit_number desc limit 1`)) as unknown as typeof sold;

    for (const [ui, u] of [...sold.map((x) => [x, 'confirmed'] as const), ...pending.map((x) => [x, pi === 0 ? 'pending_approval' : 'kyc_pending'] as const)].entries()) {
      const [unit, status] = u;
      const lead = leadPool[leadIdx++ % Math.max(1, leadPool.length)];
      if (!lead) break;
      const bookedAt = status === 'confirmed' ? addDays(now, -Math.round(20 + rand() * 150)) : addDays(now, -2);
      const discount = ui % 3 === 1 ? 1_50_000_00 : 0;
      const price = priceUnit({ baseRatePaisePerSqft: premium ? 42_000_00 : 31_500_00, floorRiseRules, plcRules, parkingPaise: premium ? 12_00_000_00 : 8_00_000_00, otherCharges }, { carpetSqft: Number(unit.carpet_sqft), floorNumber: unit.floor, plcKeys: unit.plc_keys ?? [], floorRiseOverridePaisePerSqft: unit.fr === null ? null : Number(unit.fr) });
      const sheet = generateCostSheet({ price, carpetSqft: Number(unit.carpet_sqft), otherCharges, discountPaise: discount, gstMode: p.status === 'ready' || p.status === 'completed' ? 'ready' : 'under_construction', banks });
      const [cs] = await db
        .insert(costSheets)
        .values({ organisationId: org, createdBy: core.userIds.accounts ?? null, unitId: unit.id, leadId: lead.id, pricingSchemeId: scheme!.id, paymentPlanId: clp!.id, lines: sheet.lines.map((l) => ({ key: l.key, label: l.label, amountPaise: l.amountPaise, gstPaise: l.gstPaise, ...(l.bankAccountId ? { bankAccountId: l.bankAccountId } : {}) })), discountPaise: sheet.discountPaise, totalPaise: sheet.totalPaise, validUntil: addDays(bookedAt, 15), createdAt: bookedAt })
        .returning({ id: costSheets.id });
      const withPartner = ui % 2 === 0;
      const [b] = await db
        .insert(bookings)
        .values({
          organisationId: org,
          createdBy: core.userIds.accounts ?? null,
          code: `BK-${++bk}`,
          projectId: p.id,
          unitId: unit.id,
          leadId: lead.id,
          channelPartnerId: withPartner ? cp!.id : null,
          status,
          bookingAmountPaise: 5_00_000_00,
          agreementValuePaise: sheet.agreementValuePaise,
          costSheetId: cs!.id,
          paymentPlanId: clp!.id,
          esignStatus: status === 'confirmed' ? 'signed' : 'not_sent',
          esignRef: status === 'confirmed' ? `mock_esign_seed_${bk}` : null,
          approvedBy: status === 'confirmed' ? (core.userIds.meghna ?? null) : null,
          approvedAt: status === 'confirmed' ? addDays(bookedAt, 1) : null,
          confirmedAt: status === 'confirmed' ? addDays(bookedAt, 2) : null,
          createdAt: bookedAt,
        })
        .returning({ id: bookings.id, code: bookings.code });
      out.bookings++;
      await db.insert(bookingApplicants).values({ organisationId: org, bookingId: b!.id, contactId: lead.contactId, isPrimary: true, sharePercent: 100 });
      if (status === 'confirmed' || status === 'pending_approval') {
        // KYC on file (demo placeholders: the files themselves are not stored), masked numbers only.
        const docs = await db
          .insert(schema.media)
          .values(['pan', 'aadhaar'].map((k) => ({ organisationId: org, kind: 'document' as const, bucket: 'private-docs', storageKey: `kyc/${org}/seed/${b!.id}-${k}.pdf`, originalName: `${k}.pdf`, mime: 'application/pdf', sizeBytes: 1024, tags: ['kyc', 'demo'] })))
          .returning({ id: schema.media.id });
        await db.insert(schema.kycDocuments).values([
          { organisationId: org, contactId: lead.contactId, bookingId: b!.id, kind: 'pan' as const, numberMasked: `XXXXXX${String(1000 + ui).slice(-3)}F`, mediaId: docs[0]!.id, status: status === 'confirmed' ? ('verified' as const) : ('pending' as const), verifiedVia: status === 'confirmed' ? 'manual' : null, verifiedAt: status === 'confirmed' ? addDays(bookedAt, 1) : null },
          { organisationId: org, contactId: lead.contactId, bookingId: b!.id, kind: 'aadhaar' as const, numberMasked: `XXXX XXXX ${String(4000 + ui * 7).slice(-4)}`, mediaId: docs[1]!.id, status: status === 'confirmed' ? ('verified' as const) : ('pending' as const), verifiedVia: status === 'confirmed' ? 'manual' : null, verifiedAt: status === 'confirmed' ? addDays(bookedAt, 1) : null },
        ]);
      }
      if (status === 'confirmed') {
        await db.insert(schema.approvalRequests).values({ organisationId: org, kind: 'booking' as const, entityType: 'bookings', entityId: b!.id, requestedBy: core.userIds.accounts ?? core.userIds.meghna!, approverId: core.userIds.meghna ?? null, status: 'approved' as const, decidedAt: addDays(bookedAt, 1), payload: { step: 1, role: 'sales_manager', discountPaise: discount }, createdAt: bookedAt });
      }
      if (status === 'pending_approval') {
        await db.insert(schema.approvalRequests).values({ organisationId: org, kind: 'booking' as const, entityType: 'bookings', entityId: b!.id, requestedBy: core.userIds.accounts ?? core.userIds.meghna!, payload: { step: 1, role: 'sales_manager', discountPaise: discount } });
      }

      const closer = lead.owner ?? agents[ui % agents.length] ?? null;
      const comm = computeCommissions(rules, { dealType: 'new_project', projectId: p.id, valuePaise: sheet.agreementValuePaise, partnerId: withPartner ? cp!.id : null, people: closer ? { closing_agent: closer, listing_agent: agents[(ui + 1) % agents.length] ?? closer } : {} });
      const commStatus = status !== 'confirmed' ? 'projected' : ui === 0 ? 'paid' : ui === 1 ? 'invoiced' : ui === 4 ? 'settled' : 'due';
      const inserted = comm.length
        ? await db
            .insert(commissions)
            .values(comm.map((c) => ({ organisationId: org, bookingId: b!.id, ruleId: c.ruleId, beneficiary: c.beneficiary, userId: c.userId, partnerId: c.partnerId, basePaise: c.basePaise, amountPaise: c.amountPaise, tdsPaise: c.tdsPaise, status: (c.beneficiary === 'firm' ? commStatus : commStatus === 'invoiced' ? 'due' : commStatus) as 'projected' | 'due' | 'invoiced' | 'paid' | 'settled', dueDate: status === 'confirmed' ? ymd(addDays(bookedAt, 2)) : null })))
            .returning({ id: commissions.id, beneficiary: commissions.beneficiary, amountPaise: commissions.amountPaise })
        : [];
      out.commissions += inserted.length;
      const firmRow = inserted.find((c) => c.beneficiary === 'firm');
      if (firmRow && (commStatus === 'invoiced' || commStatus === 'paid' || commStatus === 'settled')) {
        const issue = ymd(addDays(bookedAt, 7));
        const g = gstSplit(firmRow.amountPaise, '27-Maharashtra');
        const [inv] = await db
          .insert(invoices)
          .values({ organisationId: org, code: `PP/${financialYear(issue)}/${String(++out.invoices).padStart(4, '0')}`, kind: 'brokerage' as const, issueDate: issue, dueDate: ymd(addDays(bookedAt, 22)), lines: [{ label: 'Bill to: Sample Developers Pvt Ltd (demo)', amountPaise: 0 }, { label: `Brokerage on booking ${b!.code}, ${p.name}`, amountPaise: firmRow.amountPaise }], subtotalPaise: firmRow.amountPaise, ...g, tdsPaise: Math.round(firmRow.amountPaise * 0.02 / 100) * 100, totalPaise: firmRow.amountPaise + g.cgstPaise + g.sgstPaise + g.igstPaise, status: commStatus === 'invoiced' ? ('issued' as const) : ('paid' as const) })
          .returning({ id: invoices.id });
        await db.update(commissions).set({ invoiceId: inv!.id, gstPaise: g.cgstPaise + g.sgstPaise + g.igstPaise }).where(eq(commissions.id, firmRow.id));
      }

      if (status !== 'confirmed') continue;
      // Schedule, demands for triggered stages, payments against most of them.
      const gstPct = sheet.gstPercent;
      const sched = buildSchedule(stageRows as unknown as PlanStage[], sheet.agreementValuePaise, gstPct, { bookingDate: ymd(bookedAt), possessionDate: p.possession, milestones: msMap });
      const today = ymd(now);
      for (const [si, r] of sched.entries()) {
        if (!r.triggered || !r.dueDate || r.dueDate > today) continue;
        const overdueCase = si === sched.filter((x) => x.triggered).length - 1 && ui % 2 === 1;
        const [d] = await db
          .insert(demands)
          .values({ organisationId: org, code: `DM-${++dm}`, bookingId: b!.id, planStageId: r.stageId, amountPaise: r.amountPaise, gstPaise: r.gstPaise, dueDate: r.dueDate, status: overdueCase ? 'overdue' : 'paid', bankAccountId: escrow, sentAt: new Date(`${r.dueDate}T05:00:00Z`), sentChannels: ['whatsapp', 'email'] })
          .returning({ id: demands.id });
        out.demands++;
        if (overdueCase) continue;
        const [pay] = await db
          .insert(payments)
          .values({ organisationId: org, contactId: lead.contactId, bookingId: b!.id, demandId: d!.id, amountPaise: r.amountPaise + r.gstPaise, gstPaise: r.gstPaise, mode: si === 0 ? ('cheque' as const) : ('neft' as const), reference: si === 0 ? `CHQ${100200 + out.payments}` : `NEFTDEMO${200300 + out.payments}`, bankAccountId: escrow, status: 'cleared' as const, receivedAt: new Date(`${r.dueDate}T06:30:00Z`) })
          .returning({ id: payments.id });
        out.payments++;
        await db.insert(receipts).values({ organisationId: org, code: `RC-${++rc}`, paymentId: pay!.id, issuedAt: new Date(`${r.dueDate}T07:00:00Z`) });
      }
    }
  }

  // Expenses across a few categories.
  const cats = ['photography', 'ads', 'legal', 'travel', 'printing', 'staging'] as const;
  const camp = (await db.select({ id: schema.campaigns.id }).from(schema.campaigns).limit(3)).map((c) => c.id);
  const exp = Array.from({ length: 14 }, (_, i) => ({
    organisationId: org,
    category: cats[i % cats.length]!,
    vendor: ['Demo Studio (photos)', 'Sample Ads Agency', 'Demo Legal Associates', 'Cab (demo)', 'Demo Print House', 'Sample Staging Co'][i % 6]!,
    amountPaise: Math.round((2_000 + rand() * 60_000)) * 100,
    gstPaise: 0,
    incurredOn: ymd(addDays(now, -Math.round(rand() * 80))),
    campaignId: i % 6 === 1 && camp.length ? camp[i % camp.length]! : null,
    note: 'Demo expense',
  }));
  for (const e of exp) e.gstPaise = e.category === 'travel' ? 0 : Math.round((e.amountPaise * 0.18) / 100) * 100;
  await db.insert(expenses).values(exp);
  out.expenses = exp.length;

  return out;
}
