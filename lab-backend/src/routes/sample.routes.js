const router = require("express").Router();
const { authMiddleware } = require("../middlewares/auth.middleware");
const { requireAdmin } = require("../middlewares/role.middleware");
const { requireSampleServiceAccess } = require('../middlewares/sampleServiceAccess.middleware');
const {
  getSamples,
  getSample,
  patchSampleStatus,
  getSampleServices,
  updateServiceStatus,
  patchNoReactivesUsed,
  emitReport,
  postResult,
  getKanban,
  assignAnalista,
  getMyAnalyses
} = require("../controllers/sample.controller");
const { upload } = require("../middlewares/upload.middleware");

router.use(authMiddleware);
router.get('/my-analyses', getMyAnalyses);
router.patch('/sample-services/:id/status', requireSampleServiceAccess, updateServiceStatus);
router.patch('/sample-services/:id/no-reactives-used', requireSampleServiceAccess, patchNoReactivesUsed);
router.post('/sample-services/:id/result', requireSampleServiceAccess, upload.array('archivos', 10), postResult);
router.post('/:id/emit-report', requireAdmin, emitReport);
router.get('/kanban', requireAdmin, getKanban);
router.get('/:id', getSample);

// Después las genéricas con :id
router.get('/', requireAdmin, getSamples);
router.patch('/:id/status', requireAdmin, patchSampleStatus);
router.get('/:id/services', getSampleServices);

router.patch('/sample-services/:id/assign', requireAdmin, assignAnalista);


module.exports = router;
