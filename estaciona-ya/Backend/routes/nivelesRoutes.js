const express = require("express");

const router = express.Router();

const nivelesController = require("../controllers/nivelesController");

router.get("/:id/cajones", nivelesController.obtenerCajones);

module.exports = router;
