const db = require("../config/db");

async function registrar(
  conexion,
  idCajon,
  idUsuario,
  estadoAnterior,
  estadoNuevo,
) {
  await conexion.execute(
    `INSERT INTO historial
      (id_cajon, id_usuario, estado_anterior, estado_nuevo, accion)
     VALUES (?, ?, ?, ?, ?)`,
    [idCajon, idUsuario, estadoAnterior, estadoNuevo, "Cambio de estado"],
  );
}

async function listar() {
  const [historial] = await db.query(
    `SELECT
      h.id_historial,
      h.id_cajon,
      c.identificador,
      n.nombre AS nivel,
      u.nombre AS usuario,
      h.fecha_hora,
      h.estado_anterior,
      h.estado_nuevo,
      h.accion
    FROM historial h
    LEFT JOIN cajones c ON h.id_cajon = c.id_cajon
    LEFT JOIN niveles n ON c.id_nivel = n.id_nivel
    LEFT JOIN usuarios u ON h.id_usuario = u.id_usuario
    ORDER BY h.fecha_hora DESC, h.id_historial DESC`,
  );

  return historial;
}

module.exports = {
  registrar,
  listar,
};
