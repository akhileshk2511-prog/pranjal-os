// PDF documents for money flows (F10.5 to F10.7): demand letter, receipt, cost sheet, booking form.
// React-PDF renders on the server. The built-in Helvetica has no rupee glyph, so amounts print as "Rs." with
// Indian digit grouping. The logo is placed at a fixed width so it keeps its own proportions.
import 'server-only';
import path from 'node:path';
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from '@react-pdf/renderer';

const LOGO = path.join(process.cwd(), 'public/brand/PranjalProperties_logo_full.png');
const group = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
export const rs = (paise: number) => `${paise < 0 ? '-' : ''}Rs. ${group.format(Math.abs(Math.round(paise / 100)))}`;

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: 'Helvetica', color: '#1f2937' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18 },
  logo: { width: 150 },
  org: { textAlign: 'right', fontSize: 9, color: '#4b5563' },
  title: { fontSize: 15, fontFamily: 'Helvetica-Bold', marginBottom: 4 },
  sub: { fontSize: 9, color: '#6b7280', marginBottom: 14 },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#e5e7eb', paddingVertical: 5 },
  th: { fontFamily: 'Helvetica-Bold', backgroundColor: '#f9fafb' },
  c1: { flex: 3 },
  c2: { flex: 1.3, textAlign: 'right' },
  total: { flexDirection: 'row', paddingVertical: 7, fontFamily: 'Helvetica-Bold' },
  kv: { flexDirection: 'row', marginBottom: 3 },
  k: { width: 140, color: '#6b7280' },
  note: { marginTop: 16, fontSize: 8, color: '#6b7280', lineHeight: 1.4 },
  sign: { marginTop: 40, flexDirection: 'row', justifyContent: 'space-between' },
});

export interface OrgHead {
  name: string;
  legalName: string | null;
  gstin: string | null;
  reraNumber: string | null;
}

function Head({ org }: { org: OrgHead }) {
  return (
    <View style={s.head}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
      <Image src={LOGO} style={s.logo} />
      <View style={s.org}>
        <Text>{org.legalName ?? org.name}</Text>
        {org.gstin ? <Text>GSTIN {org.gstin}</Text> : null}
        {org.reraNumber ? <Text>MahaRERA {org.reraNumber}</Text> : null}
      </View>
    </View>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <View style={s.kv}>
      <Text style={s.k}>{k}</Text>
      <Text>{v}</Text>
    </View>
  );
}

function Table({ rows, head, foot }: { head: [string, string, string?]; rows: [string, string, string?][]; foot?: [string, string, string?] }) {
  const three = head.length === 3;
  return (
    <View>
      <View style={[s.row, s.th]}>
        <Text style={s.c1}>{head[0]}</Text>
        <Text style={s.c2}>{head[1]}</Text>
        {three ? <Text style={s.c2}>{head[2]}</Text> : null}
      </View>
      {rows.map((r, i) => (
        <View key={i} style={s.row}>
          <Text style={s.c1}>{r[0]}</Text>
          <Text style={s.c2}>{r[1]}</Text>
          {three ? <Text style={s.c2}>{r[2] ?? ''}</Text> : null}
        </View>
      ))}
      {foot ? (
        <View style={s.total}>
          <Text style={s.c1}>{foot[0]}</Text>
          <Text style={s.c2}>{foot[1]}</Text>
          {three ? <Text style={s.c2}>{foot[2] ?? ''}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

export interface DemandLetterData {
  org: OrgHead;
  code: string;
  date: string;
  customer: string;
  project: string;
  unit: string;
  bookingCode: string;
  stage: string;
  amountPaise: number;
  gstPaise: number;
  interestPaise: number;
  dueDate: string;
  bank: { label: string; bankName: string; accountName: string; accountNumberMasked: string; ifsc: string } | null;
}

export function DemandLetter({ d }: { d: DemandLetterData }) {
  return (
    <Document title={`Demand ${d.code}`}>
      <Page size="A4" style={s.page}>
        <Head org={d.org} />
        <Text style={s.title}>Demand letter {d.code}</Text>
        <Text style={s.sub}>Dated {d.date}</Text>
        <KV k="To" v={d.customer} />
        <KV k="Project and unit" v={`${d.project}, unit ${d.unit}`} />
        <KV k="Booking" v={d.bookingCode} />
        <KV k="Stage" v={d.stage} />
        <View style={{ marginTop: 12 }}>
          <Table
            head={['Particulars', 'Amount']}
            rows={[
              [`Instalment: ${d.stage}`, rs(d.amountPaise)],
              ['GST', rs(d.gstPaise)],
              ...(d.interestPaise > 0 ? ([['Interest on delayed payment', rs(d.interestPaise)]] as [string, string][]) : []),
            ]}
            foot={['Total payable', rs(d.amountPaise + d.gstPaise + d.interestPaise)]}
          />
        </View>
        <View style={{ marginTop: 12 }}>
          <KV k="Due by" v={d.dueDate} />
          {d.bank ? (
            <>
              <KV k="Pay to" v={`${d.bank.accountName}, ${d.bank.bankName}`} />
              <KV k="Account" v={`${d.bank.accountNumberMasked} (${d.bank.label})`} />
              <KV k="IFSC" v={d.bank.ifsc} />
            </>
          ) : null}
        </View>
        <Text style={s.note}>
          Please pay by the due date. Interest on delayed payment applies at the rate set by MahaRERA rules. Share the payment reference with us so we can issue your receipt. Demo document: all names, numbers and accounts are sample data.
        </Text>
      </Page>
    </Document>
  );
}

export interface ReceiptData {
  org: OrgHead;
  code: string;
  date: string;
  customer: string;
  against: string;
  mode: string;
  reference: string | null;
  basePaise: number;
  gstPaise: number;
  interestPaise: number;
  amountPaise: number;
}

export function Receipt({ d }: { d: ReceiptData }) {
  return (
    <Document title={`Receipt ${d.code}`}>
      <Page size="A4" style={s.page}>
        <Head org={d.org} />
        <Text style={s.title}>Receipt {d.code}</Text>
        <Text style={s.sub}>Dated {d.date}</Text>
        <KV k="Received from" v={d.customer} />
        <KV k="Against" v={d.against} />
        <KV k="Mode" v={d.reference ? `${d.mode.toUpperCase()}, ref ${d.reference}` : d.mode.toUpperCase()} />
        <View style={{ marginTop: 12 }}>
          <Table
            head={['Breakup', 'Amount']}
            rows={[
              ['Towards instalment', rs(d.basePaise)],
              ['Towards GST', rs(d.gstPaise)],
              ...(d.interestPaise > 0 ? ([['Towards interest', rs(d.interestPaise)]] as [string, string][]) : []),
            ]}
            foot={['Total received', rs(d.amountPaise)]}
          />
        </View>
        <Text style={s.note}>This receipt is valid subject to realisation of the payment. Demo document with sample data.</Text>
      </Page>
    </Document>
  );
}

export interface CostSheetPdfData {
  org: OrgHead;
  title: string;
  date: string;
  customer: string | null;
  lines: { label: string; amountPaise: number; gstPaise: number }[];
  totalPaise: number;
  validUntil: string | null;
  bankSplit: { label: string; amountPaise: number }[];
}

export function CostSheetDoc({ d, heading = 'Cost sheet' }: { d: CostSheetPdfData; heading?: string }) {
  const sumAmt = d.lines.reduce((a, l) => a + l.amountPaise, 0);
  const sumGst = d.lines.reduce((a, l) => a + l.gstPaise, 0);
  return (
    <Document title={`${heading}: ${d.title}`}>
      <Page size="A4" style={s.page}>
        <Head org={d.org} />
        <Text style={s.title}>{heading}</Text>
        <Text style={s.sub}>
          {d.title}. Dated {d.date}
          {d.validUntil ? `, valid until ${d.validUntil}` : ''}
        </Text>
        {d.customer ? <KV k="Prepared for" v={d.customer} /> : null}
        <View style={{ marginTop: 10 }}>
          <Table head={['Item', 'Amount', 'GST']} rows={d.lines.map((l) => [l.label, rs(l.amountPaise), l.gstPaise ? rs(l.gstPaise) : ''])} foot={['Total', rs(sumAmt), rs(sumGst)]} />
        </View>
        <View style={s.total}>
          <Text style={s.c1}>All inclusive</Text>
          <Text style={s.c2}>{rs(d.totalPaise)}</Text>
        </View>
        {d.bankSplit.length ? (
          <View style={{ marginTop: 10 }}>
            <Table head={['Pay into', 'Amount']} rows={d.bankSplit.map((b) => [b.label, rs(b.amountPaise)])} />
          </View>
        ) : null}
        <Text style={s.note}>
          Stamp duty, registration and GST are estimates at current rates and are paid as per law. The final agreement value and taxes are as per the registered agreement. Demo document with sample data.
        </Text>
        {heading === 'Booking form' ? (
          <View style={s.sign}>
            <Text>Applicant signature</Text>
            <Text>For {d.org.legalName ?? d.org.name}</Text>
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

export async function renderPdf(el: React.ReactElement): Promise<Buffer> {
  // renderToBuffer is typed for its own Document element; our components return one.
  return renderToBuffer(el as Parameters<typeof renderToBuffer>[0]);
}
