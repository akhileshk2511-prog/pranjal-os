"use client";
// Leads list: first 1,000 rows are server-rendered, the rest stream in by keyset pages so client filters stay instant
// up to 10k+ rows. Preset views, orphan chip, bulk reassign with undo, tag, stage change, audited export, J/K/Enter
// navigation (DataTable) and C/W/V quick actions on the active lead.
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Download,
  Flame,
  GitMerge,
  Plus,
  RotateCcw,
  Tag,
  UserRoundX,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/page-header";
import {
  DataTable,
  DetailPanel,
  exportCsv,
  exportXlsx,
  useDetailPanel,
  type BulkAction,
  type DataColumn,
  type FilterDef,
  type FilterValue,
} from "@/components/app/data";
import { EmptyState } from "@/components/brand/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  formatDate,
  formatINRCompact,
  formatPhone,
  formatRelative,
  formatRent,
} from "@/lib/format";
import { cn } from "@/lib/utils";
import { Field, NativeSelect } from "@/modules/admin/components/form-bits";
import { ImportDialog } from "@/modules/imports/components";
import {
  bulkChangeStage,
  bulkReassign,
  bulkTagLeads,
  fetchLeadsPage,
  logLeadExport,
  undoReassign,
} from "../actions";
import {
  isOrphan,
  type LeadListOptions,
  type LeadRow,
  type LeadsPage,
} from "../list-types";
import { LEAD_ORDER_KEY } from "../detail/nav";
import { INTENT_LABEL, PURPOSE_LABEL, TEMP_LABEL } from "../schema";
import { CallDock } from "@/modules/calls/components/call-button";
import { launchCall } from "@/modules/calls/components/call-store";
import dynamic from "next/dynamic";
import { idlePrefetch } from "@/lib/pwa/idle";

// Split out of the first load so the list paints first: the lead record panel, the new lead sheet and the merge
// dialog load on demand and are warmed when the browser is idle, so the first click still opens instantly.
const loadPanel = () => import("../detail/components/lead-panel");
const loadSheet = () => import("./new-lead-form");
const LeadPanel = dynamic(() => loadPanel().then((m) => m.LeadPanel));
const NewLeadSheet = dynamic(() => loadSheet().then((m) => m.NewLeadSheet));
const BookVisitDialog = dynamic(
  () => import("@/modules/visits/components/book-visit-dialog").then((m) => m.BookVisitDialog),
  { ssr: false },
);
const MergeDialog = dynamic(() => import("./merge-dialog").then((m) => m.MergeDialog));

const WhatsAppComposer = dynamic(
  () => import("@/modules/messaging/components/whatsapp-composer").then((m) => m.WhatsAppComposer),
  { ssr: false },
);

const DAY = 86_400_000;
const showPhone = (p: string | null) =>
  p ? (/^\+91\d{10}$/.test(p) ? formatPhone(p) : p) : "Hidden";
const ageDays = (iso: string) =>
  Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / DAY));

export function formatDuration(sec: number | null): string {
  if (sec == null) return "";
  if (sec < 60) return `${sec} s`;
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  if (sec < 86_400) return `${Math.round(sec / 360) / 10} hr`;
  return `${Math.round(sec / 8640) / 10} days`;
}

const BUY_BANDS: [string, number, number | null][] = [
  ["Under 50 L", 0, 50e5],
  ["50 L to 1 Cr", 50e5, 1e7],
  ["1 to 2 Cr", 1e7, 2e7],
  ["2 to 5 Cr", 2e7, 5e7],
  ["5 Cr and above", 5e7, null],
];
const RENT_BANDS: [string, number, number | null][] = [
  ["Rent under 30k", 0, 30e3],
  ["Rent 30k to 60k", 30e3, 60e3],
  ["Rent 60k to 1 L", 60e3, 1e5],
  ["Rent 1 L to 2 L", 1e5, 2e5],
  ["Rent 2 L and above", 2e5, null],
];

export interface LeadsViewProps {
  initial: LeadsPage;
  options: LeadListOptions;
  orphanCount: number;
  currentUserId: string;
  myTeamIds: string[];
  can: {
    create: boolean;
    edit: boolean;
    assign: boolean;
    export: boolean;
    import: boolean;
    mergeContacts: boolean;
  };
}

type PresetId = "all" | "mine" | "team" | "orphans" | "today" | "hot";
const PRESETS: {
  id: PresetId;
  label: string;
  filters: Record<string, FilterValue>;
}[] = [
  { id: "all", label: "All leads", filters: {} },
  { id: "mine", label: "My leads", filters: { mine: true } },
  { id: "team", label: "Team", filters: { myTeam: true } },
  { id: "orphans", label: "Orphans", filters: { orphan: true } },
  { id: "today", label: "New today", filters: { created: "1" } },
  { id: "hot", label: "Hot", filters: { temperature: ["hot"] } },
];

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return (
    el.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) ||
    !!el.closest('[role="dialog"] input, [role="dialog"] textarea')
  );
}

export function LeadsView({
  initial,
  options,
  orphanCount,
  currentUserId,
  myTeamIds,
  can,
}: LeadsViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const panel = useDetailPanel();
  const [rows, setRows] = React.useState<LeadRow[]>(initial.rows);
  const [loadingMore, setLoadingMore] = React.useState(!!initial.next);
  const [orphans, setOrphans] = React.useState(orphanCount);
  const [preset, setPreset] = React.useState<PresetId>(
    () => (search.get("view") as PresetId) || "all",
  );
  const [newOpen, setNewOpen] = React.useState(false);
  const [dialog, setDialog] = React.useState<null | {
    kind: "reassign" | "tag" | "stage";
    rows: LeadRow[];
  }>(null);
  const [merge, setMerge] = React.useState<null | [string, string]>(null);
  const [waLead, setWaLead] = React.useState<null | { id: string; name: string }>(null);
  const [visitLeadId, setVisitLeadId] = React.useState<string | null>(null);
  const filteredRef = React.useRef<LeadRow[]>(initial.rows);

  // Stream the remaining pages (keyset) in the background.
  React.useEffect(() => {
    let alive = true;
    let cursor = initial.next;
    (async () => {
      while (alive && cursor) {
        const page = await fetchLeadsPage({ cursor, limit: 2000 }).catch(
          () => null,
        );
        if (!alive || !page) break;
        setRows((prev) => {
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...page.rows.filter((r) => !seen.has(r.id))];
        });
        cursor = page.next;
      }
      if (alive) setLoadingMore(false);
    })();
    return () => {
      alive = false;
    };
  }, [initial.next]);

  // ?new=1 from Cmd+K or quick add opens the sheet; closing strips it so a refresh does not reopen.
  const sheetOpen = newOpen || search.get("new") === "1";
  // Mount the sheet from its first open on, so closing still animates.
  const [sheetUsed, setSheetUsed] = React.useState(false);
  if (sheetOpen && !sheetUsed) setSheetUsed(true);
  React.useEffect(() => idlePrefetch(loadPanel, loadSheet), []);
  const setSheetOpen = (o: boolean) => {
    setNewOpen(o);
    if (!o && search.get("new") === "1") {
      const p = new URLSearchParams(search.toString());
      p.delete("new");
      router.replace(p.size ? `${pathname}?${p}` : pathname, { scroll: false });
    }
  };

  const refreshHead = React.useCallback(async () => {
    const page = await fetchLeadsPage({ cursor: null, limit: 50 }).catch(
      () => null,
    );
    if (!page) return;
    setRows((prev) => {
      const fresh = new Map(page.rows.map((r) => [r.id, r]));
      const kept = prev.filter((r) => !fresh.has(r.id));
      return [...page.rows, ...kept];
    });
  }, []);

  const ownerName = React.useMemo(
    () => new Map(options.owners.map((o) => [o.id, o])),
    [options.owners],
  );
  const teamMembers = React.useMemo(
    () => new Map(options.teams.map((t) => [t.id, new Set(t.memberIds)])),
    [options.teams],
  );
  const myTeamMembers = React.useMemo(() => {
    const s = new Set<string>([currentUserId]);
    for (const id of myTeamIds)
      for (const m of teamMembers.get(id) ?? []) s.add(m);
    return s;
  }, [myTeamIds, teamMembers, currentUserId]);
  const stageLabel = React.useMemo(() => {
    const pipelinesWithStages = new Set(
      options.stages.map((s) => s.pipelineId),
    );
    const many = pipelinesWithStages.size > 1;
    return new Map(
      options.stages.map((s) => [
        s.id,
        many ? `${s.pipelineName}: ${s.name}` : s.name,
      ]),
    );
  }, [options.stages]);

  const patchRows = (ids: string[], patch: (r: LeadRow) => LeadRow) => {
    const set = new Set(ids);
    setRows((prev) => prev.map((r) => (set.has(r.id) ? patch(r) : r)));
  };
  const withOwner = (r: LeadRow, ownerUserId: string | null): LeadRow => {
    const o = ownerUserId ? ownerName.get(ownerUserId) : null;
    return {
      ...r,
      ownerUserId,
      ownerName: o?.name ?? null,
      ownerActive: !!o?.isActive,
    };
  };

  const columns = React.useMemo<DataColumn<LeadRow>[]>(
    () => [
      {
        id: "name",
        header: "Name",
        width: "minmax(200px,2fr)",
        value: (r) => r.name,
        cell: (r) => (
          <div className="min-w-0">
            <div className="truncate font-medium">{r.name}</div>
            <div className="truncate text-caption text-fg-muted">
              {r.code} ·{" "}
              {INTENT_LABEL[r.intent as keyof typeof INTENT_LABEL] ?? r.intent}
            </div>
          </div>
        ),
      },
      {
        id: "phone",
        header: "Mobile",
        width: "150px",
        value: (r) => showPhone(r.phone),
        cell: (r) => (
          <span className="tabular-nums" data-testid="lead-phone">
            {showPhone(r.phone)}
          </span>
        ),
      },
      {
        id: "source",
        header: "Source",
        width: "130px",
        hideBelow: "md",
        value: (r) => r.sourceName ?? r.sourceKey ?? "",
      },
      {
        id: "stage",
        header: "Stage",
        width: "140px",
        value: (r) => r.stageName,
        cell: (r) => (
          <Badge
            variant={
              r.stageCategory === "won"
                ? "success"
                : r.stageCategory === "lost"
                  ? "neutral"
                  : "brand"
            }
          >
            {r.stageName}
          </Badge>
        ),
      },
      {
        id: "temperature",
        header: "Temp",
        width: "84px",
        value: (r) => r.temperature,
        cell: (r) => (
          <Badge
            variant={
              r.temperature === "hot"
                ? "danger"
                : r.temperature === "warm"
                  ? "warning"
                  : "info"
            }
          >
            {TEMP_LABEL[r.temperature as keyof typeof TEMP_LABEL] ??
              r.temperature}
          </Badge>
        ),
      },
      {
        id: "score",
        header: "Score",
        width: "70px",
        align: "right",
        value: (r) => r.score,
      },
      {
        id: "owner",
        header: "Owner",
        width: "140px",
        value: (r) => r.ownerName ?? "",
        cell: (r) =>
          isOrphan(r) ? (
            <Badge variant="danger">
              {r.ownerUserId
                ? `${r.ownerName ?? "Owner"} (inactive)`
                : "Unassigned"}
            </Badge>
          ) : (
            <span className="truncate">{r.ownerName}</span>
          ),
      },
      {
        id: "budget",
        header: "Budget",
        width: "110px",
        hideBelow: "lg",
        align: "right",
        value: (r) => r.budgetMaxPaise ?? r.rentMaxPaise ?? null,
        cell: (r) =>
          r.budgetMaxPaise
            ? formatINRCompact(r.budgetMaxPaise)
            : r.rentMaxPaise
              ? formatRent(r.rentMaxPaise)
              : "",
      },
      {
        id: "lastActivity",
        header: "Last activity",
        width: "120px",
        hideBelow: "md",
        value: (r) => (r.lastActivityAt ? new Date(r.lastActivityAt) : null),
        cell: (r) =>
          r.lastActivityAt ? formatRelative(r.lastActivityAt) : "None",
      },
      {
        id: "nextTask",
        header: "Next task",
        width: "140px",
        hideBelow: "lg",
        value: (r) => (r.nextTaskAt ? new Date(r.nextTaskAt) : null),
        cell: (r) =>
          r.nextTaskAt ? (
            <span
              title={r.nextTaskTitle ?? undefined}
              className={cn(
                Date.parse(r.nextTaskAt) < Date.now() && "text-danger-text",
              )}
            >
              {formatDate(r.nextTaskAt)}
            </span>
          ) : (
            <span className="text-fg-muted">None</span>
          ),
      },
      {
        id: "age",
        header: "Age",
        width: "64px",
        align: "right",
        hideBelow: "md",
        value: (r) => ageDays(r.createdAt),
        cell: (r) => `${ageDays(r.createdAt)}d`,
      },
      {
        id: "reEngaged",
        header: "Re-engaged",
        width: "100px",
        hideBelow: "lg",
        value: (r) => r.reEngagedCount,
        cell: (r) =>
          r.reEngagedCount ? (
            <Badge variant="accent">{r.reEngagedCount}x</Badge>
          ) : (
            ""
          ),
      },
      {
        id: "ttfc",
        header: "First contact",
        width: "110px",
        hideBelow: "lg",
        align: "right",
        value: (r) => r.timeToFirstContactSeconds,
        cell: (r) => formatDuration(r.timeToFirstContactSeconds),
      },
    ],
    [],
  );

  const filters = React.useMemo<FilterDef<LeadRow>[]>(() => {
    const has = (v: FilterValue, x: string | null) =>
      Array.isArray(v) && x != null && (v as string[]).includes(x);
    const sinceDays = (v: string) => {
      const n = Number(v);
      if (n === 1) {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        return d.getTime();
      }
      return Date.now() - n * DAY;
    };
    return [
      {
        id: "source",
        label: "Source",
        kind: "multi",
        options: options.sources.map((s) => ({ value: s.id, label: s.name })),
        test: (r, v) => has(v, r.sourceId),
      },
      {
        id: "stage",
        label: "Stage",
        kind: "multi",
        options: options.stages.map((s) => ({
          value: s.id,
          label: stageLabel.get(s.id) ?? s.name,
        })),
        test: (r, v) => has(v, r.stageId),
      },
      {
        id: "owner",
        label: "Owner",
        kind: "multi",
        options: [
          { value: "__none", label: "Unassigned" },
          ...options.owners.map((o) => ({
            value: o.id,
            label: o.isActive ? o.name : `${o.name} (inactive)`,
          })),
        ],
        test: (r, v) => has(v, r.ownerUserId ?? "__none"),
      },
      {
        id: "team",
        label: "Team",
        kind: "select",
        options: options.teams.map((t) => ({ value: t.id, label: t.name })),
        test: (r, v) =>
          !!r.ownerUserId && !!teamMembers.get(v as string)?.has(r.ownerUserId),
      },
      {
        id: "temperature",
        label: "Temperature",
        kind: "multi",
        options: (["hot", "warm", "cold"] as const).map((t) => ({
          value: t,
          label: TEMP_LABEL[t],
        })),
        test: (r, v) => has(v, r.temperature),
      },
      {
        id: "microMarket",
        label: "Micro-market",
        kind: "multi",
        options: options.microMarkets.map((m) => ({
          value: m.id,
          label: m.name,
        })),
        test: (r, v) =>
          r.microMarketIds.some((id) => (v as string[]).includes(id)),
      },
      {
        id: "intent",
        label: "Looking to",
        kind: "multi",
        options: Object.entries(INTENT_LABEL).map(([value, label]) => ({
          value,
          label,
        })),
        test: (r, v) => has(v, r.intent),
      },
      {
        id: "purpose",
        label: "Purpose",
        kind: "multi",
        options: Object.entries(PURPOSE_LABEL).map(([value, label]) => ({
          value,
          label,
        })),
        test: (r, v) => has(v, r.purpose),
      },
      {
        id: "budget",
        label: "Budget band",
        kind: "select",
        options: [
          ...BUY_BANDS.map(([l, a, b]) => ({
            value: `b|${a}|${b ?? ""}`,
            label: l,
          })),
          ...RENT_BANDS.map(([l, a, b]) => ({
            value: `r|${a}|${b ?? ""}`,
            label: l,
          })),
        ],
        test: (r, v) => {
          const [k, a, b] = String(v).split("|");
          const val = k === "b" ? r.budgetMaxPaise : r.rentMaxPaise;
          if (val == null) return false;
          const rupees = val / 100;
          return rupees >= Number(a) && (b === "" || rupees < Number(b));
        },
      },
      {
        id: "created",
        label: "Created",
        kind: "select",
        options: [
          { value: "1", label: "Today" },
          { value: "7", label: "Last 7 days" },
          { value: "30", label: "Last 30 days" },
          { value: "90", label: "Last 90 days" },
        ],
        test: (r, v) => Date.parse(r.createdAt) >= sinceDays(String(v)),
      },
      {
        id: "reEngaged",
        label: "Re-engaged",
        kind: "boolean",
        test: (r, v) => (v ? r.reEngagedCount > 0 : true),
      },
      {
        id: "orphan",
        label: "Orphan",
        kind: "boolean",
        test: (r, v) =>
          v ? isOrphan(r) && (r.status === "new" || r.status === "open") : true,
      },
      {
        id: "mine",
        label: "Mine",
        kind: "boolean",
        test: (r, v) => (v ? r.ownerUserId === currentUserId : true),
      },
      {
        id: "myTeam",
        label: "My team",
        kind: "boolean",
        test: (r, v) =>
          v ? !!r.ownerUserId && myTeamMembers.has(r.ownerUserId) : true,
      },
    ];
  }, [options, stageLabel, teamMembers, myTeamMembers, currentUserId]);

  // ------------------------------------------------------------------------------------------- bulk

  const runReassign = async (target: LeadRow[], ownerUserId: string | null) => {
    const r = await bulkReassign({
      leadIds: target.map((x) => x.id),
      ownerUserId,
    });
    if (!r.ok) return toast.error(r.error);
    const undo = r.data.undo;
    patchRows(
      undo.map((u) => u.leadId),
      (row) => withOwner(row, ownerUserId),
    );
    setOrphans((n) =>
      Math.max(
        0,
        n +
          (ownerUserId
            ? -target.filter(isOrphan).length
            : target.filter((t) => !isOrphan(t)).length),
      ),
    );
    toast.success(
      `Reassigned ${r.data.changed} lead${r.data.changed === 1 ? "" : "s"}`,
      {
        duration: 10_000,
        action: {
          label: "Undo",
          onClick: async () => {
            const u = await undoReassign({ changes: undo });
            if (!u.ok) return void toast.error(u.error);
            const back = new Map(undo.map((x) => [x.leadId, x.ownerUserId]));
            setRows((prev) =>
              prev.map((row) =>
                back.has(row.id)
                  ? withOwner(row, back.get(row.id) ?? null)
                  : row,
              ),
            );
            setOrphans(orphanCount);
            toast.success("Reassignment undone");
          },
        },
      },
    );
  };

  const bulkActions: BulkAction<LeadRow>[] = [
    ...(can.assign
      ? [
          {
            id: "reassign",
            label: "Reassign",
            icon: <Users aria-hidden />,
            run: (rs: LeadRow[]) => setDialog({ kind: "reassign", rows: rs }),
          },
        ]
      : []),
    ...(can.edit
      ? [
          {
            id: "tag",
            label: "Add tag",
            icon: <Tag aria-hidden />,
            run: (rs: LeadRow[]) => setDialog({ kind: "tag", rows: rs }),
          },
          {
            id: "stage",
            label: "Change stage",
            icon: <RotateCcw aria-hidden />,
            run: (rs: LeadRow[]) => setDialog({ kind: "stage", rows: rs }),
          },
        ]
      : []),
    ...(can.mergeContacts
      ? [
          {
            id: "merge",
            label: "Merge contacts",
            icon: <GitMerge aria-hidden />,
            run: (rs: LeadRow[]) => {
              const ids = [...new Set(rs.map((r) => r.contactId))];
              if (ids.length !== 2)
                return void toast.error(
                  "Select leads of exactly two different people to merge",
                );
              setMerge([ids[0]!, ids[1]!]);
            },
          },
        ]
      : []),
    ...(can.export
      ? [
          {
            id: "export",
            label: "Export selected",
            icon: <Download aria-hidden />,
            variant: "secondary" as const,
            run: (rs: LeadRow[]) =>
              doExport(rs, "csv", { selected: rs.length }),
          },
        ]
      : []),
  ];

  async function doExport(
    target: LeadRow[],
    format: "csv" | "xlsx",
    filters: Record<string, unknown>,
  ) {
    const r = await logLeadExport({ count: target.length, format, filters });
    if (!r.ok) return void toast.error(r.error);
    const cols = columns.filter((c) => !c.noExport);
    const name = `leads-${new Date().toISOString().slice(0, 10)}`;
    if (format === "csv") exportCsv(target, cols, name);
    else await exportXlsx(target, cols, name);
    toast.success(`Exported ${target.length} leads`);
  }

  // ------------------------------------------------------------------------------------------- keyboard C/W/V

  const panelRow = panel.panelId
    ? (rows.find((r) => r.id === panel.panelId) ?? null)
    : null;
  // C, W and V act on the open or highlighted lead. Global chords start with C or G (C L, C V, G C ...), so C waits
  // briefly for a second key and any key right after C or G is left to the chord handler.
  const rowsRef = React.useRef(rows);
  rowsRef.current = rows;
  const panelIdRef = React.useRef(panel.panelId);
  panelIdRef.current = panel.panelId;
  React.useEffect(() => {
    let last = { key: "", at: 0 };
    let pendingC: ReturnType<typeof setTimeout> | null = null;
    const target = () => {
      const id =
        panelIdRef.current ??
        document
          .querySelector('[data-slot="data-table"] [role="row"][data-active]')
          ?.getAttribute("data-row-id");
      return id ? (rowsRef.current.find((r) => r.id === id) ?? null) : null;
    };
    const fire = (k: "c" | "w" | "v") => {
      const row = target();
      if (!row)
        return void toast("Pick a lead first (J and K move, Enter opens)");
      if (k === "c")
        void launchCall({ leadId: row.id });
      if (k === "w") setWaLead({ id: row.id, name: row.name });
      if (k === "v") setVisitLeadId(row.id);
    };
    function onKey(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        isTyping(e.target)
      )
        return;
      const k = e.key.toLowerCase();
      const prev = last;
      last = { key: k, at: Date.now() };
      if (pendingC) {
        clearTimeout(pendingC);
        pendingC = null;
        return; // second key of a C chord
      }
      if ((prev.key === "g" || prev.key === "c") && Date.now() - prev.at < 800)
        return;
      if (k === "c")
        pendingC = setTimeout(() => {
          pendingC = null;
          fire("c");
        }, 600);
      else if (k === "w" || k === "v") fire(k);
    }
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (pendingC) clearTimeout(pendingC);
    };
  }, []);

  const onFiltered = React.useCallback((f: LeadRow[]) => {
    filteredRef.current = f;
    try {
      // The lead record uses this for previous and next.
      sessionStorage.setItem(
        LEAD_ORDER_KEY,
        JSON.stringify(f.slice(0, 2000).map((r) => r.id)),
      );
    } catch {
      // Storage full or blocked: navigation falls back to the record alone.
    }
  }, []);

  const presetDef = PRESETS.find((p) => p.id === preset) ?? PRESETS[0]!;
  const choosePreset = (id: PresetId) => {
    setPreset(id);
    const p = new URLSearchParams(search.toString());
    if (id === "all") p.delete("view");
    else p.set("view", id);
    router.replace(p.size ? `${pathname}?${p}` : pathname, { scroll: false });
  };

  return (
    <>
      <CallDock />
      {visitLeadId ? (
        <BookVisitDialog
          leadId={visitLeadId}
          open
          onOpenChange={(o) => !o && setVisitLeadId(null)}
        />
      ) : null}
      {waLead ? (
        <WhatsAppComposer
          leadId={waLead.id}
          title={waLead.name}
          open
          onOpenChange={(o) => !o && setWaLead(null)}
        />
      ) : null}
      <PageHeader
        title="Leads"
        description={`${rows.length.toLocaleString("en-IN")} leads${loadingMore ? ", loading more" : ""}.`}
        actions={
          <div className="flex flex-wrap gap-2">
            {can.import ? (
              <ImportDialog
                entity="leads"
                onDone={() => {
                  void refreshHead();
                  router.refresh();
                }}
              />
            ) : null}
            {can.create ? (
              <Button onClick={() => setNewOpen(true)}>
                <Plus aria-hidden /> New lead
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="flex flex-col gap-3 px-4 pb-10 md:px-6">
        <div
          className="flex flex-wrap items-center gap-2"
          role="toolbar"
          aria-label="Saved views"
        >
          {PRESETS.map((p) =>
            p.id === "orphans" ? (
              <button
                key={p.id}
                type="button"
                onClick={() => choosePreset(p.id)}
                aria-pressed={preset === p.id}
                data-testid="orphan-chip"
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-ui-sm font-medium max-md:h-11",
                  preset === p.id
                    ? "border-danger bg-danger text-white"
                    : "border-danger/40 bg-danger/10 text-danger-text",
                )}
              >
                <UserRoundX aria-hidden className="size-3.5" /> Orphans
                <span
                  className={cn(
                    "rounded-full px-1.5 text-caption tabular-nums",
                    preset === p.id ? "bg-white/20" : "bg-danger text-white",
                  )}
                  aria-label={`${orphans} orphan leads`}
                >
                  {orphans}
                </span>
              </button>
            ) : (
              <Button
                key={p.id}
                size="sm"
                variant={preset === p.id ? "primary" : "secondary"}
                className="rounded-full"
                aria-pressed={preset === p.id}
                onClick={() => choosePreset(p.id)}
              >
                {p.id === "hot" ? <Flame aria-hidden /> : null}
                {p.label}
              </Button>
            ),
          )}
        </div>
        <DataTable
          key={preset}
          module="leads"
          ariaLabel="Leads"
          rows={rows}
          columns={columns}
          getRowId={(r) => r.id}
          searchText={(r) =>
            `${r.name} ${r.code} ${r.phone ?? ""} ${r.email ?? ""} ${r.ownerName ?? ""} ${r.sourceName ?? ""}`
          }
          searchPlaceholder="Search name, code, mobile or email"
          filters={filters}
          initialView={{ filters: presetDef.filters }}
          bulkActions={bulkActions}
          onOpen={(r) => panel.open(r.id)}
          activeId={panel.panelId}
          onFilteredRowsChange={onFiltered}
          rowClassName={(r) =>
            isOrphan(r) && (r.status === "new" || r.status === "open")
              ? "bg-danger/5"
              : undefined
          }
          toolbar={
            can.export ? (
              <div className="flex gap-1">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    doExport(filteredRef.current, "csv", { view: preset })
                  }
                >
                  <Download aria-hidden /> CSV
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    doExport(filteredRef.current, "xlsx", { view: preset })
                  }
                >
                  <Download aria-hidden /> Excel
                </Button>
              </div>
            ) : null
          }
          empty={
            <EmptyState
              title={
                preset === "orphans" ? "No orphan leads" : "No leads match"
              }
              description={
                preset === "orphans"
                  ? "Every open lead has an active owner."
                  : "Clear a filter or add a lead."
              }
            />
          }
        />
      </div>

      <DetailPanel
        open={!!panel.panelId}
        onClose={panel.close}
        title={panelRow?.name ?? "Lead"}
        subtitle={
          panelRow
            ? `${panelRow.code} · ${showPhone(panelRow.phone)}`
            : undefined
        }
        badges={
          panelRow ? (
            <>
              <Badge variant="brand">{panelRow.stageName}</Badge>
              {isOrphan(panelRow) ? (
                <Badge variant="danger">Orphan</Badge>
              ) : null}
            </>
          ) : null
        }
        actions={
          panel.panelId ? (
            <Button size="sm" variant="secondary" asChild>
              <Link href={`/app/leads/${panel.panelId}`}>Open full record</Link>
            </Button>
          ) : null
        }
      >
        {panel.panelId ? (
          <LeadPanel
            key={panel.panelId}
            leadId={panel.panelId}
            onNavigate={(id) => panel.open(id)}
          />
        ) : null}
      </DetailPanel>

      {sheetUsed ? <NewLeadSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        options={options}
        canAssign={can.assign}
        onDone={(r) => {
          setSheetOpen(false);
          void refreshHead();
          panel.open(r.leadId);
        }}
      /> : null}

      {dialog ? (
        <BulkDialog
          key={`${dialog.kind}-${dialog.rows.map((r) => r.id).join(",").length}-${dialog.rows[0]?.id ?? ""}`}
          state={dialog}
          options={options}
          stageLabel={stageLabel}
          onClose={() => setDialog(null)}
          onReassign={runReassign}
          onTag={async (target, tag) => {
            const r = await bulkTagLeads({
              leadIds: target.map((x) => x.id),
              tag,
            });
            if (!r.ok) return void toast.error(r.error);
            toast.success(`Tagged ${r.data.tagged} leads "${tag}"`);
          }}
          onStage={async (target, stageId) => {
            const r = await bulkChangeStage({
              leadIds: target.map((x) => x.id),
              stageId,
            });
            if (!r.ok) return void toast.error(r.error);
            const s = options.stages.find((x) => x.id === stageId);
            const skipped = new Set(r.data.skipped.map((x) => x.leadId));
            patchRows(
              target.filter((t) => !skipped.has(t.id)).map((t) => t.id),
              (row) =>
                s
                  ? {
                      ...row,
                      stageId,
                      stageName: s.name,
                      stageCategory: s.category,
                    }
                  : row,
            );
            if (r.data.skipped.length)
              toast.warning(
                `Moved ${r.data.moved}. ${r.data.skipped.length} skipped: ${r.data.skipped[0]!.reason}`,
              );
            else
              toast.success(
                `Moved ${r.data.moved} leads to ${s?.name ?? "the stage"}`,
              );
          }}
        />
      ) : null}

      {merge ? (
        <MergeDialog
          contactIds={merge}
          onClose={() => setMerge(null)}
          onMerged={() => {
            setMerge(null);
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function BulkDialog({
  state,
  options,
  stageLabel,
  onClose,
  onReassign,
  onTag,
  onStage,
}: {
  state: null | { kind: "reassign" | "tag" | "stage"; rows: LeadRow[] };
  options: LeadListOptions;
  stageLabel: Map<string, string>;
  onClose: () => void;
  onReassign: (rows: LeadRow[], ownerUserId: string | null) => Promise<unknown>;
  onTag: (rows: LeadRow[], tag: string) => Promise<unknown>;
  onStage: (rows: LeadRow[], stageId: string) => Promise<unknown>;
}) {
  const [value, setValue] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  if (!state) return null;
  const n = state.rows.length;
  const pipelines = new Set(state.rows.map((r) => r.pipelineId));
  const stageChoices = options.stages.filter((s) =>
    pipelines.has(s.pipelineId),
  );
  const title =
    state.kind === "reassign"
      ? `Reassign ${n} lead${n === 1 ? "" : "s"}`
      : state.kind === "tag"
        ? `Tag ${n} lead${n === 1 ? "" : "s"}`
        : `Move ${n} lead${n === 1 ? "" : "s"}`;
  const go = async () => {
    setBusy(true);
    if (state.kind === "reassign")
      await onReassign(state.rows, value === "__none" ? null : value);
    if (state.kind === "tag") await onTag(state.rows, value.trim());
    if (state.kind === "stage") await onStage(state.rows, value);
    setBusy(false);
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {state.kind === "reassign"
              ? "The new owner is notified. You can undo for 10 seconds."
              : state.kind === "stage"
                ? "Leads that need required fields for this stage are skipped."
                : "Tags help you group leads for follow up and segments."}
          </DialogDescription>
        </DialogHeader>
        {state.kind === "reassign" ? (
          <Field id="bulk-owner" label="New owner">
            <NativeSelect
              id="bulk-owner"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            >
              <option value="">Choose a person</option>
              {options.owners
                .filter((o) => o.isActive)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              <option value="__none">Nobody (unassign)</option>
            </NativeSelect>
          </Field>
        ) : state.kind === "tag" ? (
          <Field id="bulk-tag" label="Tag">
            <Input
              id="bulk-tag"
              value={value}
              maxLength={40}
              onChange={(e) => setValue(e.target.value)}
              placeholder="e.g. Diwali expo"
              autoFocus
            />
          </Field>
        ) : (
          <Field
            id="bulk-stage"
            label="Stage"
            hint={
              pipelines.size > 1
                ? "Selected leads are in different pipelines; only leads in the chosen stage pipeline move."
                : undefined
            }
          >
            <NativeSelect
              id="bulk-stage"
              value={value}
              onChange={(e) => setValue(e.target.value)}
            >
              <option value="">Choose a stage</option>
              {stageChoices.map((s) => (
                <option key={s.id} value={s.id}>
                  {stageLabel.get(s.id) ?? s.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy || !value.trim()} onClick={go}>
            {busy ? "Working" : "Apply"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
