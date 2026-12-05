import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { ErrorBox, Notice } from '../components/ui';

interface Role { id: number; code: string; name: string; description: string | null; permissions: string[] }
interface Permission { code: string; module: string; description: string }

export function RolesPage() {
  const { t, can } = useAuth();
  const client = useQueryClient();
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<{ data: Role[] }>('/roles').then((r) => r.data) });
  const perms = useQuery({ queryKey: ['permissions'], queryFn: () => api<{ data: Permission[] }>('/roles/permissions').then((r) => r.data) });
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const role = roles.data?.find((r) => r.id === selected) ?? roles.data?.[0];
  const editable = can('roles.manage') && !!role && role.code !== 'SUPER_ADMIN';

  // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when another role or a changed permission list arrives
  useEffect(() => { setChecked(role?.permissions ?? []); }, [role?.id, role?.permissions.join()]);

  const save = useMutation({
    mutationFn: () => api(`/roles/${role!.id}/permissions`, 'PUT', { permissions: checked }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['roles'] }),
  });
  const failure = roles.error ?? perms.error ?? save.error;

  return (
    <div className="space-y-4">
      <h1 className="page-title">{t('roles')}</h1>
      <ErrorBox message={failure ? errorText(failure) : ''} />
      <Notice message={save.isSuccess ? t('saved') : ''} />
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <div className="card p-2">
          {roles.data?.map((r) => (
            <button key={r.id} onClick={() => { setSelected(r.id); save.reset(); }}
              className={`block w-full rounded-md px-3 py-2 text-left text-sm ${role?.id === r.id ? 'bg-sky-700 text-white' : 'hover:bg-slate-100'}`}>
              {r.name}
            </button>
          ))}
        </div>
        <div className="card p-6">
          <p className="mb-4 text-sm text-slate-500">{role?.description}</p>
          <div className="space-y-2">
            {perms.data?.map((p) => (
              <label key={p.code} className="flex items-start gap-3 rounded-md border border-slate-200 p-3 text-sm">
                <input type="checkbox" className="mt-1" disabled={!editable} checked={checked.includes(p.code)}
                  onChange={(e) => { save.reset(); setChecked(e.target.checked ? [...checked, p.code] : checked.filter((c) => c !== p.code)); }} />
                <span><span className="font-medium">{p.description}</span><span className="block font-mono text-xs text-slate-500">{p.module} · {p.code}</span></span>
              </label>
            ))}
          </div>
          {editable && <button className="btn-primary mt-4" disabled={save.isPending} onClick={() => save.mutate()}>{t('save')}</button>}
        </div>
      </div>
    </div>
  );
}
