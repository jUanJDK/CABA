const router = require("express").Router();
const { authMiddleware } = require("../middlewares/auth.middleware");
const { requireAdmin } = require("../middlewares/role.middleware");
const { postDirectRequest, getRequests, getRequestById, getRequestSamples, getRequestPdf, getRequestReport, getRequestReportCheck, getRequestQuoteDraft } = require("../controllers/request.controller");

router.use(authMiddleware, requireAdmin);
router.post("/", postDirectRequest);
router.get("/", getRequests);
router.get("/:id/pdf", getRequestPdf);
router.get("/:id/report-check", getRequestReportCheck);
router.get("/:id/report", getRequestReport);
router.get("/:id", getRequestById);
router.get("/:id/samples", getRequestSamples);
router.get("/:id/quote-draft", getRequestQuoteDraft);


module.exports = router;
