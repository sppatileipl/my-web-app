import { Router, Request, Response, RequestHandler } from 'express';
import { asyncHandler, idParam, parse } from '../../lib/http';
import { requestMeta } from '../../lib/context';
import { requirePermission } from '../../middleware/auth';
import { receiveFiles } from '../requests/upload';
import * as equipment from './equipment.service';
import * as calibrations from './calibrations.service';
import * as maintenance from './maintenance.service';
import * as imports from './import.service';
import { receiveCsv } from './import.upload';
import * as v from './equipment.validation';

const view = requirePermission('equipment.view');
const manage = requirePermission('equipment.manage');
const calibrate = requirePermission('equipment.calibrate');
const maintain = requirePermission('equipment.maintain');
const bulkImport = requirePermission('equipment.import');
const idOf = (req: Request) => parse(idParam, req.params).id;
const recordOf = (req: Request) => parse(v.recordParams, req.params);

const mayCertify: RequestHandler = (req, _res, next) => {
  Promise.resolve()
    .then(() => {
      const p = recordOf(req);
      return calibrations.assertCertificateAllowed(p.id, p.recordId);
    })
    .then(() => next(), next);
};

async function sendDownload(res: Response, file: { path: string; name: string; mimeType: string }) {
  // Always sent as a download, never rendered inside the application origin.
  res.attachment(file.name);
  res.type(file.mimeType);
  await new Promise<void>((resolve, reject) => {
    res.sendFile(file.path, { dotfiles: 'allow' }, (err) => (err ? reject(err) : resolve()));
  });
}

export const equipmentRoutes = Router();

equipmentRoutes.get('/', view, asyncHandler(async (req, res) => {
  res.json(await equipment.listEquipment(parse(v.equipmentListQuery, req.query)));
}));
equipmentRoutes.get('/alerts', view, asyncHandler(async (_req, res) => {
  res.json({ data: await equipment.alerts() });
}));
equipmentRoutes.get('/usable', view, asyncHandler(async (req, res) => {
  res.json({ data: await equipment.usableEquipment(parse(v.usableQuery, req.query).on) });
}));
equipmentRoutes.get('/by-code/:code', view, asyncHandler(async (req, res) => {
  res.json({ data: await equipment.findByCode(parse(v.codeParam, req.params).code) });
}));
equipmentRoutes.post('/import/preview', view, bulkImport, receiveCsv, asyncHandler(async (req, res) => {
  res.json({ data: await imports.previewImport(req.file!) });
}));
equipmentRoutes.post('/import', view, bulkImport, receiveCsv, asyncHandler(async (req, res) => {
  const { sha256 } = parse(v.importQuery, req.query);
  res.status(201).json({ data: await imports.commitImport(req.user!, req.file!, sha256, requestMeta(req)) });
}));
equipmentRoutes.get('/:id', view, asyncHandler(async (req, res) => {
  res.json({ data: await equipment.getEquipment(req.user!, idOf(req)) });
}));
equipmentRoutes.get('/:id/qr', view, asyncHandler(async (req, res) => {
  res.json({ data: await equipment.equipmentQr(idOf(req)) });
}));
equipmentRoutes.post('/', view, manage, asyncHandler(async (req, res) => {
  const input = parse(v.createEquipmentSchema, req.body);
  res.status(201).json({ data: await equipment.createEquipment(req.user!, input, requestMeta(req)) });
}));
equipmentRoutes.put('/:id', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const input = parse(v.updateEquipmentSchema, req.body);
  res.json({ data: await equipment.updateEquipment(req.user!, id, input, requestMeta(req)) });
}));
equipmentRoutes.post('/:id/status', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const input = parse(v.statusChangeSchema, req.body);
  res.json({ data: await equipment.changeStatus(req.user!, id, input, requestMeta(req)) });
}));
equipmentRoutes.delete('/:id', view, manage, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const body = parse(v.deleteEquipmentSchema, req.body);
  await equipment.deleteEquipment(req.user!, id, body.reason, body.version, requestMeta(req));
  res.status(204).end();
}));

equipmentRoutes.post('/:id/calibrations', view, calibrate, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const input = parse(v.calibrationSchema, req.body);
  res.status(201).json({ data: await calibrations.addCalibration(req.user!, id, input, requestMeta(req)) });
}));
equipmentRoutes.post('/:id/calibrations/:recordId/void', view, manage, asyncHandler(async (req, res) => {
  const p = recordOf(req);
  await calibrations.voidCalibration(req.user!, p.id, p.recordId, parse(v.voidSchema, req.body).reason, requestMeta(req));
  res.status(204).end();
}));
equipmentRoutes.post('/:id/calibrations/:recordId/certificate', view, calibrate, mayCertify, receiveFiles,
  asyncHandler(async (req, res) => {
    const p = recordOf(req);
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    await calibrations.attachCertificate(req.user!, p.id, p.recordId, files, requestMeta(req));
    res.status(201).end();
  }));
equipmentRoutes.get('/:id/calibrations/:recordId/certificate', view, asyncHandler(async (req, res) => {
  const p = recordOf(req);
  await sendDownload(res, await calibrations.getCertificate(p.id, p.recordId));
}));

equipmentRoutes.post('/:id/maintenance', view, maintain, asyncHandler(async (req, res) => {
  const id = idOf(req);
  const input = parse(v.createMaintenanceSchema, req.body);
  res.status(201).json({ data: await maintenance.scheduleMaintenance(req.user!, id, input, requestMeta(req)) });
}));
equipmentRoutes.put('/:id/maintenance/:recordId', view, maintain, asyncHandler(async (req, res) => {
  const p = recordOf(req);
  const input = parse(v.updateMaintenanceSchema, req.body);
  await maintenance.updateMaintenance(req.user!, p.id, p.recordId, input, requestMeta(req));
  res.status(204).end();
}));
equipmentRoutes.post('/:id/maintenance/:recordId/actions', view, maintain, asyncHandler(async (req, res) => {
  const p = recordOf(req);
  const input = parse(v.maintenanceActionSchema, req.body);
  await maintenance.maintenanceAction(req.user!, p.id, p.recordId, input, requestMeta(req));
  res.status(204).end();
}));

export const calibrationRoutes = Router();
calibrationRoutes.get('/', view, asyncHandler(async (req, res) => {
  res.json(await calibrations.listCalibrations(parse(v.calibrationListQuery, req.query)));
}));

export const maintenanceRoutes = Router();
maintenanceRoutes.get('/', view, asyncHandler(async (req, res) => {
  res.json(await maintenance.listMaintenance(parse(v.maintenanceListQuery, req.query)));
}));
