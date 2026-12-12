// GST tax invoice for brokerage (F10.8). React-PDF, rendered on the server.
import 'server-only';
import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { rs, type OrgHead } from './pdf';

const s = StyleSheet.create({
  page: { padding: 40, fontSize: 10, fontFamily: 'Helvetica', color: '#1f2937' },
  title: { fontSize: 15, fontFamily: 'Helvetica-Bold', marginBottom: 6 },
  kv: { flexDirection: 'row', marginBottom: 3 },
  k: { width: 120, color: '#6b7280' },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#e5e7eb', paddingVertical: 5 },
  c1: { flex: 3 },
  c2: { flex: 1.2, textAlign: 'right' },
  bold: { fontFamily: 'Helvetica-Bold' },
  note: { marginTop: 16, fontSize: 8, color: '#6b7280' },
});

export interface InvoiceData {
  org: OrgHead;
  code: string;
  issueDate: string;
  dueDate: string | null;
  billTo: string | null;
  gstin: string | null;
  placeOfSupply: string;
  sac: string;
  lines: { label: string; amountPaise: number }[];
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  tdsPaise: number;
  totalPaise: number;
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <View style={s.kv}>
      <Text style={s.k}>{k}</Text>
      <Text>{v}</Text>
    </View>
  );
}

function Row({ a, b, bold }: { a: string; b: string; bold?: boolean }) {
  return (
    <View style={[s.row, bold ? s.bold : {}]}>
      <Text style={s.c1}>{a}</Text>
      <Text style={s.c2}>{b}</Text>
    </View>
  );
}

export function InvoiceDoc({ d }: { d: InvoiceData }) {
  return (
    <Document title={`Invoice ${d.code}`}>
      <Page size="A4" style={s.page}>
        <Text style={s.title}>Tax invoice {d.code}</Text>
        <KV k="From" v={d.org.legalName ?? d.org.name} />
        {d.org.gstin ? <KV k="Our GSTIN" v={d.org.gstin} /> : null}
        <KV k="Bill to" v={d.billTo ?? 'As per agreement'} />
        {d.gstin ? <KV k="Their GSTIN" v={d.gstin} /> : null}
        <KV k="Invoice date" v={d.issueDate} />
        {d.dueDate ? <KV k="Due date" v={d.dueDate} /> : null}
        <KV k="Place of supply" v={d.placeOfSupply} />
        <KV k="SAC" v={d.sac} />
        <View style={{ marginTop: 12 }}>
          {d.lines.map((l, i) => (
            <Row key={i} a={l.label} b={rs(l.amountPaise)} />
          ))}
          <Row a="Taxable value" b={rs(d.subtotalPaise)} bold />
          {d.cgstPaise ? <Row a="CGST 9%" b={rs(d.cgstPaise)} /> : null}
          {d.sgstPaise ? <Row a="SGST 9%" b={rs(d.sgstPaise)} /> : null}
          {d.igstPaise ? <Row a="IGST 18%" b={rs(d.igstPaise)} /> : null}
          <Row a="Invoice total" b={rs(d.totalPaise)} bold />
          {d.tdsPaise ? <Row a="Less TDS the payer may deduct" b={rs(d.tdsPaise)} /> : null}
        </View>
        <Text style={s.note}>Demo document with sample data. Not a valid tax invoice.</Text>
      </Page>
    </Document>
  );
}
