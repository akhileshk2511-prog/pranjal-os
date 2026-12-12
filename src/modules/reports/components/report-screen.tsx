// Server-rendered report screen: controls, exports, schedule, chart and table.
import Link from 'next/link';
import { PageHeader } from '@/components/app/page-header';
import { buttonVariants } from '@/components/ui/button';
import type { ReportFilterKey, ReportResult } from '../types';
import { queryString, ReportControls, type ControlOptions, type ControlState } from './report-controls';
import { ReportChartView, ReportTable } from './report-table';
import { ScheduleDialog } from './schedule-dialog';

export function ReportScreen({
  result, base, state, usesDates, filters, options, exportQuery, canExport, schedule, extraActions,
}: {
  result: ReportResult;
  base: string;
  state: ControlState;
  usesDates: boolean;
  filters: ReportFilterKey[];
  options: ControlOptions;
  exportQuery: Record<string, string>;
  canExport: boolean;
  schedule: { reportKey?: string; reportId?: string; people: { id: string; name: string; hasPhone: boolean }[]; meId: string } | null;
  extraActions?: React.ReactNode;
}) {
  const q = queryString(state, exportQuery);
  return (
    <>
      <PageHeader
        title={result.name}
        description={result.description}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {extraActions}
            {canExport ? (
              <>
                <a href={`/app/reports/export?${q}&format=csv`} className={buttonVariants({ variant: 'secondary' })} data-testid="export-csv" download>CSV</a>
                <a href={`/app/reports/export?${q}&format=xlsx`} className={buttonVariants({ variant: 'secondary' })} data-testid="export-xlsx" download>Excel</a>
              </>
            ) : null}
            {schedule ? <ScheduleDialog reportKey={schedule.reportKey} reportId={schedule.reportId} reportName={result.name} people={schedule.people} meId={schedule.meId} /> : null}
          </div>
        }
      />
      <div className="grid gap-5 px-4 pb-10 md:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <ReportControls base={base} state={state} usesDates={usesDates} filters={filters} options={options} />
          <Link href="/app/reports" className="text-ui text-fg-muted hover:text-fg">All reports</Link>
        </div>
        {result.chart && result.rows.length > 1 ? <ReportChartView chart={result.chart} columns={result.columns} rows={result.rows} /> : null}
        <ReportTable result={result} />
        <p className="text-caption text-fg-muted" data-testid="report-meta">
          {result.rows.length.toLocaleString('en-IN')} rows. Ran in {result.ms.toLocaleString('en-IN')} ms.
        </p>
      </div>
    </>
  );
}
