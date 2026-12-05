const express = require("express");

const {
  iniciarSesion,
  consultarSesion,
  cerrarSesion,
} = require("../controllers/authController");

const router = express.Router();

router.get("/sesion", consultarSesion);

router.post("/login", iniciarSesion);

router.post("/logout", cerrarSesion);

module.exports = router;
