const db = require("../config/db");

async function obtenerDisponibilidad() {
  const [niveles] = await db.query(`
        SELECT
            n.id_nivel,
            n.nombre,

            COUNT(c.id_cajon) AS capacidad,

            SUM(
                CASE
                    WHEN c.estado = 'disponible'
                    AND c.habilitado = 1
                    THEN 1 ELSE 0
                END
            ) AS disponibles,

            SUM(
                CASE
                    WHEN c.id_cajon IS NOT NULL
                    AND NOT (
                        c.estado = 'disponible'
                        AND c.habilitado = 1
                    )
                    THEN 1 ELSE 0
                END
            ) AS ocupados

        FROM niveles n

        LEFT JOIN cajones c
        ON n.id_nivel = c.id_nivel

        GROUP BY n.id_nivel, n.nombre, n.orden

        ORDER BY n.orden
    `);

  return niveles;
}

module.exports = {
  obtenerDisponibilidad,
};
