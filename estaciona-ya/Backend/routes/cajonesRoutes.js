const express = require("express");

const {
  listarCajones,
  listarNiveles,
  obtenerCajon,
  crearCajon,
  actualizarCajon,
  eliminarCajon,
} = require("../controllers/cajonesController");

const router = express.Router();

router.get("/niveles", listarNiveles);
router.get("/cajones", listarCajones);
router.get("/cajones/:id", obtenerCajon);
router.post("/cajones", crearCajon);
router.put("/cajones/:id", actualizarCajon);
router.delete("/cajones/:id", eliminarCajon);

module.exports = router;
