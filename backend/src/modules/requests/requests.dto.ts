import { Prisma } from '@prisma/client';
import { todayInIndia } from './requests.policy';

const person = { select: { id: true, fullName: true } } as const;

export const listInclude = {
  department: { select: { id: true, name: true } },
  requester: person,
  customer: { select: { id: true, name: true } },
  product: { select: { id: true, code: true, name: true } },
} satisfies Prisma.TestRequestInclude;

export const detailInclude = {
  ...listInclude,
  attachments: { where: { deletedAt: null }, orderBy: { id: 'asc' }, include: { uploader: person } },
  comments: { where: { deletedAt: null }, orderBy: { id: 'asc' }, include: { user: person } },
  history: { orderBy: { id: 'asc' }, include: { changer: person } },
} satisfies Prisma.TestRequestInclude;

export type ListRow = Prisma.TestRequestGetPayload<{ include: typeof listInclude }>;
export type DetailRow = Prisma.TestRequestGetPayload<{ include: typeof detailInclude }>;

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const OPEN = ['PENDING_APPROVAL', 'SENT_BACK', 'SUBMITTED_TO_LAB', 'SAMPLE_RECEIVED'];

export const toListDto = (r: ListRow) => ({
  id: Number(r.id),
  requestNumber: r.requestNumber,
  projectName: r.projectName,
  department: { id: Number(r.department.id), name: r.department.name },
  requester: { id: Number(r.requester.id), name: r.requester.fullName },
  customer: r.customer ? { id: Number(r.customer.id), name: r.customer.name } : null,
  product: { id: Number(r.product.id), code: r.product.code, name: r.product.name },
  sampleDescription: r.sampleDescription,
  sampleQuantity: r.sampleQuantity,
  testsRequired: r.testsRequired,
  priority: r.priority,
  requiredDate: dateOnly(r.requiredDate),
  remarks: r.remarks,
  status: r.status,
  version: r.version,
  overdue: OPEN.includes(r.status) && dateOnly(r.requiredDate) < todayInIndia(),
  submittedAt: r.submittedAt,
  createdAt: r.createdAt,
});

export const toDetailDto = (r: DetailRow) => ({
  ...toListDto(r),
  attachments: r.attachments.map((a) => ({
    id: Number(a.id), name: a.originalName, sizeBytes: a.sizeBytes, uploadedBy: a.uploader.fullName, createdAt: a.createdAt,
  })),
  comments: r.comments.map((c) => ({ id: Number(c.id), body: c.body, userName: c.user.fullName, createdAt: c.createdAt })),
  history: r.history.map((h) => ({
    id: Number(h.id), fromStatus: h.fromStatus, toStatus: h.toStatus, remarks: h.remarks,
    userName: h.changer.fullName, createdAt: h.createdAt,
  })),
});
