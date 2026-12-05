const nivelesModel = require("../models/nivelesModel");

async function obtenerCajones(req, res) {
  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id <= 0) {
      return res.status(400).json({
        error: "Nivel inválido",
      });
    }

    const nivel = await nivelesModel.buscarNivel(id);

    if (!nivel) {
      return res.status(404).json({
        error: "Nivel no encontrado",
      });
    }

    const cajones = await nivelesModel.obtenerCajones(id);

    res.json({
      nivel,
      cajones,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Error al consultar cajones",
    });
  }
}

module.exports = {
  obtenerCajones,
};
