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
import { Badge, Button, Card, ErrorNote, SectionTitle } from '../../components/ui';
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
      <SectionTitle
        title="Import and export"
        subtitle="Download a sheet, edit it in Excel or Sheets, and import it back"
      />
      <div className="flex gap-1" role="tablist">
        {ENTITIES.map((e) => (
          <button
            key={e.id}
            type="button"
            role="tab"
            aria-selected={entity === e.id}
            onClick={() => setEntity(e.id)}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
              entity === e.id ? 'bg-charcoal text-white' : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            {e.label}
          </button>
        ))}
      </div>
      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-600">
            <p>{info.key}</p>
            <p className="font-mono text-xs text-slate-400">
              {TRANSFER_COLUMNS[entity].join(', ')}
            </p>
          </div>
          <div className="flex gap-2">
            {(['xlsx', 'csv'] as const).map((f) => (
              <a
                key={f}
                href={`/v1/export/${entity}?format=${f}`}
                download
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-charcoal hover:bg-slate-50"
              >
                Export {f.toUpperCase()}
              </a>
            ))}
          </div>
        </div>
        <p className="text-xs text-slate-400">
          Prefer XLSX when editing in Excel: CSV opened in Excel can lose the leading zeros of UIDs.
          Lists of tags or cards are separated by “;”. A blank tags or cards cell leaves them as
          they are.
        </p>
      </Card>
      <ImportPanel key={entity} entity={entity} />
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

  if (!canImport) {
    return (
      <p className="text-sm text-slate-400">
        Importing {entity} needs {entity === 'people' ? 'the owner' : 'an owner or manager'}.
      </p>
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
    <Card className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="cursor-pointer rounded-lg bg-charcoal px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-800">
          Choose file…
          <input
            type="file"
            accept=".csv,.xlsx"
            className="sr-only"
            onChange={(e) => void choose(e)}
          />
        </label>
        {file && <span className="text-sm text-slate-600">{file.name}</span>}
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
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
                <tr>
                  <th className="px-3 py-2">Row</th>
                  <th className="px-3 py-2">Key</th>
                  <th className="px-3 py-2">Result</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.line} className="align-top">
                    <td className="px-3 py-2 text-slate-400">{r.line}</td>
                    <td className="px-3 py-2 font-mono text-xs">{r.key}</td>
                    <td className="px-3 py-2">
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
                          <span className="text-slate-400 line-through">{c.from || '—'}</span> →{' '}
                          {c.to || '—'}
                        </p>
                      ))}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-4 text-center text-slate-400">
                      Every row matches what is recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}
