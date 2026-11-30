import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { showDate, showDateTime } from '../lib/requests';
import { REPORT_EVENT_LABEL, reportKindLabel, ReportDetail, ReportMachine } from '../lib/reports';
import { ReportForm } from '../components/ReportForm';
import { ReportRevisions } from '../components/ReportRevisions';
import { ReportStatusBadge } from '../components/ReportStatusBadge';
import { VerdictBadge } from '../components/TestMasterBadges';
import { ErrorBox } from '../components/ui';

export function ReportDetailPage() {
  const { id } = useParams();
  const { t } = useAuth();
  const query = useQuery({
    queryKey: ['report', id], refetchOnMount: 'always',
    queryFn: async () => (await api<{ data: ReportDetail }>(`/reports/${id}`)).data,
  });
  if (!query.data) {
    return query.error ? <ErrorBox message={errorText(query.error)} /> : <p className="text-slate-500">{t('loading')}</p>;
  }
  return <Report key={query.data.id} report={query.data} reload={() => query.refetch()} />;
}

type Action = { path: string; method: string; body: object };

function Report({ report, reload }: { report: ReportDetail; reload: () => Promise<unknown> }) {
  const { t, can } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);

  const changed = async () => {
    client.invalidateQueries({ queryKey: ['reports'] });
    await reload();
  };
  const act = useMutation({
    mutationFn: async (a: Action) => {
      await api(`/reports/${report.id}${a.path}`, a.method, a.body);
      if (a.method === 'DELETE') {
        client.invalidateQueries({ queryKey: ['reports'] });
        navigate('/reports');
      } else await changed();
    },
    // A refused action usually means the report changed meanwhile.
    onError: () => { reload(); },
  });
  const withReason = (path: string, method: string, question: string) => {
    const reason = window.prompt(question)?.trim();
    if (reason) act.mutate({ path, method, body: { reason, version: report.version } });
  };
  const submit = () => {
    if (window.confirm(t('confirmSubmitReport'))) {
      act.mutate({ path: '/submit', method: 'POST', body: { version: report.version } });
    }
  };
  const a = report.actions;
  const facts: [string, string][] = [
    [t('reportKind'), t(reportKindLabel(report.source))],
    [t('samples'), `${report.sampleCode} · ${report.sampleDescription}`],
    [t('requestNumber'), report.requestNumber],
    [t('labReference'), report.labReference ?? '—'],
    [t('ulrNumber'), report.ulrNumber ?? '—'],
    [t('reportDate'), showDate(report.reportDate)],
    [t('engineer'), report.engineerName],
    // Only what was typed in. Blank fields are filled from the request and sample when the PDF is made.
    ...([
      ['customerDetails', report.customerDetails], ['printedProductCode', report.productCode],
      ['productGroup', report.productGroup], ['reportSpecification', report.specification],
      ['testEnvironment', report.environment], ['conformityStatement', report.statement],
    ] as const).flatMap(([key, value]) => (value ? [[t(key), value] as [string, string]] : [])),
    ...(report.remarks ? [[t('remarks'), report.remarks] as [string, string]] : []),
    ...(report.submittedAt ? [[t('reSubmitted'), `${report.submittedBy} · ${showDateTime(report.submittedAt)}`] as [string, string]] : []),
  ];
  const machines: ReportMachine[] = [...report.jobEquipment, ...report.equipment];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold">{report.reportNumber}</h1>
          <ReportStatusBadge status={report.status} />
          <span>{report.title}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/reports" className="btn-secondary">{t('testReports')}</Link>
          <Link to={`/samples/${report.sampleId}`} className="btn-secondary">{report.sampleCode}</Link>
          {a.edit && <button className="btn-secondary" disabled={act.isPending} onClick={() => setEditing(true)}>{t('editReport')}</button>}
          {a.submit && (
            <button className="btn-primary" disabled={act.isPending || report.submitBlockers.length > 0} onClick={submit}>
              {t('submitForReview')}
            </button>
          )}
          {a.returnToDraft && <button className="btn-secondary" disabled={act.isPending} onClick={() => withReason('/return', 'POST', t('reasonForReturn'))}>{t('returnReport')}</button>}
          {a.cancel && <button className="btn-secondary !text-red-700" disabled={act.isPending} onClick={() => withReason('/cancel', 'POST', t('reasonForCancel'))}>{t('cancelReport')}</button>}
          {a.remove && <button className="btn-secondary !text-red-700" disabled={act.isPending} onClick={() => withReason('', 'DELETE', t('reasonForDelete'))}>{t('deleteReport')}</button>}
        </div>
      </div>
      <ErrorBox message={act.error ? errorText(act.error) : ''} />
      {report.returnReason && <ErrorBox message={`${t('returnedBecause')}: ${report.returnReason}`} />}
      {report.cancelReason && <ErrorBox message={`${t('rsCancelled')}: ${report.cancelReason}`} />}
      {report.unlinkedFailedJobs.length > 0 && (
        <ErrorBox message={`${t('unlinkedFailed')} ${report.unlinkedFailedJobs.join(', ')}`} />
      )}
      {report.submitBlockers.length > 0 && (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-medium">{t('beforeSubmit')}</p>
          <ul className="list-disc pl-5">{report.submitBlockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <dl className="card grid gap-3 p-4 text-sm sm:grid-cols-2 lg:col-span-2">
          {facts.map(([label, value]) => (
            <div key={label}><dt className="text-slate-500">{label}</dt><dd className="whitespace-pre-line break-words">{value}</dd></div>
          ))}
          <div><dt className="text-slate-500">{t('conclusion')}</dt><dd>{report.conclusion ? <VerdictBadge verdict={report.conclusion} /> : '—'}</dd></div>
        </dl>
        <div className="card space-y-2 p-4 text-sm">
          <h2 className="text-lg font-semibold">{t('coveredJobs')}</h2>
          {!report.jobs.length && <p className="text-slate-500">{t('noRecords')}</p>}
          {report.jobs.map((j) => (
            <div key={j.id} className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
              {can('jobs.view') ? <Link className="link-btn font-mono" to={`/test-jobs/${j.id}`}>{j.jobNumber}</Link> : <span>{j.jobNumber}</span>}
              <VerdictBadge verdict={j.verdict} />
              <span>{j.testName} · {j.engineerName}</span>
            </div>
          ))}
        </div>
      </div>

      <ReportRevisions report={report} onChanged={changed} />

      <div className="card overflow-x-auto p-4">
        <h2 className="mb-2 text-lg font-semibold">{t('equipment')}</h2>
        {!machines.length ? <p className="text-sm text-slate-500">{t('noRecords')}</p> : (
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left">
              <tr>{[t('equipmentId'), t('name'), t('jobNumber'), t('certificateUsed'), t('nextDueDate')]
                .map((h) => <th key={h} className="px-2 py-2">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {machines.map((m) => (
                <tr key={`${m.id}-${m.jobNumber ?? ''}`}>
                  <td className="px-2 py-1"><Link className="link-btn font-mono" to={`/equipment/${m.id}`}>{m.equipmentCode}</Link></td>
                  <td className="px-2 py-1">{m.name}</td>
                  <td className="px-2 py-1">{m.jobNumber ?? '—'}</td>
                  <td className="px-2 py-1">{m.certificateNumber ?? '—'}</td>
                  <td className="px-2 py-1">{m.calibrationDueDate ? showDate(m.calibrationDueDate) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card space-y-2 p-4 text-sm">
        <h2 className="text-lg font-semibold">{t('history')}</h2>
        {report.events.map((e) => (
          <div key={e.id} className="border-t border-slate-100 pt-2">
            <strong>{REPORT_EVENT_LABEL[e.eventType] ? t(REPORT_EVENT_LABEL[e.eventType]) : e.eventType}</strong>
            <span className="text-slate-500"> · {e.userName} · {showDateTime(e.createdAt)}</span>
            {e.details && <div className="break-words text-slate-600">{e.details}</div>}
          </div>
        ))}
      </div>
      {editing && <ReportForm report={report} onClose={() => setEditing(false)} onSaved={async () => { setEditing(false); await changed(); }} />}
    </div>
  );
}
