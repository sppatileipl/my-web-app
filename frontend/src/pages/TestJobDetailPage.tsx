import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate, showDateTime } from '../lib/requests';
import { duration, JOB_EVENT_LABEL, JOB_QUERY_KEYS, JobDetail } from '../lib/testjobs';
import { CalibrationBadge } from '../components/EquipmentBadges';
import { JobStatusBadge } from '../components/JobBadges';
import { JobForm } from '../components/JobForm';
import { JobCheckPoints, JobFiles } from '../components/JobRecords';
import { JobResults } from '../components/JobResults';
import { ReportLinks } from '../components/ReportLinks';
import { ErrorBox } from '../components/ui';

export function TestJobDetailPage() {
  const { id } = useParams();
  const { t } = useAuth();
  const query = useQuery({
    queryKey: ['test-job', id], refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: JobDetail }>(`/test-jobs/${id}`)).data,
  });
  if (!query.data) {
    return query.error ? <ErrorBox message={errorText(query.error)} /> : <p className="text-slate-500">{t('loading')}</p>;
  }
  return <Job key={query.data.id} job={query.data} reload={() => query.refetch()} />;
}

type Action = { path: string; method: string; body: object };

function Job({ job, reload }: { job: JobDetail; reload: () => Promise<unknown> }) {
  const { t, can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);

  const changed = async () => {
    for (const key of JOB_QUERY_KEYS.filter((k) => k !== 'test-job')) client.invalidateQueries({ queryKey: [key] });
    await reload();
  };
  const act = useMutation({
    mutationFn: (a: Action) => api(`/test-jobs/${job.id}${a.path}`, a.method, a.body),
    onSuccess: async (_r, a) => {
      if (a.method === 'DELETE') {
        client.invalidateQueries({ queryKey: ['test-jobs'] });
        navigate('/test-jobs');
      } else await changed();
    },
    // A refused action usually means the job changed meanwhile.
    onError: () => { reload(); },
  });
  const withReason = (path: string, method: string, question: string) => {
    const reason = window.prompt(question)?.trim();
    if (reason) act.mutate({ path, method, body: { reason, version: job.version } });
  };
  const timer = (action: 'start' | 'stop') => act.mutate({ path: '/timer', method: 'POST', body: { action, version: job.version } });
  const submit = () => {
    if (window.confirm(t('confirmSubmitJob'))) act.mutate({ path: '/submit', method: 'POST', body: { version: job.version } });
  };
  // One step to a digital report draft with its PDF, from this job and the other finished tests of the sample.
  const quick = useMutation({
    mutationFn: async (printFormat: 'INTERNAL' | 'NABL') =>
      (await api<{ data: { id: number; pdfError: string | null } }>('/reports/quick', 'POST', { jobId: job.id, printFormat })).data,
    onSuccess: (r) => {
      client.invalidateQueries({ queryKey: ['reports'] });
      navigate(`/reports/${r.id}`, { state: { pdfError: r.pdfError } });
    },
  });
  const makeReport = (format: 'INTERNAL' | 'NABL') => {
    if (window.confirm(t('confirmQuickReport'))) quick.mutate(format);
  };
  const locked = dirty || act.isPending || quick.isPending;
  const a = job.actions;
  const facts: [string, string][] = [
    [t('samples'), `${job.sampleCode} · ${job.sampleDescription}`],
    [t('requestNumber'), job.requestNumber],
    [t('testTemplates'), `${job.templateCode} r${job.templateRevision}`],
    [t('engineer'), job.engineerName],
    [t('plannedDates'), `${showDate(job.plannedStart)} – ${showDate(job.plannedEnd)}${job.overdue ? ` · ${t('overdue')}` : ''}`],
    ...(job.instructions ? [[t('instructions'), job.instructions] as [string, string]] : []),
    ...(job.procedureText ? [[t('procedureText'), job.procedureText] as [string, string]] : []),
    ...(job.acceptanceCriteria ? [[t('acceptanceCriteria'), job.acceptanceCriteria] as [string, string]] : []),
    ...(job.submittedAt ? [[t('jeSubmitted'), `${job.submittedBy} · ${showDateTime(job.submittedAt)}`] as [string, string]] : []),
    ...(job.cancelReason ? [[t('jobCancelled'), job.cancelReason] as [string, string]] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold">{job.jobNumber}</h1>
          <JobStatusBadge status={job.status} />
          <span>{job.testName}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/test-jobs" className="btn-secondary">{t('testJobs')}</Link>
          <Link to={`/samples/${job.sampleId}`} className="btn-secondary">{job.sampleCode}</Link>
          {job.status === 'SUBMITTED' && can('reports.prepare') && (
            <>
              <button className="btn-primary" disabled={locked} onClick={() => makeReport('INTERNAL')}>
                {t(quick.isPending ? 'working' : 'createReportFromJob')} · {t('printFormatInternalShort')}
              </button>
              <button className="btn-secondary" disabled={locked} onClick={() => makeReport('NABL')}>
                {t('createReportFromJob')} · {t('printFormatNablShort')}
              </button>
            </>
          )}
          {a.edit && <button className="btn-secondary" disabled={locked} onClick={() => setEditing(true)}>{t('editPlan')}</button>}
          {a.cancel && <button className="btn-secondary" disabled={locked} onClick={() => withReason('/cancel', 'POST', t('reasonForCancel'))}>{t('cancelJob')}</button>}
          {a.reopen && <button className="btn-secondary" disabled={locked} onClick={() => withReason('/reopen', 'POST', t('reasonForReopen'))}>{t('reopenJob')}</button>}
          {a.remove && !job.startedAt && <button className="btn-secondary !text-red-700" disabled={locked} onClick={() => withReason('', 'DELETE', t('reasonForDelete'))}>{t('deleteJob')}</button>}
        </div>
      </div>
      <ErrorBox message={act.error ? errorText(act.error) : quick.error ? errorText(quick.error) : ''} />
      {job.calibrationLapsed && <ErrorBox message={t('calibrationLapsedWarning')} />}

      <div className="grid gap-4 lg:grid-cols-3">
        <dl className="card grid gap-3 p-4 text-sm sm:grid-cols-2 lg:col-span-2">
          {facts.map(([label, value]) => (
            <div key={label}><dt className="text-slate-500">{label}</dt><dd className="whitespace-pre-line">{value}</dd></div>
          ))}
        </dl>
        <div className="card space-y-3 p-4 text-sm">
          <h2 className="text-lg font-semibold">{t('testTimer')}</h2>
          <p><span className="font-mono text-2xl">{duration(job.timer.totalSeconds)}</span> {t('hoursMinutes')}
            {job.timer.running && <span className="ml-2 font-semibold text-emerald-700">● {t('timerRunning')}</span>}</p>
          <div className="flex gap-2">
            {a.startTimer && <button className="btn-primary" disabled={locked} onClick={() => timer('start')}>{t('startTimer')}</button>}
            {a.stopTimer && <button className="btn-primary" disabled={locked} onClick={() => timer('stop')}>{t('stopTimer')}</button>}
            {a.submit && <button className="btn-secondary" disabled={locked} onClick={submit}>{t('submitForReview')}</button>}
          </div>
          {dirty && <p className="text-amber-700">{t('saveFirst')}</p>}
          {job.timer.entries.map((e) => (
            <p key={e.id} className="text-xs text-slate-500">
              {showDateTime(e.startedAt)} → {e.stoppedAt ? showDateTime(e.stoppedAt) : '…'} · {e.startedBy}
            </p>
          ))}
        </div>
      </div>

      <div className="card overflow-x-auto p-4">
        <h2 className="mb-2 text-lg font-semibold">{t('equipment')}</h2>
        {!job.equipment.length ? <p className="text-sm text-slate-500">{t('noRecords')}</p> : (
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>{[t('equipmentId'), t('name'), t('certificateUsed'), t('nextDueDate'), t('calibrationNow')]
                .map((h) => <th key={h} className="px-2 py-2">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {job.equipment.map((e) => (
                <tr key={e.id}>
                  <td className="px-2 py-1"><Link className="link-btn font-mono" to={`/equipment/${e.id}`}>{e.equipmentCode}</Link></td>
                  <td className="px-2 py-1">{e.name}</td>
                  <td className="px-2 py-1">{e.certificateNumber ?? '—'}</td>
                  <td className="px-2 py-1">{e.calibrationDueDate ? showDate(e.calibrationDueDate) : '—'}</td>
                  <td className="px-2 py-1"><CalibrationBadge state={e.calibrationState} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <JobResults job={job} onDirty={setDirty} onSaved={changed} />
      {/* Shown for long tests, and wherever a check point already exists. */}
      {(job.status !== 'SCHEDULED') && <JobCheckPoints job={job} locked={locked} onChanged={changed} />}
      <JobFiles job={job} locked={locked} onChanged={changed} />
      <ReportLinks jobId={job.id} />

      <div className="card space-y-2 p-4 text-sm">
        <h2 className="text-lg font-semibold">{t('history')}</h2>
        {job.events.map((e) => (
          <div key={e.id} className="border-t border-slate-100 pt-2">
            <strong>{JOB_EVENT_LABEL[e.eventType] ? t(JOB_EVENT_LABEL[e.eventType]) : e.eventType}</strong>
            <span className="text-slate-500"> · {e.userName} · {showDateTime(e.createdAt)}</span>
            {e.details && <div className="text-slate-600">{e.details}</div>}
          </div>
        ))}
      </div>
      {editing && <JobForm job={job} onClose={() => setEditing(false)} onSaved={async () => { setEditing(false); await changed(); }} />}
    </div>
  );
}
