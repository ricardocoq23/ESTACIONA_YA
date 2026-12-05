const bcrypt = require("bcryptjs");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const usuariosModel = require("../models/usuariosModel");

function usuarioSeguro(usuario) {
  if (!usuario) {
    return null;
  }

  const estado = Buffer.isBuffer(usuario.estado)
    ? usuario.estado[0]
    : usuario.estado;

  const activo =
    estado === true ||
    estado === 1 ||
    ["activo", "1", "true"].includes(String(estado).trim().toLowerCase());

  let rol = String(usuario.rol || "")
    .trim()
    .toLowerCase();

  if (rol === "admin") {
    rol = "administrador";
  }

  const idUsuario = Number(usuario.id_usuario);

  if (
    !activo ||
    !["administrador", "operador"].includes(rol) ||
    !Number.isSafeInteger(idUsuario) ||
    idUsuario <= 0
  ) {
    return null;
  }

  return {
    id_usuario: idUsuario,
    nombre: usuario.nombre,
    correo: usuario.correo,
    rol: rol,
  };
}

async function cargarUsuario(req) {
  const idUsuario = req.session?.usuario?.id_usuario;

  if (!idUsuario) {
    return null;
  }

  const registro = await usuariosModel.buscarPorId(idUsuario);
  const usuario = usuarioSeguro(registro);

  if (!usuario) {
    delete req.session.usuario;
    return null;
  }

  req.session.usuario = usuario;

  return usuario;
}

function validarFormulario(req, res) {
  res.set("Cache-Control", "no-store");

  if (!req.session) {
    res.status(503).json({
      error: "No se pudo preparar tu sesión. Recarga la página.",
    });

    return false;
  }

  if (
    typeof req.session.csrfToken !== "string" ||
    !/^[a-f0-9]{64}$/.test(req.session.csrfToken)
  ) {
    req.session.csrfToken = randomBytes(32).toString("hex");
  }

  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return true;
  }

  const origen = req.get("origin");
  const origenEsperado = req.protocol + "://" + req.get("host");
  const token = req.get("X-CSRF-Token");

  const tokenValido =
    typeof token === "string" &&
    /^[a-f0-9]{64}$/.test(token) &&
    timingSafeEqual(
      Buffer.from(token, "hex"),
      Buffer.from(req.session.csrfToken, "hex"),
    );

  if ((origen && origen !== origenEsperado) || !tokenValido) {
    res.status(403).json({
      error: "El formulario venció. Recarga la página.",
      codigo: "CSRF_INVALIDO",
    });

    return false;
  }

  return true;
}

async function validarAdministrador(req, res) {
  if (!validarFormulario(req, res)) {
    return false;
  }

  const usuario = await cargarUsuario(req);

  if (!usuario) {
    res.status(401).json({
      error: "Debes iniciar sesión para continuar.",
    });

    return false;
  }

  if (usuario.rol !== "administrador") {
    res.status(403).json({
      error: "Solo el administrador puede gestionar los cajones.",
      codigo: "SIN_PERMISOS",
    });

    return false;
  }

  req.usuario = usuario;

  return true;
}

const HASH_AUXILIAR = bcrypt.hashSync(
  "EstacionaYa:comparacion-sin-usuario",
  12,
);

const FORMATO_BCRYPT = /^\$2[aby]\$(0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/;

function regenerarSesion(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) {
        return reject(error);
      }

      resolve();
    });
  });
}

function guardarSesion(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) {
        return reject(error);
      }

      resolve();
    });
  });
}

function opcionesParaBorrarCookie(req) {
  const cookie = req.session?.cookie;

  const opciones = {
    path: cookie?.path || "/",
    httpOnly: true,
    sameSite: cookie?.sameSite || "lax",
    secure: cookie?.secure === true,
  };

  if (cookie?.domain) {
    opciones.domain = cookie.domain;
  }

  return opciones;
}

async function iniciarSesion(req, res) {
  if (!validarFormulario(req, res)) {
    return;
  }

  const { correo, contrasena } = req.body || {};

  let sesionRegenerada = false;

  if (
    typeof correo !== "string" ||
    typeof contrasena !== "string" ||
    correo.trim().length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim()) ||
    contrasena.length === 0
  ) {
    return res.status(400).json({
      error: "Escribe un correo válido y una contraseña.",
    });
  }

  if (Buffer.byteLength(contrasena, "utf8") > 72) {
    return res.status(400).json({
      error: "La contraseña es demasiado larga.",
    });
  }

  try {
    if (!req.session) {
      throw new Error("La sesión no está disponible");
    }

    const registro = await usuariosModel.buscarPorCorreo(correo.trim());

    const hashValido =
      typeof registro?.contrasena === "string" &&
      FORMATO_BCRYPT.test(registro.contrasena);

    const coincide = await bcrypt.compare(
      contrasena,
      hashValido ? registro.contrasena : HASH_AUXILIAR,
    );

    const usuario = usuarioSeguro(registro);

    if (!hashValido || !coincide || !usuario) {
      return res.status(401).json({
        error: "Correo o contraseña incorrectos, o cuenta no disponible.",
      });
    }

    await regenerarSesion(req);

    sesionRegenerada = true;

    req.session.usuario = usuario;
    req.session.csrfToken = randomBytes(32).toString("hex");

    await guardarSesion(req);

    return res.json({
      usuario,
      csrfToken: req.session.csrfToken,
    });
  } catch (error) {
    if (sesionRegenerada && req.session) {
      const opcionesCookie = opcionesParaBorrarCookie(req);

      delete req.session.usuario;

      try {
        await new Promise((resolve, reject) => {
          req.session.destroy((fallo) => {
            if (fallo) {
              return reject(fallo);
            }

            resolve();
          });
        });
      } catch (fallo) {
        console.error(
          "Error al descartar la sesión:",
          fallo.code || fallo.name,
        );
      }

      res.clearCookie("esty.sid", opcionesCookie);
    }

    console.error("Error al iniciar sesión:", error.code || error.name);

    return res.status(503).json({
      error: "No fue posible iniciar sesión. Intenta de nuevo.",
    });
  }
}

async function consultarSesion(req, res) {
  if (!validarFormulario(req, res)) {
    return;
  }

  try {
    const usuario = await cargarUsuario(req);

    if (typeof req.session?.csrfToken !== "string") {
      throw new Error("El token de sesión no está disponible");
    }

    return res.json({
      usuario,
      csrfToken: req.session.csrfToken,
    });
  } catch (error) {
    console.error("Error al consultar la sesión:", error.code || error.name);

    return res.status(503).json({
      error: "No fue posible verificar la sesión. Intenta de nuevo.",
    });
  }
}

function cerrarSesion(req, res) {
  if (!validarFormulario(req, res)) {
    return;
  }

  const opcionesCookie = opcionesParaBorrarCookie(req);

  const responder = () => {
    res.clearCookie("esty.sid", opcionesCookie);

    return res.json({
      mensaje: "Sesión cerrada.",
    });
  };

  if (!req.session) {
    return responder();
  }

  return req.session.destroy((error) => {
    if (error) {
      console.error("Error al cerrar sesión:", error.code || error.name);

      return res.status(503).json({
        error: "No fue posible cerrar la sesión. Intenta de nuevo.",
      });
    }

    return responder();
  });
}

module.exports = {
  cargarUsuario,
  validarAdministrador,
  iniciarSesion,
  consultarSesion,
  cerrarSesion,
};
