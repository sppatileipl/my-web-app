/** One search box over the records a user may open. Access rules are those of each list page. */
import { prisma } from '../../lib/prisma';
import { AuthUser } from '../../lib/context';
import { visibleRequestWhere } from '../samples/samples.service';
import { SEARCH_LIMIT, SearchKind, searchKinds } from './workspace.policy';

export interface Hit { id: number; ref: string; title: string; detail: string; to: string }

const take = SEARCH_LIMIT + 1; // one extra row tells whether there are more

async function find(kind: SearchKind, actor: AuthUser, q: string): Promise<Hit[]> {
  const like = { contains: q, mode: 'insensitive' as const };
  const visible = { deletedAt: null, AND: [visibleRequestWhere(actor)] };
  const orderBy = { id: 'desc' as const };

  switch (kind) {
    case 'requests': {
      const rows = await prisma.testRequest.findMany({
        where: { AND: [visible, { OR: [
          { requestNumber: like }, { projectName: like }, { sampleDescription: like },
          { product: { name: like } }, { customer: { is: { name: like } } },
        ] }] },
        select: { id: true, requestNumber: true, projectName: true, department: { select: { name: true } } },
        orderBy, take,
      });
      return rows.map((r) => ({
        id: Number(r.id), ref: r.requestNumber, title: r.projectName, detail: r.department.name,
        to: `/requests/${r.id}`,
      }));
    }
    case 'samples': {
      const rows = await prisma.sample.findMany({
        where: { deletedAt: null, request: { is: visible }, OR: [
          { sampleCode: like }, { description: like }, { batchNumber: like }, { serialNumbers: like },
          { request: { is: { requestNumber: like } } },
        ] },
        select: { id: true, sampleCode: true, description: true, request: { select: { requestNumber: true } } },
        orderBy, take,
      });
      return rows.map((r) => ({
        id: Number(r.id), ref: r.sampleCode, title: r.description, detail: r.request.requestNumber,
        to: `/samples/${r.id}`,
      }));
    }
    case 'jobs': {
      const rows = await prisma.testJob.findMany({
        where: { deletedAt: null, OR: [
          { jobNumber: like }, { sample: { is: { sampleCode: like } } },
          { template: { is: { name: like } } }, { engineer: { is: { fullName: like } } },
        ] },
        select: {
          id: true, jobNumber: true, template: { select: { name: true } },
          sample: { select: { sampleCode: true } }, engineer: { select: { fullName: true } },
        },
        orderBy, take,
      });
      return rows.map((r) => ({
        id: Number(r.id), ref: r.jobNumber, title: r.template.name,
        detail: `${r.sample.sampleCode} · ${r.engineer.fullName}`, to: `/test-jobs/${r.id}`,
      }));
    }
    case 'reports': {
      const rows = await prisma.report.findMany({
        where: { deletedAt: null, OR: [
          { reportNumber: like }, { labReference: like }, { ulrNumber: like }, { title: like },
          { sample: { is: { sampleCode: like } } }, { request: { is: { requestNumber: like } } },
        ] },
        select: {
          id: true, reportNumber: true, title: true,
          sample: { select: { sampleCode: true } }, request: { select: { requestNumber: true } },
        },
        orderBy, take,
      });
      return rows.map((r) => ({
        id: Number(r.id), ref: r.reportNumber, title: r.title,
        detail: `${r.sample.sampleCode} · ${r.request.requestNumber}`, to: `/reports/${r.id}`,
      }));
    }
    case 'issuedReports': {
      // Only what was issued is matched and shown, never the live draft of a revision.
      const rows = await prisma.report.findMany({
        where: { deletedAt: null, issueCount: { gt: 0 }, request: { is: visible }, OR: [
          { reportNumber: like }, { request: { is: { requestNumber: like } } },
          { sample: { is: { sampleCode: like } } }, { issues: { some: { title: like } } },
        ] },
        select: {
          id: true, reportNumber: true, sample: { select: { sampleCode: true } },
          request: { select: { requestNumber: true } },
          issues: { select: { title: true }, orderBy: { issueNo: 'desc' }, take: 1 },
        },
        orderBy, take,
      });
      return rows.map((r) => ({
        id: Number(r.id), ref: r.reportNumber, title: r.issues[0]?.title ?? '',
        detail: `${r.sample.sampleCode} · ${r.request.requestNumber}`,
        to: `/issued-reports?search=${encodeURIComponent(r.reportNumber)}`,
      }));
    }
    case 'equipment': {
      const rows = await prisma.equipment.findMany({
        where: { deletedAt: null, OR: [
          { equipmentCode: like }, { name: like }, { make: like }, { model: like },
          { serialNumber: like }, { location: like },
        ] },
        select: { id: true, equipmentCode: true, name: true, location: true },
        orderBy: { equipmentCode: 'asc' }, take,
      });
      return rows.map((r) => ({
        id: Number(r.id), ref: r.equipmentCode, title: r.name, detail: r.location, to: `/equipment/${r.id}`,
      }));
    }
  }
}

export async function search(actor: AuthUser, q: string) {
  const groups = await Promise.all(searchKinds(actor).map(async (kind) => {
    const hits = await find(kind, actor, q);
    return { kind, items: hits.slice(0, SEARCH_LIMIT), more: hits.length > SEARCH_LIMIT };
  }));
  return groups.filter((g) => g.items.length > 0);
}
