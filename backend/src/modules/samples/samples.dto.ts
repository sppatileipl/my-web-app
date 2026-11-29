import { Prisma } from '@prisma/client';

const person = { select: { fullName: true } } as const;

export const sampleListInclude = {
  receiver: person,
  retestOf: { select: { id: true, sampleCode: true } },
  request: {
    select: {
      id: true, requestNumber: true, projectName: true, status: true, requesterId: true, departmentId: true,
      sampleQuantity: true,
      department: { select: { name: true } },
      product: { select: { code: true, name: true } },
    },
  },
} satisfies Prisma.SampleInclude;

export const sampleDetailInclude = {
  ...sampleListInclude,
  retests: { where: { deletedAt: null }, select: { id: true, sampleCode: true }, orderBy: { id: 'asc' } },
  attachments: { where: { deletedAt: null }, orderBy: { id: 'asc' }, include: { uploader: person } },
  events: { orderBy: { id: 'asc' }, include: { performer: person } },
} satisfies Prisma.SampleInclude;

export type SampleListRow = Prisma.SampleGetPayload<{ include: typeof sampleListInclude }>;
export type SampleDetailRow = Prisma.SampleGetPayload<{ include: typeof sampleDetailInclude }>;

/** Only ids and codes of linked samples are returned; opening one re-checks access. */
export const toSampleDto = (s: SampleListRow) => ({
  id: Number(s.id),
  sampleCode: s.sampleCode,
  request: {
    id: Number(s.request.id), requestNumber: s.request.requestNumber, projectName: s.request.projectName,
    status: s.request.status, department: s.request.department.name,
    product: `${s.request.product.code} · ${s.request.product.name}`, requestedQuantity: s.request.sampleQuantity,
  },
  description: s.description, quantity: s.quantity, unit: s.unit,
  batchNumber: s.batchNumber, serialNumbers: s.serialNumbers,
  condition: s.condition, conditionNotes: s.conditionNotes,
  receivedAt: s.receivedAt, receivedFrom: s.receivedFrom, receivedBy: s.receiver.fullName,
  storageLocation: s.storageLocation, status: s.status,
  retestOf: s.retestOf ? { id: Number(s.retestOf.id), sampleCode: s.retestOf.sampleCode } : null,
  retestReason: s.retestReason, version: s.version,
});

export const toSampleDetailDto = (s: SampleDetailRow) => ({
  ...toSampleDto(s),
  retests: s.retests.map((r) => ({ id: Number(r.id), sampleCode: r.sampleCode })),
  attachments: s.attachments.map((a) => ({
    id: Number(a.id), name: a.originalName, category: a.category, sizeBytes: a.sizeBytes,
    uploadedBy: a.uploader.fullName, createdAt: a.createdAt,
  })),
  events: s.events.map((e) => ({
    id: Number(e.id), eventType: e.eventType, toStatus: e.toStatus, location: e.location, handedTo: e.handedTo,
    method: e.method, referenceNo: e.referenceNo, remarks: e.remarks, userName: e.performer.fullName, createdAt: e.createdAt,
  })),
});
