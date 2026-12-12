'use client';
// Import dialog: upload a CSV/XLSX, map columns (auto-suggested), preview 20 rows with validation,
// then run as a dry run or a real import in the background with live progress and an error report.
import { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { DownloadIcon, FileSpreadsheetIcon, UploadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useRealtime } from '@/lib/realtime/client';
import type { Topic } from '@/integrations/realtime/types';
import { cn } from '@/lib/utils';
import { getImportStatus, previewImport, startImport, type ImportPreview } from '../actions';
import { missingRequired, templateCsv, validateRows } from '../parse';
import { IMPORT_SPECS, type ImportEntity } from '../specs';
import type { ImportProgress, ImportSpec, Mapping } from '../types';

export interface ImportDialogProps {
  entity: ImportEntity;
  /** Custom trigger; defaults to an "Import" button. */
  trigger?: React.ReactNode;
  /** Called after a real (not dry run) import finishes, e.g. to refresh a table. */
  onDone?: (p: ImportProgress) => void;
  /** Open straight away (used by the lazy wrapper after the first click). */
  defaultOpen?: boolean;
}

type Step = 'upload' | 'map' | 'run';

const selectCls =
  'h-9 w-full rounded-sm border border-border bg-surface px-2 text-ui text-fg focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring aria-invalid:border-danger';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ImportDialog({ entity, trigger, onDone, defaultOpen = false }: ImportDialogProps) {
  const spec = IMPORT_SPECS[entity] as unknown as ImportSpec<unknown>;
  const [open, setOpen] = useState(defaultOpen);
  const [step, setStep] = useState<Step>('upload');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const reset = () => {
    setStep('upload');
    setPreview(null);
    setMapping({});
    setProgress(null);
    setError(null);
    if (pollRef.current) clearInterval(pollRef.current);
  };

  const finished = (p: ImportProgress) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = null;
    if (!p.dryRun && p.status === 'succeeded') onDone?.(p);
  };

  const onProgress = (p: ImportProgress) => {
    if (!preview || p.importId !== preview.importId) return;
    setProgress(p);
    if (p.status === 'succeeded' || p.status === 'failed') finished(p);
  };

  useRealtime(step === 'run' && preview ? (preview.topic as Topic) : null, (e) => {
    if (e.event === 'import.progress') onProgress(e.data as ImportProgress);
  });

  const checks = useMemo(() => {
    if (!preview) return [];
    const sheet = { headers: preview.headers, rows: preview.sample, lineNumbers: preview.sampleLines };
    return validateRows(spec, sheet, mapping);
  }, [preview, mapping, spec]);
  const missing = useMemo(() => missingRequired(spec, mapping), [spec, mapping]);
  const badRows = checks.filter((c) => !c.ok).length;
  const mappedFields = spec.fields.filter((f) => mapping[f.key]);

  async function onFile(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setError(null);
    const fd = { entity, file: f };
    const res = await previewImport(fd);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPreview(res.data);
    setMapping(res.data.suggested);
    setStep('map');
  }

  async function run(dryRun: boolean) {
    if (!preview) return;
    setBusy(true);
    setError(null);
    const res = await startImport({ entity, importId: preview.importId, mapping, dryRun });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setProgress({ importId: preview.importId, status: 'pending', dryRun, total: preview.totalRows, processed: 0, created: 0, updated: 0, errors: 0 });
    setStep('run');
    // Fallback in case the realtime stream is not connected.
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      const s = await getImportStatus({ importId: preview.importId });
      if (s.ok && s.data) onProgress(s.data);
    }, 2500);
  }

  const done = progress && (progress.status === 'succeeded' || progress.status === 'failed');
  const pct = progress && progress.total ? Math.round((progress.processed / progress.total) * 100) : 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) {
          if (progress && !done) toast('The import keeps running in the background. You will get a notification when it ends.');
          reset();
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="secondary" size="sm">
            <UploadIcon className="size-4" aria-hidden /> Import
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto" data-testid="import-dialog">
        <DialogHeader>
          <DialogTitle>Import {spec.label.toLowerCase()}</DialogTitle>
          <DialogDescription>
            {step === 'upload' && 'Upload a CSV or Excel (.xlsx) file. The first row with column names is used as the header.'}
            {step === 'map' && preview && `${preview.fileName}: ${preview.totalRows.toLocaleString('en-IN')} rows. Match each field to a column in your file.`}
            {step === 'run' && preview && `${progress?.dryRun ? 'Dry run of' : 'Importing'} ${preview.fileName}`}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <p role="alert" className="rounded-sm border border-danger/40 bg-danger/5 px-3 py-2 text-ui text-danger">
            {error}
          </p>
        )}

        {step === 'upload' && (
          <div className="grid gap-4">
            <label
              className={cn(
                'flex cursor-pointer flex-col items-center gap-2 rounded-md border-2 border-dashed border-border px-6 py-10 text-center hover:border-primary',
                busy && 'pointer-events-none opacity-60',
              )}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void onFile(e.dataTransfer.files[0]);
              }}
            >
              <FileSpreadsheetIcon className="size-8 text-fg-muted" aria-hidden />
              <span className="text-ui font-medium">{busy ? 'Reading file...' : 'Drop a file here or click to choose'}</span>
              <span className="text-caption text-fg-muted">.csv or .xlsx, up to 10 MB and 20,000 rows</span>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xlsm,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                data-testid="import-file"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
            </label>
            <Button variant="link" size="sm" className="justify-self-start" onClick={() => download(`${entity}-template.csv`, templateCsv(spec))}>
              <DownloadIcon className="size-4" aria-hidden /> Download a template
            </Button>
          </div>
        )}

        {step === 'map' && preview && (
          <div className="grid gap-5">
            <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              {spec.fields.map((f) => (
                <div key={f.key} className="grid gap-1">
                  <label htmlFor={`map-${f.key}`} className="text-caption font-medium text-fg">
                    {f.label}
                    {f.required && <span className="text-danger"> *</span>}
                  </label>
                  <select
                    id={`map-${f.key}`}
                    className={selectCls}
                    value={mapping[f.key] ?? ''}
                    aria-invalid={f.required && !mapping[f.key] ? true : undefined}
                    onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value }))}
                  >
                    <option value="">Skip</option>
                    {preview.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                  {f.hint && <span className="text-caption text-fg-muted">{f.hint}</span>}
                </div>
              ))}
            </div>

            <div className="grid gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-ui font-semibold">Preview of the first {preview.sample.length} rows</h3>
                {badRows > 0 ? (
                  <Badge variant="warning">{badRows} with problems</Badge>
                ) : (
                  <Badge variant="success">All look good</Badge>
                )}
              </div>
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="w-full text-caption" data-testid="import-preview">
                  <thead className="bg-surface-muted text-left">
                    <tr>
                      <th className="px-2 py-1.5 font-medium">Row</th>
                      {mappedFields.map((f) => (
                        <th key={f.key} className="px-2 py-1.5 font-medium whitespace-nowrap">
                          {f.label}
                        </th>
                      ))}
                      <th className="px-2 py-1.5 font-medium">Check</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.sample.map((row, i) => {
                      const c = checks[i];
                      return (
                        <tr key={i} className={cn('border-t border-border', c && !c.ok && 'bg-warning/5')}>
                          <td className="px-2 py-1 tabular-nums text-fg-muted">{preview.sampleLines[i]}</td>
                          {mappedFields.map((f) => {
                            const idx = preview.headers.indexOf(mapping[f.key]!);
                            return (
                              <td key={f.key} className="max-w-48 truncate px-2 py-1">
                                {idx >= 0 ? row[idx] : ''}
                              </td>
                            );
                          })}
                          <td className="px-2 py-1">{c && !c.ok ? <span className="text-danger">{c.error}</span> : <span className="text-success">OK</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {missing.length > 0 && <p className="text-caption text-danger">Map the required fields: {missing.join(', ')}</p>}
            </div>
          </div>
        )}

        {step === 'run' && progress && (
          <div className="grid gap-3" data-testid="import-progress" data-status={progress.status}>
            <div
              className="h-2 overflow-hidden rounded-full bg-surface-muted"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label="Import progress"
            >
              <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
            </div>
            <p className="text-ui tabular-nums">
              {progress.processed.toLocaleString('en-IN')} of {progress.total.toLocaleString('en-IN')} rows checked.{' '}
              {progress.dryRun ? `${progress.created.toLocaleString('en-IN')} would be created` : `${progress.created.toLocaleString('en-IN')} created`}
              {progress.updated > 0 && `, ${progress.updated.toLocaleString('en-IN')} updated`}
              {`, ${progress.errors.toLocaleString('en-IN')} with errors.`}
            </p>
            {done && (
              <div className="flex flex-wrap items-center gap-3" data-testid="import-summary">
                <Badge variant={progress.status === 'failed' ? 'danger' : progress.errors ? 'warning' : 'success'}>
                  {progress.status === 'failed' ? 'Import failed' : progress.dryRun ? 'Dry run finished' : 'Import finished'}
                </Badge>
                {progress.errors > 0 && (
                  <a className="text-ui text-primary underline" href={`/api/imports/${progress.importId}/errors`} download data-testid="import-errors-link">
                    Download error report
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {step === 'map' && (
            <>
              <Button variant="ghost" onClick={reset} disabled={busy}>
                Choose another file
              </Button>
              <Button variant="secondary" onClick={() => void run(true)} disabled={busy || missing.length > 0}>
                Dry run
              </Button>
              <Button onClick={() => void run(false)} disabled={busy || missing.length > 0}>
                Import {preview?.totalRows.toLocaleString('en-IN')} rows
              </Button>
            </>
          )}
          {step === 'run' && done && progress?.dryRun && (
            <Button onClick={() => setStep('map')}>Back to mapping</Button>
          )}
          {step === 'run' && done && !progress?.dryRun && (
            <Button onClick={() => setOpen(false)}>Close</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
