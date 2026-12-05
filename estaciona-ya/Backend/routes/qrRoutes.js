const express = require("express");

const { obtenerEnlace, generarQR } = require("../controllers/qrController");

const router = express.Router();

router.get("/", obtenerEnlace);
router.get("/qr", generarQR);

module.exports = router;
