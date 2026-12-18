const router = require("express").Router();
const { authMiddleware } = require("../middlewares/auth.middleware");
const { requireAdmin } = require("../middlewares/role.middleware");
const { getLabInfo, getIva, updateIva, getDescuentoMax, updateDescuentoMax } = require("../controllers/settings.controller");

router.use(authMiddleware, requireAdmin);
router.get("/lab-info", getLabInfo);
router.get("/iva", getIva);
router.put("/iva", updateIva);
router.get("/descuento-max", getDescuentoMax);
router.put("/descuento-max", updateDescuentoMax);

module.exports = router;
