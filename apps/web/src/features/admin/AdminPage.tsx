import { Role, type AdminPerson, type AdminUser, type ReaderKeyResponse } from '@fyp/shared';
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router';
import { useCan, useMe } from '../../api/auth';
import {
  useAddCard,
  useAdminPeople,
  useAdminReaders,
  useAdminUsers,
  useCreatePerson,
  useCreateReader,
  useCreateUser,
  useRetireCard,
  useRotateReaderKey,
  useResetTotp,
  useSetPassword,
  useUpdatePerson,
  useUpdateReader,
  useUpdateUser,
} from '../../api/admin';
import { useReference } from '../../api/queries';
import {
  Badge,
  Button,
  Card,
  Dialog,
  Empty,
  ErrorNote,
  Field,
  Loading,
  SectionTitle,
  inputClass,
} from '../../components/ui';
import { ROLE_LABEL, relativeTime } from '../../lib/format';

const TABS = ['Logins', 'People & cards', 'Readers'] as const;
type Tab = (typeof TABS)[number];

/** Owner-only: who can sign in, which cards open custody, and which readers may post taps. */
export function AdminPage() {
  const isAdmin = useCan('admin');
  const [tab, setTab] = useState<Tab>('Logins');
  if (!isAdmin) return <Navigate to="/" replace />;
  return (
    <section className="space-y-4">
      <SectionTitle title="Admin" subtitle="Logins, staff cards and NFC readers" />
      <div className="flex gap-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
              tab === t ? 'bg-charcoal text-white' : 'text-slate-500 hover:bg-slate-100'
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Logins' && <UsersTab />}
      {tab === 'People & cards' && <PeopleTab />}
      {tab === 'Readers' && <ReadersTab />}
    </section>
  );
}

// ─── Logins ───

function UsersTab() {
  const users = useAdminUsers();
  const people = useAdminPeople();
  const update = useUpdateUser();
  const resetTotp = useResetTotp();
  const me = useMe().data;
  const [creating, setCreating] = useState(false);
  const [passwordFor, setPasswordFor] = useState<AdminUser>();

  if (users.isPending) return <Loading />;
  if (users.error) return <ErrorNote error={users.error} />;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 p-4">
        <p className="text-sm text-slate-500">
          Changing a role or deactivating a login signs that person out everywhere.
        </p>
        <Button variant="primary" onClick={() => setCreating(true)}>
          New login
        </Button>
      </div>
      {update.error && (
        <div className="p-4">
          <ErrorNote error={update.error} />
        </div>
      )}
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
          <tr>
            <th className="px-4 py-2">Email</th>
            <th className="px-4 py-2">Role</th>
            <th className="px-4 py-2">Person</th>
            <th className="px-4 py-2">Last sign-in</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {users.data.map((u) => (
            <tr key={u.id} className={u.active ? '' : 'text-slate-400'}>
              <td className="px-4 py-2 font-semibold">
                {u.email} {!u.active && <Badge tone="grey">Inactive</Badge>}{' '}
                {u.totpEnabled && <Badge tone="green">2FA</Badge>}
              </td>
              <td className="px-4 py-2">
                <select
                  aria-label={`Role for ${u.email}`}
                  className={inputClass}
                  value={u.role}
                  disabled={update.isPending}
                  onChange={(e) =>
                    update.mutate({ id: u.id, body: { role: e.target.value as Role } })
                  }
                >
                  {Role.options.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </td>
              <td className="px-4 py-2">
                <select
                  aria-label={`Person for ${u.email}`}
                  className={inputClass}
                  value={u.person?.id ?? ''}
                  disabled={update.isPending}
                  onChange={(e) =>
                    update.mutate({ id: u.id, body: { personId: e.target.value || null } })
                  }
                >
                  <option value="">— none —</option>
                  {people.data
                    ?.filter((p) => p.id === u.person?.id || !p.hasLogin)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </td>
              <td className="px-4 py-2 text-slate-500">
                {u.lastLoginAt ? relativeTime(u.lastLoginAt) : 'Never'}
              </td>
              <td className="space-x-2 whitespace-nowrap px-4 py-2 text-right">
                <Button onClick={() => setPasswordFor(u)}>Password</Button>
                {u.totpEnabled && u.id !== me?.id && (
                  <Button
                    disabled={resetTotp.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Turn off two-factor sign-in for ${u.email}? They will be signed out and can sign in with their password alone until they set it up again.`,
                        )
                      )
                        resetTotp.mutate(u.id);
                    }}
                  >
                    Reset 2FA
                  </Button>
                )}
                {u.id !== me?.id && (
                  <Button
                    variant={u.active ? 'danger' : 'secondary'}
                    disabled={update.isPending}
                    onClick={() => update.mutate({ id: u.id, body: { active: !u.active } })}
                  >
                    {u.active ? 'Deactivate' : 'Reactivate'}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {creating && (
        <CreateUserDialog people={people.data ?? []} onClose={() => setCreating(false)} />
      )}
      {passwordFor && (
        <PasswordDialog user={passwordFor} onClose={() => setPasswordFor(undefined)} />
      )}
    </Card>
  );
}

function CreateUserDialog({ people, onClose }: { people: AdminPerson[]; onClose: () => void }) {
  const create = useCreateUser();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('STAFF');
  const [personId, setPersonId] = useState('');
  const [password, setPassword] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate(
      { email, role, password, personId: personId || undefined },
      { onSuccess: onClose },
    );
  };
  return (
    <Dialog open onClose={onClose} title="New login">
      <form className="space-y-3" onSubmit={submit}>
        <Field label="Email">
          <input
            type="email"
            required
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Role">
          <select
            className={inputClass}
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            {Role.options.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Person (needed for a team lead's business scope)">
          <select
            className={inputClass}
            value={personId}
            onChange={(e) => setPersonId(e.target.value)}
          >
            <option value="">— none —</option>
            {people
              .filter((p) => p.active && !p.hasLogin)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Temporary password (12+ characters)">
          <input
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {create.error && <ErrorNote error={create.error} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            Create
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function PasswordDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const set = useSetPassword();
  const [password, setPassword] = useState('');
  return (
    <Dialog open onClose={onClose} title={`New password for ${user.email}`}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          set.mutate({ id: user.id, password }, { onSuccess: onClose });
        }}
      >
        <Field label="Password (12+ characters)">
          <input
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <p className="text-xs text-slate-500">Their open sessions end when you save.</p>
        {set.error && <ErrorNote error={set.error} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={set.isPending}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ─── People and cards ───

function PeopleTab() {
  const people = useAdminPeople();
  const update = useUpdatePerson();
  const retire = useRetireCard();
  const [creating, setCreating] = useState(false);
  const [cardFor, setCardFor] = useState<AdminPerson>();

  if (people.isPending) return <Loading />;
  if (people.error) return <ErrorNote error={people.error} />;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 p-4">
        <p className="text-sm text-slate-500">
          A card UID identifies the person at a reader. Retire a lost card and it stops working at
          once.
        </p>
        <Button variant="primary" onClick={() => setCreating(true)}>
          Add person
        </Button>
      </div>
      {(update.error ?? retire.error) && (
        <div className="p-4">
          <ErrorNote error={update.error ?? retire.error} />
        </div>
      )}
      <ul className="divide-y divide-slate-100">
        {people.data.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-4 p-4 text-sm">
            <div className={`min-w-48 flex-1 ${p.active ? '' : 'text-slate-400'}`}>
              <p className="font-semibold">
                {p.name} {!p.active && <Badge tone="grey">Inactive</Badge>}
              </p>
              <p className="text-xs text-slate-500">
                {[p.jobTitle, p.homeBusiness?.name ?? 'Group-wide', p.hasLogin && 'has a login']
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {p.cards.length === 0 && <span className="text-xs text-slate-400">No card</span>}
              {p.cards.map((c) => (
                <span
                  key={c.id}
                  className={`flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs ${
                    c.active
                      ? 'border-slate-200'
                      : 'border-dashed border-slate-200 text-slate-400 line-through'
                  }`}
                >
                  {c.uid}
                  {c.active && (
                    <button
                      type="button"
                      className="font-sans text-slate-400 hover:text-coral"
                      aria-label={`Retire card ${c.uid}`}
                      disabled={retire.isPending}
                      onClick={() => retire.mutate(c.id)}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="space-x-2 whitespace-nowrap">
              <Button onClick={() => setCardFor(p)} disabled={!p.active}>
                Add card
              </Button>
              <Button
                disabled={update.isPending}
                onClick={() => update.mutate({ id: p.id, body: { active: !p.active } })}
              >
                {p.active ? 'Deactivate' : 'Reactivate'}
              </Button>
            </div>
          </li>
        ))}
        {people.data.length === 0 && <Empty>No people yet.</Empty>}
      </ul>
      {creating && <CreatePersonDialog onClose={() => setCreating(false)} />}
      {cardFor && <AddCardDialog person={cardFor} onClose={() => setCardFor(undefined)} />}
    </Card>
  );
}

function CreatePersonDialog({ onClose }: { onClose: () => void }) {
  const reference = useReference();
  const create = useCreatePerson();
  const [name, setName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [businessId, setBusinessId] = useState('');
  return (
    <Dialog open onClose={onClose} title="Add person">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(
            {
              name,
              jobTitle: jobTitle || undefined,
              homeBusinessId: businessId || undefined,
            },
            { onSuccess: onClose },
          );
        }}
      >
        <Field label="Name">
          <input
            required
            maxLength={100}
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Job title">
          <input
            maxLength={100}
            className={inputClass}
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
          />
        </Field>
        <Field label="Home business">
          <select
            className={inputClass}
            value={businessId}
            onChange={(e) => setBusinessId(e.target.value)}
          >
            <option value="">Group-wide (shared store)</option>
            {reference.data?.businesses.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        {create.error && <ErrorNote error={create.error} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            Add
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function AddCardDialog({ person, onClose }: { person: AdminPerson; onClose: () => void }) {
  const add = useAddCard();
  const [uid, setUid] = useState('');
  return (
    <Dialog open onClose={onClose} title={`Card for ${person.name}`}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate({ personId: person.id, uid }, { onSuccess: onClose });
        }}
      >
        <Field label="Card UID (hex, as the reader shows it)">
          <input
            required
            autoFocus
            placeholder="04:A2:3B:1C"
            className={`${inputClass} font-mono`}
            value={uid}
            onChange={(e) => setUid(e.target.value)}
          />
        </Field>
        {add.error && <ErrorNote error={add.error} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={add.isPending}>
            Register
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ─── Readers ───

function ReadersTab() {
  const readers = useAdminReaders();
  const rotate = useRotateReaderKey();
  const update = useUpdateReader();
  const [creating, setCreating] = useState(false);
  const [issued, setIssued] = useState<ReaderKeyResponse>();

  if (readers.isPending) return <Loading />;
  if (readers.error) return <ErrorNote error={readers.error} />;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 p-4">
        <p className="text-sm text-slate-500">
          A reader key can post taps and nothing else. It is shown once; issuing a new one stops the
          old one.
        </p>
        <Button variant="primary" onClick={() => setCreating(true)}>
          Add reader
        </Button>
      </div>
      {(rotate.error ?? update.error) && (
        <div className="p-4">
          <ErrorNote error={rotate.error ?? update.error} />
        </div>
      )}
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-400">
          <tr>
            <th className="px-4 py-2">Reader</th>
            <th className="px-4 py-2">Where</th>
            <th className="px-4 py-2">Last seen</th>
            <th className="px-4 py-2" />
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {readers.data.map((r) => (
            <tr key={r.id} className={r.active ? '' : 'text-slate-400'}>
              <td className="px-4 py-2 font-semibold">
                {r.name} {!r.active && <Badge tone="grey">Inactive</Badge>}
                {!r.hasKey && <Badge tone="amber">No key</Badge>}
              </td>
              <td className="px-4 py-2">
                {r.site.name}
                {r.location && <span className="text-slate-400"> · {r.location.path}</span>}
              </td>
              <td className="px-4 py-2 text-slate-500">
                {r.lastSeenAt ? relativeTime(r.lastSeenAt) : 'Never'}
              </td>
              <td className="space-x-2 whitespace-nowrap px-4 py-2 text-right">
                <Button
                  disabled={rotate.isPending}
                  onClick={() => rotate.mutate(r.id, { onSuccess: setIssued })}
                >
                  New key
                </Button>
                <Button
                  disabled={update.isPending}
                  onClick={() => update.mutate({ id: r.id, body: { active: !r.active } })}
                >
                  {r.active ? 'Deactivate' : 'Reactivate'}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {creating && (
        <CreateReaderDialog
          onClose={() => setCreating(false)}
          onIssued={(res) => {
            setCreating(false);
            setIssued(res);
          }}
        />
      )}
      {issued && <KeyDialog issued={issued} onClose={() => setIssued(undefined)} />}
    </Card>
  );
}

function CreateReaderDialog({
  onClose,
  onIssued,
}: {
  onClose: () => void;
  onIssued: (res: ReaderKeyResponse) => void;
}) {
  const reference = useReference();
  const create = useCreateReader();
  const [name, setName] = useState('');
  const [siteId, setSiteId] = useState('');
  return (
    <Dialog open onClose={onClose} title="Add reader">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ name, siteId }, { onSuccess: onIssued });
        }}
      >
        <Field label="Name">
          <input
            required
            maxLength={100}
            placeholder="Van 2 dashboard reader"
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Site">
          <select
            required
            className={inputClass}
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
          >
            <option value="">Choose…</option>
            {reference.data?.sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {create.error && <ErrorNote error={create.error} />}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            Add and issue key
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function KeyDialog({ issued, onClose }: { issued: ReaderKeyResponse; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog open onClose={onClose} title={`Key for ${issued.reader.name}`}>
      <p className="text-sm text-slate-500">
        Put this in the reader&apos;s <code>READER_API_KEY</code>. It will not be shown again.
      </p>
      <code className="block break-all rounded-lg bg-slate-50 p-3 font-mono text-sm">
        {issued.apiKey}
      </code>
      <div className="flex justify-end gap-2">
        <Button
          onClick={() =>
            void navigator.clipboard.writeText(issued.apiKey).then(() => setCopied(true))
          }
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
        <Button variant="primary" onClick={onClose}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}
