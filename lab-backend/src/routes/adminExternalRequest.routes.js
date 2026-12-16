const router = require('express').Router();
const { authMiddleware } = require('../middlewares/auth.middleware');
const { requireAdmin } = require('../middlewares/role.middleware');
const controller = require('../controllers/externalRequest.controller');

router.use(authMiddleware, requireAdmin);
router.get('/', controller.getAdminSubmissions);
router.get('/:id', controller.getAdminSubmission);
router.patch('/:id/review', controller.patchAdminReview);
router.get('/:id/client-match', controller.getAdminClientMatch);
router.post('/:id/client', controller.postAdminClient);

module.exports = router;
