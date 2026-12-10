const router = require("express").Router();
const { authMiddleware } = require("../middlewares/auth.middleware");
const { requireAdmin } = require("../middlewares/role.middleware");
const { postDirectRequest, getRequests, getRequestById, getRequestSamples, getRequestPdf } = require("../controllers/request.controller");

router.use(authMiddleware, requireAdmin);
router.post("/", postDirectRequest);
router.get("/", getRequests);
router.get("/:id/pdf", getRequestPdf);
router.get("/:id", getRequestById);
router.get("/:id/samples", getRequestSamples);


module.exports = router;
