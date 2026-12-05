/**
 * A test plan in the layout of the lab's Excel format, with a print / save as PDF button.
 * The printed copy is placed directly in <body> so that nothing else of the screen is printed.
 */
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { Template } from '../lib/testmaster';

interface Branding { companyName: string; logo: string | null }

/** 2023-08-28 is shown as 28.08.2023. */
const dotted = (date: string | null) => (date ? date.split('-').reverse().join('.') : '—');

/** The printed plan is a controlled document, so its headings stay in English. */
function Sheet({ plan, brand }: { plan: Template; brand?: Branding }) {
  const cell = 'border border-slate-800 px-2 py-1 align-top';
  const draft = plan.status !== 'ACTIVE';
  return (
    <div className="text-sm text-black">
      <div className="mb-2 flex items-center gap-3">
        {brand?.logo && <img src={brand.logo} alt="" className="h-14" />}
        <div className="flex-1 text-center text-xl font-bold">{brand?.companyName}</div>
      </div>
      {draft && (
        <div className="mb-1 text-right font-bold uppercase text-red-700">
          {plan.status === 'DRAFT' ? 'Draft - not approved' : 'Retired - do not use'}
        </div>
      )}
      <table className="w-full border-collapse">
        <thead>
          <tr><td className={cell} colSpan={5}><b>Title :</b> {plan.name}</td></tr>
          <tr>
            <td className={cell} colSpan={5}>
              <div className="flex flex-wrap justify-between gap-3">
                <span><b>Reference Standard :</b> {plan.referenceStandard ?? '—'}</span>
                <span><b>Date :</b> {dotted(plan.planDate)} ; <b>Rev.</b> {plan.revision} ; <b>Code :</b> {plan.code}</span>
              </div>
            </td>
          </tr>
          <tr>
            <th className={`${cell} w-14`}>Sr. No.</th>
            <th className={`${cell} w-1/4`}>Test Requirement</th>
            <th className={cell} colSpan={2}>Specification</th>
            <th className={`${cell} w-24`}>No of samples</th>
          </tr>
        </thead>
        <tbody>
          {plan.parameters.map((p, i) => (
            <tr key={p.key}>
              <td className={`${cell} text-center`}>{i + 1}</td>
              <td className={`${cell} whitespace-pre-line`}>{p.name}</td>
              <td className={`${cell} whitespace-pre-line border-r-0`}>{p.specification}</td>
              <td className={`${cell} whitespace-pre-line border-l-0`}>{p.condition}</td>
              {i === 0 && <td className={`${cell} text-center`} rowSpan={plan.parameters.length}>{plan.noOfSamples}</td>}
            </tr>
          ))}
          <tr>
            <td className={cell} colSpan={3}>
              <b>Prepared by :</b> {plan.createdBy}<div>{plan.preparedDesignation}</div>
            </td>
            <td className={cell} colSpan={2}>
              {/* Nobody has approved a draft. */}
              <b>Approved by :</b> {plan.activatedBy ?? ''}<div>{plan.activatedBy ? plan.approvedDesignation : ''}</div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function TestPlanSheet({ plan }: { plan: Template }) {
  const { t } = useAuth();
  const brand = useQuery({
    queryKey: ['test-plan-branding'],
    queryFn: async () => (await api<{ data: Branding }>('/test-templates/branding')).data,
  });
  const print = () => {
    document.body.classList.add('printing-plan');
    window.addEventListener('afterprint', () => document.body.classList.remove('printing-plan'), { once: true });
    window.print();
  };
  return (
    <div className="card space-y-3 p-5">
      <div className="flex justify-end">
        <button type="button" className="btn-secondary" disabled={brand.isLoading} onClick={print}>{t('printPlan')}</button>
      </div>
      <div className="overflow-x-auto"><div className="min-w-[44rem]"><Sheet plan={plan} brand={brand.data} /></div></div>
      {createPortal(
        <div className="plan-print"><style>{'@page { size: A4 landscape; margin: 10mm; }'}</style><Sheet plan={plan} brand={brand.data} /></div>,
        document.body,
      )}
    </div>
  );
}
