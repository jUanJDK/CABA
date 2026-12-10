const router = require("express").Router();
const { authMiddleware } = require("../middlewares/auth.middleware");
const { requireAdmin } = require("../middlewares/role.middleware");
const { createUser, updateUser, resetPassword, getAnalistas, getUsers, changeMyPassword } = require("../controllers/user.controller");

router.use(authMiddleware);

// Cada usuario autenticado puede cambiar únicamente su propia contraseña.
router.patch('/me/password', changeMyPassword);

router.use(requireAdmin);

router.post("/", createUser);
router.put("/:id", updateUser);
router.patch("/:id/reset-password", resetPassword);
router.get("/", getUsers);
router.get("/analistas", getAnalistas);
module.exports = router;
