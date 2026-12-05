const db = require("../config/db");

async function buscarPorCorreo(correo) {
  const [usuarios] = await db.execute(
    `SELECT
       id_usuario,
       nombre,
       correo,
       contrasena,
       rol,
       estado
     FROM usuarios
     WHERE correo = ?
     LIMIT 2`,
    [correo],
  );

  if (usuarios.length !== 1) {
    return null;
  }

  return usuarios[0];
}

async function buscarPorId(idUsuario) {
  const [usuarios] = await db.execute(
    `SELECT
       id_usuario,
       nombre,
       correo,
       rol,
       estado
     FROM usuarios
     WHERE id_usuario = ?
     LIMIT 1`,
    [idUsuario],
  );

  return usuarios[0] || null;
}

module.exports = {
  buscarPorCorreo,
  buscarPorId,
};
