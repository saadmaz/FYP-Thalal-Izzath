import { IS_DEMO } from '../../api/client';
import {
  ImportResult,
  TRANSFER_COLUMNS,
  type ImportAction,
  type TransferEntity,
  type TransferFormat,
} from '@fyp/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ChangeEvent } from 'react';
import { useCan } from '../../api/auth';
import { apiPost } from '../../api/client';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ErrorNote,
  IconChip,
  PageHeader,
  Tabs,
  buttonClass,
} from '../../components/ui';
import type { Tone } from '../../lib/format';

const ENTITIES: { id: TransferEntity; label: string; key: string }[] = [
  { id: 'assets', label: 'Assets', key: 'Rows match on the equipment code (code).' },
  {
    id: 'stock',
    label: 'Stock',
    key: 'One row per item and location. Rows match on sku, or on barcode when sku is blank. A qty is recorded as a stock count.',
  },
  {
    id: 'people',
    label: 'People',
    key: 'Rows match on id, as exported. Leave id blank to add a person.',
  },
];

const ACTION_TONE: Record<ImportAction, Tone> = {
  create: 'green',
  update: 'blue',
  unchanged: 'grey',
  error: 'rose',
};

function Glyph({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}

const DOWNLOAD = 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2';
const UPLOAD = 'M12 21V9m0 0-4 4m4-4 4 4M4 7V5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2';

/** Reads a file as base64 for the JSON import request. */
async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Export to CSV/XLSX, edit in a spreadsheet, and import with a dry-run preview. */
export function DataPage() {
  const [entity, setEntity] = useState<TransferEntity>('assets');
  const info = ENTITIES.find((e) => e.id === entity)!;
  return (
    <section className="space-y-4">
      <PageHeader
        title="Import and export"
        description="Download a sheet, edit it in Excel or Sheets, and import it back"
      />
      <Tabs items={ENTITIES} value={entity} onChange={setEntity} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={
              <span className="flex items-center gap-3">
                <IconChip size="sm">
                  <Glyph d={DOWNLOAD} />
                </IconChip>
                Export
              </span>
            }
          />
          <div className="space-y-4 p-5 sm:p-6">
            <p className="text-sm text-slate-600">{info.key}</p>
            <div>
              <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                Columns
              </p>
              <div className="flex flex-wrap gap-1.5">
                {TRANSFER_COLUMNS[entity].map((c) => (
                  <span
                    key={c}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-600"
                  >
                    {c}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['xlsx', 'csv'] as const).map((f) =>
                IS_DEMO ? (
                  <Button key={f} disabled>
                    Export {f.toUpperCase()}
                  </Button>
                ) : (
                  <a
                    key={f}
                    href={`/v1/export/${entity}?format=${f}`}
                    download
                    className={buttonClass(f === 'xlsx' ? 'primary' : 'secondary')}
                  >
                    Export {f.toUpperCase()}
                  </a>
                ),
              )}
              {IS_DEMO && (
                <span className="text-xs text-slate-500">Exports need the live server.</span>
              )}
            </div>
            <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
              Prefer XLSX when editing in Excel: CSV opened in Excel can lose the leading zeros of
              UIDs. Lists of tags or cards are separated by “;”. A blank tags or cards cell leaves
              them as they are.
            </p>
          </div>
        </Card>
        <ImportPanel key={entity} entity={entity} />
      </div>
    </section>
  );
}

function ImportPanel({ entity }: { entity: TransferEntity }) {
  const canImport = useCan(entity === 'people' ? 'admin' : 'data.import');
  const client = useQueryClient();
  const [file, setFile] = useState<{ name: string; format: TransferFormat; content: string }>();
  const [onlyChanges, setOnlyChanges] = useState(true);
  const run = useMutation({
    mutationFn: (commit: boolean) =>
      apiPost(ImportResult, `/v1/import/${entity}`, {
        format: file!.format,
        content: file!.content,
        commit,
      }),
    onSuccess: (result) => {
      if (result.committed) void client.invalidateQueries();
    },
  });

  const header = (
    <CardHeader
      title={
        <span className="flex items-center gap-3">
          <IconChip size="sm" color="blue">
            <Glyph d={UPLOAD} />
          </IconChip>
          Import
        </span>
      }
    />
  );

  if (!canImport) {
    return (
      <Card>
        {header}
        <p className="p-5 text-sm text-slate-500 sm:p-6">
          Importing {entity} needs {entity === 'people' ? 'the owner' : 'an owner or manager'}.
        </p>
      </Card>
    );
  }

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const format: TransferFormat = f.name.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv';
    setFile({ name: f.name, format, content: await toBase64(f) });
    run.reset();
  };

  const result = run.data;
  const pending = result ? result.summary.create + result.summary.update : 0;
  const rows = result?.rows.filter((r) => !onlyChanges || r.action !== 'unchanged') ?? [];

  return (
    <Card>
      {header}
      <div className="space-y-4 p-5 sm:p-6">
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/60 px-4 py-8 text-center transition-colors hover:border-mint hover:bg-mint-light/40">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-white text-slate-500 shadow-card">
            <Glyph d={UPLOAD} />
          </span>
          <span className="text-sm font-semibold text-charcoal">
            {file ? file.name : 'Choose a spreadsheet'}
          </span>
          <span className="text-xs text-slate-500">
            {file ? 'Choose another file to replace it' : '.xlsx or .csv, as exported'}
          </span>
          <input
            type="file"
            accept=".csv,.xlsx"
            className="sr-only"
            onChange={(e) => void choose(e)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {file && (
            <Button onClick={() => run.mutate(false)} disabled={run.isPending}>
              {run.isPending && !result ? 'Checking…' : 'Preview'}
            </Button>
          )}
          {result && !result.committed && (
            <Button
              variant="primary"
              disabled={run.isPending || result.summary.error > 0 || pending === 0}
              onClick={() => run.mutate(true)}
            >
              {result.summary.error > 0
                ? 'Fix the errors to import'
                : pending === 0
                  ? 'Nothing to change'
                  : `Apply ${pending} change${pending === 1 ? '' : 's'}`}
            </Button>
          )}
        </div>
        {run.error && <ErrorNote error={run.error} />}
        {result && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {result.committed && <Badge tone="green">Imported</Badge>}
              {(['create', 'update', 'unchanged', 'error'] as const).map((a) => (
                <Badge key={a} tone={ACTION_TONE[a]}>
                  {result.summary[a]} {a}
                </Badge>
              ))}
              <label className="ml-auto flex items-center gap-1 text-xs text-slate-500">
                <input
                  type="checkbox"
                  checked={onlyChanges}
                  onChange={(e) => setOnlyChanges(e.target.checked)}
                />
                Hide unchanged rows
              </label>
            </div>
            {result.warnings.map((w) => (
              <p key={w} className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                {w}
              </p>
            ))}
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Row</th>
                    <th>Key</th>
                    <th>Result</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.line} className="align-top">
                      <td className="text-slate-500">{r.line}</td>
                      <td className="font-mono text-xs">{r.key}</td>
                      <td>
                        <Badge tone={ACTION_TONE[r.action]}>{r.action}</Badge>
                      </td>
                      <td className="space-y-0.5 px-3 py-2 text-xs">
                        {r.errors.map((e) => (
                          <p key={e} className="text-rose-700">
                            {e}
                          </p>
                        ))}
                        {r.changes.map((c) => (
                          <p key={c.field}>
                            <span className="font-semibold">{c.field}</span>:{' '}
                            <span className="text-slate-500 line-through">{c.from || '—'}</span> →{' '}
                            {c.to || '—'}
                          </p>
                        ))}
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="p-4 text-center text-slate-500">
                        Every row matches what is recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
