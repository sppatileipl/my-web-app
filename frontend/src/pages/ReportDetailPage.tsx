import { useState } from 'react';
import { useFileViewer } from '../components/FileViewer';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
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
  const [issueError, setIssueError] = useState('');
  // Set when the report was made in one step from a test job but its PDF could not be printed.
  const pdfError = (useLocation().state as { pdfError?: string } | null)?.pdfError;

  const changed = async () => {
    client.invalidateQueries({ queryKey: ['reports'] });
    await reload();
  };
  const act = useMutation({
    mutationFn: async (a: Action) => {
      const result = await api<{ data?: { issued: boolean; issueError: string | null } } | undefined>(`/reports/${report.id}${a.path}`, a.method, a.body);
      // Approving may also issue; if issuing failed the report stays approved and the reason is shown.
      setIssueError(result?.data?.issueError ?? '');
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
  // Approval may carry a comment. Cancelling the prompt stops the action.
  const sign = (path: string, question: string, extra: object = {}) => {
    const comment = window.prompt(question);
    if (comment !== null) {
      act.mutate({ path, method: 'POST', body: { comment: comment.trim().slice(0, 500), version: report.version, ...extra } });
    }
  };
  const issue = () => {
    if (window.confirm(t('confirmIssue'))) act.mutate({ path: '/issue', method: 'POST', body: { version: report.version } });
  };
  const viewer = useFileViewer();
  const pdf = useMutation({
    mutationFn: (i: { id: number; fileName: string }) => viewer.open(`/reports/${report.id}/issues/${i.id}`, i.fileName),
  });
  const submit = () => {
    if (window.confirm(t('confirmSubmitReport'))) {
      act.mutate({ path: '/submit', method: 'POST', body: { version: report.version } });
    }
  };
  const a = report.actions;
  const facts: [string, string][] = [
    [t('reportKind'), t(reportKindLabel(report.source))],
    ...(report.source === 'DIGITAL' ? [[t('printFormat'), t(report.printFormat === 'NABL' ? 'printFormatNabl' : 'printFormatInternal')] as [string, string]] : []),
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
  if (report.reviewedAt) facts.push([t('reviewedByLabel'), `${report.reviewedBy} · ${showDateTime(report.reviewedAt)}`]);
  if (report.approvedAt) facts.push([t('approvedByLabel'), `${report.approvedBy} · ${showDateTime(report.approvedAt)}`]);
  const machines: ReportMachine[] = [...report.jobEquipment, ...report.equipment];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="page-title font-mono">{report.reportNumber}</h1>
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
          {a.approve && can('reports.issue') && (
            <button className="btn-primary" disabled={act.isPending} onClick={() => sign('/approve', t('approveIssuePrompt'), { issueNow: true })}>
              {t(act.isPending ? 'working' : 'approveAndIssue')}
            </button>
          )}
          {a.approve && (
            <button className={can('reports.issue') ? 'btn-secondary' : 'btn-primary'} disabled={act.isPending} onClick={() => sign('/approve', t('approvePrompt'))}>
              {t(can('reports.issue') ? 'approveOnly' : 'approveReport')}
            </button>
          )}
          {a.issue && <button className="btn-primary" disabled={act.isPending} onClick={issue}>{t(act.isPending ? 'working' : 'issueReport')}</button>}
          {a.revise && <button className="btn-secondary" disabled={act.isPending} onClick={() => withReason('/revise', 'POST', t('reasonForRevision'))}>{t('reviseReport')}</button>}
          {a.returnToDraft && <button className="btn-secondary" disabled={act.isPending} onClick={() => withReason('/return', 'POST', t('reasonForReturn'))}>{t('returnReport')}</button>}
          {a.cancel && <button className="btn-secondary !text-red-700" disabled={act.isPending} onClick={() => withReason('/cancel', 'POST', t(report.issueCount > 0 ? 'reasonForWithdraw' : 'reasonForCancel'))}>{t('cancelReport')}</button>}
          {a.remove && <button className="btn-secondary !text-red-700" disabled={act.isPending} onClick={() => withReason('', 'DELETE', t('reasonForDelete'))}>{t('deleteReport')}</button>}
        </div>
      </div>
      <ErrorBox message={act.error ? errorText(act.error) : ''} />
      {issueError && <ErrorBox message={`${t('approvedNotIssued')} ${issueError}`} />}
      {pdfError && <ErrorBox message={`${t('quickReportPdfFailed')} ${pdfError}`} />}
      {report.status === 'UNDER_REVIEW' && (
        <p className="rounded-md border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900">
          {t('awaitingApproval')}
          {report.dutyConflict && ` · ${t('dutyPreparer')}`}
        </p>
      )}
      {report.status === 'APPROVED' && (
        <p className="rounded-md border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900">{t('awaitingIssue')}</p>
      )}
      {report.issueCount > 0 && report.status !== 'ISSUED' && report.status !== 'CANCELLED' && (
        <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {t('revisingNote')} {report.revisionReason}
        </p>
      )}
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
        <dl className="card grid gap-3 p-5 text-sm sm:grid-cols-2 lg:col-span-2">
          {facts.map(([label, value]) => (
            <div key={label}><dt className="text-slate-500">{label}</dt><dd className="whitespace-pre-line break-words">{value}</dd></div>
          ))}
          <div><dt className="text-slate-500">{t('conclusion')}</dt><dd>{report.conclusion ? <VerdictBadge verdict={report.conclusion} /> : '—'}</dd></div>
        </dl>
        <div className="card space-y-2 p-5 text-sm">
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

      {report.issues.length > 0 && (
        <div className="card space-y-2 p-5 text-sm">
          <h2 className="text-lg font-semibold">{t('issuedCopies')}</h2>
          {report.issues.map((i) => (
            <div key={i.id} className="border-t border-slate-100 pt-2">
              <p>
                <strong>{t('issueNumber')} {i.issueNo}</strong>
                <span className="text-slate-500"> · {t('revision')} {i.revisionNo} · {showDateTime(i.issuedAt)} · {i.issuedBy}</span>
              </p>
              <p>{t('reviewedByLabel')}: {i.reviewedBy} · {t('approvedByLabel')}: {i.approvedBy}</p>
              {i.reason && <p>{t('revisionReason')}: {i.reason}</p>}
              {i.fileName ? (
                <button type="button" className="link-btn break-all" title={`SHA-256: ${i.sha256}`} disabled={pdf.isPending}
                  onClick={() => pdf.mutate({ id: i.id, fileName: i.fileName! })}>{i.fileName}</button>
              ) : <p className="text-slate-500">{t('issuedUploadedFiles')}</p>}
            </div>
          ))}
          <ErrorBox message={pdf.error ? errorText(pdf.error) : ''} />
        </div>
      )}

      <ReportRevisions report={report} onChanged={changed} />

      <div className="card overflow-x-auto p-5">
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

      <div className="card space-y-2 p-5 text-sm">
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
