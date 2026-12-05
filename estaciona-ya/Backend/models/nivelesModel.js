const db = require("../config/db");

async function buscarNivel(id) {
  const [niveles] = await db.execute(
    "SELECT id_nivel, nombre FROM niveles WHERE id_nivel = ?",
    [id],
  );

  return niveles[0];
}

async function obtenerCajones(id) {
  const [cajones] = await db.execute(
    `
        SELECT
            identificador,

            CASE
                WHEN estado = 'disponible'
                AND habilitado = 1
                THEN 'disponible'
                ELSE 'ocupado'
            END AS estado

        FROM cajones

        WHERE id_nivel = ?

        ORDER BY identificador
        `,
    [id],
  );

  return cajones;
}

module.exports = {
  buscarNivel,
  obtenerCajones,
};
