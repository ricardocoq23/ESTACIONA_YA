const disponibilidadModel = require("../models/disponibilidadModel");

async function obtenerDisponibilidad(req, res) {
  try {
    const niveles = await disponibilidadModel.obtenerDisponibilidad();

    const capacidadTotal = niveles.reduce(
      (total, nivel) => total + Number(nivel.capacidad),
      0,
    );

    const disponiblesTotal = niveles.reduce(
      (total, nivel) => total + Number(nivel.disponibles),
      0,
    );

    const ocupadosTotal = capacidadTotal - disponiblesTotal;

    res.json({
      capacidad_total: capacidadTotal,

      disponibles: disponiblesTotal,

      ocupados: ocupadosTotal,

      porcentaje_ocupacion: capacidadTotal
        ? Math.round((ocupadosTotal / capacidadTotal) * 100)
        : 0,

      niveles,
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Error al consultar disponibilidad",
    });
  }
}

module.exports = {
  obtenerDisponibilidad,
};
