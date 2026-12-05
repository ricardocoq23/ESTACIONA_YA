const { validarAdministrador } = require("./authController");
const cajonesModel = require("../models/cajonesModel");

function responderError(res, error, escritura = false) {
  if ([400, 404, 409, 503].includes(error.status)) {
    return res.status(error.status).json({
      error: error.message,
    });
  }

  console.error(
    "Error en la administración de cajones:",
    error.code || error.name,
  );

  return res.status(503).json({
    error: escritura
      ? "No se pudo confirmar la operación. Actualiza la lista antes de volver a intentarlo."
      : "No fue posible consultar los datos. Intenta nuevamente.",
  });
}

async function listarCajones(req, res) {
  try {
    if (!(await validarAdministrador(req, res))) {
      return;
    }

    const cajones = await cajonesModel.listar();

    return res.json({
      cajones,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function listarNiveles(req, res) {
  try {
    if (!(await validarAdministrador(req, res))) {
      return;
    }

    const niveles = await cajonesModel.listarNiveles();

    return res.json({
      niveles,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function obtenerCajon(req, res) {
  try {
    if (!(await validarAdministrador(req, res))) {
      return;
    }

    const cajon = await cajonesModel.buscarPorId(req.params.id);

    if (!cajon) {
      return res.status(404).json({
        error: "El cajón no existe.",
      });
    }

    return res.json({
      cajon,
    });
  } catch (error) {
    return responderError(res, error);
  }
}

async function crearCajon(req, res) {
  try {
    if (!(await validarAdministrador(req, res))) {
      return;
    }

    const cajon = await cajonesModel.crear(req.body);

    return res.status(201).json({
      mensaje: "Cajón agregado correctamente.",
      cajon,
    });
  } catch (error) {
    return responderError(res, error, true);
  }
}

async function actualizarCajon(req, res) {
  try {
    if (!(await validarAdministrador(req, res))) {
      return;
    }

    const cajon = await cajonesModel.actualizar(
      req.params.id,
      req.body,
      req.usuario.id_usuario,
    );

    return res.json({
      mensaje: "Cajón actualizado correctamente.",
      cajon,
    });
  } catch (error) {
    return responderError(res, error, true);
  }
}

async function eliminarCajon(req, res) {
  try {
    if (!(await validarAdministrador(req, res))) {
      return;
    }

    const resultado = await cajonesModel.eliminar(req.params.id);

    return res.json({
      mensaje: "Cajón eliminado correctamente.",
      id_cajon: resultado.id_cajon,
    });
  } catch (error) {
    return responderError(res, error, true);
  }
}

module.exports = {
  listarCajones,
  listarNiveles,
  obtenerCajon,
  crearCajon,
  actualizarCajon,
  eliminarCajon,
};
