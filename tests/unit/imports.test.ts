import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  detectHeader,
  errorsToCsv,
  mapRecord,
  missingRequired,
  parseCsv,
  parseFile,
  sheetFromGrid,
  suggestMapping,
  templateCsv,
  validateRows,
  ImportFileError,
} from '@/modules/imports/parse';
import { listingsSpec } from '@/modules/imports/targets/listings-spec';
import { ownersSpec } from '@/modules/imports/targets/owners-spec';

const fixture = readFileSync(new URL('../fixtures/listings-200.csv', import.meta.url), 'utf8');

describe('header detection and parsing', () => {
  it('skips title rows above the real header', () => {
    const grid = [['Pranjal export'], [''], ['Area', 'BHK', 'Rent'], ['Oshiwara', '2', '85000']];
    expect(detectHeader(grid)).toBe(2);
    const s = sheetFromGrid(grid);
    expect(s.headers).toEqual(['Area', 'BHK', 'Rent']);
    expect(s.rows).toEqual([['Oshiwara', '2', '85000']]);
    expect(s.lineNumbers).toEqual([4]);
  });

  it('dedupes headers, names blanks and drops empty rows', () => {
    const s = sheetFromGrid([['Phone', 'Phone', ''], ['1', '2', '3'], ['', ' ', ''], ['4']]);
    expect(s.headers).toEqual(['Phone', 'Phone (2)', 'Column 3']);
    expect(s.rows).toEqual([['1', '2', '3'], ['4', '', '']]);
    expect(s.lineNumbers).toEqual([2, 4]);
  });

  it('parses CSV with BOM, quotes and commas', () => {
    const s = parseCsv('﻿Name,Notes\n"Shah, R","Said ""call later"""\n');
    expect(s.headers).toEqual(['Name', 'Notes']);
    expect(s.rows[0]).toEqual(['Shah, R', 'Said "call later"']);
  });

  it('refuses .xls and unknown types with a clear message', async () => {
    await expect(parseFile('old.xls', new ArrayBuffer(4))).rejects.toThrow(/Save As/);
    await expect(parseFile('photo.png', new ArrayBuffer(4))).rejects.toBeInstanceOf(ImportFileError);
  });

  it('reads an xlsx workbook', async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['Owner name', 'Mobile']);
    ws.addRow(['Ritu Sample', '9000080001']);
    const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
    const s = await parseFile('owners.xlsx', buf);
    expect(s.headers).toEqual(['Owner name', 'Mobile']);
    expect(s.rows[0]).toEqual(['Ritu Sample', '9000080001']);
  });
});

describe('mapping', () => {
  it('auto-suggests the fixture columns', () => {
    const s = parseCsv(fixture);
    const m = suggestMapping(s.headers, listingsSpec.fields);
    expect(m).toMatchObject({
      listingType: 'Listing Type',
      propertyType: 'Property Type',
      microMarket: 'Area',
      bhk: 'BHK',
      carpetSqft: 'Carpet Area (sq ft)',
      price: 'Price',
      rent: 'Monthly Rent',
      deposit: 'Deposit',
      furnishing: 'Furnishing',
      floor: 'Floor',
      totalFloors: 'Total Floors',
      parking: 'Parking',
      availableFrom: 'Available From',
      ownerName: 'Owner Name',
      ownerPhone: 'Owner Phone',
    });
    expect(new Set(Object.values(m)).size).toBe(Object.values(m).length);
    expect(missingRequired(listingsSpec, m)).toEqual([]);
  });

  it('uses fuzzy (contains) matches as a second pass', () => {
    const m = suggestMapping(['Full name of owner', 'Mobile no'], ownersSpec.fields);
    expect(m.phone).toBe('Mobile no');
  });

  it('reports missing required fields by label', () => {
    expect(missingRequired(listingsSpec, { bhk: 'BHK' })).toEqual(['Listing type', 'Area']);
  });

  it('maps a record and treats blanks as missing', () => {
    expect(mapRecord(['A', 'B'], ['x', ''], { a: 'A', b: 'B', __file: 'k' })).toEqual({ a: 'x', b: undefined });
  });
});

describe('row validation', () => {
  const s = parseCsv(fixture);
  const m = suggestMapping(s.headers, listingsSpec.fields);
  const results = validateRows(listingsSpec, s, m);

  it('parses the 200-row fixture with only the planted schema errors', () => {
    expect(results).toHaveLength(200);
    const bad = results.filter((r) => !r.ok);
    // 5 rent rows with no rent and 5 with floor above total floors. Unknown areas fail later, at commit.
    expect(bad).toHaveLength(10);
    expect(bad.some((b) => !b.ok && /Rent is required/.test(b.error))).toBe(true);
  });

  it('turns Indian formats into typed values', () => {
    const first = results[0];
    expect(first?.ok).toBe(true);
    if (!first?.ok) return;
    const d = first.data as Record<string, unknown>;
    expect(d.listingType).toBe('resale');
    expect(d.price).toBe(3_10_00_000 * 100); // ₹3.10 Cr in paise
    expect(d.availableFrom).toBe('2027-02-02');
    expect(d.ownerPhone).toBe('+919000080001');
    expect(d.segment).toBe('residential');
  });

  it('names the field in error messages', () => {
    const one = parseCsv('Type,Area,Price\nRent,Oshiwara,\nSale,Oshiwara,lots\n');
    const r = validateRows(listingsSpec, one, suggestMapping(one.headers, listingsSpec.fields));
    expect(r[0]).toMatchObject({ ok: false, line: 2 });
    expect(!r[0]!.ok && r[0]!.error).toMatch(/^Rent per month: /);
    expect(!r[1]!.ok && r[1]!.error).toMatch(/Price: "lots" is not an amount/);
  });
});

describe('error report and template', () => {
  it('escapes CSV and blocks spreadsheet formulas', () => {
    const csv = errorsToCsv([{ row: 3, error: '=HYPERLINK("x")' }, { row: 4, error: 'Area: "Atlantis", unknown' }]);
    expect(csv.split('\n')[0]).toBe('Row,Problem');
    expect(csv).toContain(`'=HYPERLINK`);
    expect(csv).toContain('"Area: ""Atlantis"", unknown"');
  });

  it('builds a template whose headers auto-map back to every field', () => {
    const t = parseCsv(templateCsv(listingsSpec));
    const m = suggestMapping(t.headers, listingsSpec.fields);
    expect(Object.keys(m).sort()).toEqual(listingsSpec.fields.map((f) => f.key).sort());
    expect(validateRows(listingsSpec, t, m).every((r) => r.ok)).toBe(true);
  });
});
