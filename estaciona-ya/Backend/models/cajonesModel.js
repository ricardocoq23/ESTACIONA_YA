const db = require("../config/db");
const historialModel = require("./historialModel");

const consultaCajones =
  "SELECT c.id_cajon, c.id_nivel, c.identificador, " +
  "c.estado, c.ubicacion, c.habilitado, n.nombre AS nombre_nivel " +
  "FROM cajones c " +
  "LEFT JOIN niveles n ON n.id_nivel = c.id_nivel ";

function fallo(status, mensaje) {
  return Object.assign(new Error(mensaje), { status });
}

function validarId(valor) {
  const tipoValido =
    typeof valor === "number" ||
    (typeof valor === "string" && /^\d+$/.test(valor));

  const id = Number(valor);

  if (!tipoValido || !Number.isSafeInteger(id) || id <= 0) {
    throw fallo(400, "El identificador numérico no es válido.");
  }

  return id;
}

function prepararDatos(datos) {
  if (
    !datos ||
    typeof datos.identificador !== "string" ||
    !datos.identificador.trim() ||
    !["disponible", "ocupado"].includes(datos.estado) ||
    (datos.ubicacion != null && typeof datos.ubicacion !== "string")
  ) {
    throw fallo(400, "Revisa el identificador, el estado y la ubicación.");
  }

  return {
    id_nivel: validarId(datos.id_nivel),
    identificador: datos.identificador.trim(),
    estado: datos.estado,
    ubicacion: (datos.ubicacion || "").trim(),
  };
}

function revisarEscritura(resultado) {
  if (resultado.warningStatus > 0) {
    throw fallo(400, "Los datos no caben o no tienen el formato permitido.");
  }
}

async function verificarTablas(conexion) {
  const [tablas] = await conexion.query(
    "SELECT ENGINE AS motor FROM INFORMATION_SCHEMA.TABLES " +
      "WHERE TABLE_SCHEMA = DATABASE() " +
      "AND TABLE_NAME IN ('cajones', 'niveles', 'historial')",
  );

  if (
    tablas.length !== 3 ||
    tablas.some((tabla) => String(tabla.motor).toLowerCase() !== "innodb")
  ) {
    throw fallo(
      503,
      "Las tablas cajones, niveles e historial deben utilizar InnoDB.",
    );
  }
}

async function transaccion(operacion) {
  const conexion = await db.getConnection();
  let reutilizable = true;

  try {
    await verificarTablas(conexion);
    await conexion.beginTransaction();

    const [niveles] = await conexion.query(
      "SELECT id_nivel FROM niveles ORDER BY id_nivel FOR UPDATE",
    );

    const resultado = await operacion(conexion, niveles);

    await conexion.commit();

    return resultado;
  } catch (error) {
    try {
      await conexion.rollback();
    } catch {
      reutilizable = false;
    }

    if (error.code === "ER_DUP_ENTRY") {
      throw fallo(409, "Ya existe un registro con ese identificador.");
    }

    if (error.code === "ER_DATA_TOO_LONG") {
      throw fallo(400, "Algún dato supera el tamaño permitido.");
    }

    if (
      error.code === "ER_ROW_IS_REFERENCED" ||
      error.code === "ER_ROW_IS_REFERENCED_2"
    ) {
      throw fallo(
        409,
        "El cajón tiene registros relacionados y no puede eliminarse.",
      );
    }

    throw error;
  } finally {
    if (reutilizable) {
      conexion.release();
    } else {
      conexion.destroy();
    }
  }
}

async function validarRegistro(conexion, niveles, datos, idExcluir = 0) {
  if (!niveles.some((nivel) => Number(nivel.id_nivel) === datos.id_nivel)) {
    throw fallo(400, "El nivel seleccionado no existe.");
  }

  const [repetidos] = await conexion.execute(
    "SELECT id_cajon FROM cajones " +
      "WHERE identificador = ? AND id_cajon <> ? " +
      "LIMIT 1 FOR UPDATE",
    [datos.identificador, idExcluir],
  );

  if (repetidos.length) {
    throw fallo(409, "Ya existe un cajón con ese identificador.");
  }
}

async function listar() {
  const [cajones] = await db.query(
    consultaCajones + "ORDER BY n.orden, c.identificador",
  );

  return cajones;
}

async function listarNiveles() {
  const [niveles] = await db.query(
    "SELECT id_nivel, nombre, capacidad, orden " +
      "FROM niveles ORDER BY orden, id_nivel",
  );

  return niveles;
}

async function buscarPorId(valor, conexion = db) {
  const id = validarId(valor);

  const [cajones] = await conexion.execute(
    consultaCajones + "WHERE c.id_cajon = ?",
    [id],
  );

  return cajones[0] || null;
}

async function crear(entrada) {
  const datos = prepararDatos(entrada);

  return transaccion(async (conexion, niveles) => {
    await validarRegistro(conexion, niveles, datos);

    const [resultado] = await conexion.execute(
      "INSERT INTO cajones " +
        "(id_nivel, identificador, estado, ubicacion, habilitado) " +
        "VALUES (?, ?, ?, ?, 1)",
      [datos.id_nivel, datos.identificador, datos.estado, datos.ubicacion],
    );

    revisarEscritura(resultado);

    return buscarPorId(resultado.insertId, conexion);
  });
}

async function actualizar(valor, entrada, idUsuario) {
  const id = validarId(valor);
  const usuario = validarId(idUsuario);
  const datos = prepararDatos(entrada);

  return transaccion(async (conexion, niveles) => {
    const [existentes] = await conexion.execute(
      "SELECT id_cajon, estado FROM cajones WHERE id_cajon = ? FOR UPDATE",
      [id],
    );

    if (!existentes.length) {
      throw fallo(404, "El cajón no existe.");
    }

    const estadoAnterior = existentes[0].estado;

    await validarRegistro(conexion, niveles, datos, id);

    const [resultado] = await conexion.execute(
      `UPDATE cajones
       SET id_nivel = ?, identificador = ?, estado = ?, ubicacion = ?
       WHERE id_cajon = ?`,
      [datos.id_nivel, datos.identificador, datos.estado, datos.ubicacion, id],
    );

    revisarEscritura(resultado);

    if (estadoAnterior !== datos.estado) {
      await historialModel.registrar(
        conexion,
        id,
        usuario,
        estadoAnterior,
        datos.estado,
      );
    }

    return buscarPorId(id, conexion);
  });
}

async function eliminar(valor) {
  const id = validarId(valor);

  return transaccion(async (conexion) => {
    const [existentes] = await conexion.execute(
      "SELECT id_cajon FROM cajones WHERE id_cajon = ? FOR UPDATE",
      [id],
    );

    if (!existentes.length) {
      throw fallo(404, "El cajón no existe.");
    }

    const [movimientos] = await conexion.execute(
      "SELECT id_historial FROM historial " +
        "WHERE id_cajon = ? LIMIT 1 FOR UPDATE",
      [id],
    );

    if (movimientos.length) {
      throw fallo(409, "Este cajón tiene historial y no puede eliminarse.");
    }

    const [resultado] = await conexion.execute(
      "DELETE FROM cajones WHERE id_cajon = ?",
      [id],
    );

    revisarEscritura(resultado);

    return { id_cajon: id };
  });
}

module.exports = {
  listar,
  listarNiveles,
  buscarPorId,
  crear,
  actualizar,
  eliminar,
};
