const path = require("node:path");
const readline = require("node:readline");
const { Writable } = require("node:stream");

require("dotenv").config({
  path: path.join(__dirname, ".env"),
});

const bcrypt = require("bcryptjs");
const db = require("./config/db");

class ErrorUsuario extends Error {}

function comprobarLongitud(valor, columna) {
  const tipo = String(columna.Type).toLowerCase();
  const longitud = tipo.match(/^(?:var)?char\((\d+)\)$/);

  if (longitud && [...valor].length <= Number(longitud[1])) {
    return;
  }

  const limites = {
    tinytext: 255,
    text: 65535,
    mediumtext: 16777215,
    longtext: 4294967295,
  };

  if (limites[tipo] && Buffer.byteLength(valor, "utf8") <= limites[tipo]) {
    return;
  }

  throw new ErrorUsuario(
    "La columna " + columna.Field + " no admite la longitud necesaria.",
  );
}

function elegirValor(columna, candidatos, predeterminado) {
  const tipo = String(columna.Type).toLowerCase();

  if (
    columna.Field.toLowerCase() === "estado" &&
    (/^(tinyint|smallint|mediumint|int|bigint)\b/.test(tipo) ||
      tipo === "bit(1)")
  ) {
    return 1;
  }

  if (/^enum\('[^'\\]*'(?:,'[^'\\]*')*\)$/i.test(columna.Type)) {
    const valores = [...columna.Type.matchAll(/'([^']*)'/g)].map(
      (coincidencia) => coincidencia[1],
    );

    for (const candidato of candidatos) {
      const encontrado = valores.find(
        (valor) => valor.toLowerCase() === candidato,
      );

      if (encontrado !== undefined) {
        return encontrado;
      }
    }
  }

  if (/^(?:var)?char\(\d+\)$/.test(tipo)) {
    comprobarLongitud(predeterminado, columna);
    return predeterminado;
  }

  throw new ErrorUsuario(
    "Necesitamos revisar el tipo de la columna " + columna.Field + ".",
  );
}

async function crearAdministrador() {
  let conexion;
  let interfaz;
  let ocultar = false;
  let transaccion = false;
  let contrasena;
  let confirmacion;

  try {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      throw new ErrorUsuario(
        "Ejecuta node crear-admin.js desde una terminal interactiva.",
      );
    }

    conexion = await db.getConnection();

    const [columnas] = await conexion.query("SHOW COLUMNS FROM usuarios");
    const [indices] = await conexion.query("SHOW INDEX FROM usuarios");

    const [tablas] = await conexion.execute(
      "SELECT ENGINE AS motor FROM INFORMATION_SCHEMA.TABLES " +
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
      ["usuarios"],
    );

    if (String(tablas[0]?.motor).toLowerCase() !== "innodb") {
      throw new ErrorUsuario("La tabla usuarios debe utilizar InnoDB.");
    }

    const campos = new Map(
      columnas.map((columna) => [columna.Field.toLowerCase(), columna]),
    );

    const necesarios = [
      "id_usuario",
      "nombre",
      "correo",
      "contrasena",
      "rol",
      "estado",
    ];

    for (const campo of necesarios) {
      if (!campos.has(campo)) {
        throw new ErrorUsuario("Falta la columna usuarios." + campo + ".");
      }
    }

    if (!/auto_increment/i.test(campos.get("id_usuario").Extra || "")) {
      throw new ErrorUsuario("id_usuario debe tener AUTO_INCREMENT.");
    }

    const adicional = columnas.find(
      (columna) =>
        !necesarios.includes(columna.Field.toLowerCase()) &&
        String(columna.Null).toUpperCase() === "NO" &&
        columna.Default === null &&
        !/auto_increment|(?:virtual|stored) generated/i.test(
          columna.Extra || "",
        ),
    );

    if (adicional) {
      throw new ErrorUsuario(
        "También hace falta un valor para la columna " + adicional.Field + ".",
      );
    }

    comprobarLongitud("x".repeat(60), campos.get("contrasena"));

    const grupos = new Map();

    for (const indice of indices) {
      const grupo = grupos.get(indice.Key_name) || [];
      grupo.push(indice);
      grupos.set(indice.Key_name, grupo);
    }

    const correoUnico = [...grupos.values()].some(
      (grupo) =>
        grupo.length === 1 &&
        Number(grupo[0].Non_unique) === 0 &&
        String(grupo[0].Column_name).toLowerCase() === "correo" &&
        grupo[0].Sub_part == null,
    );

    if (!correoUnico) {
      throw new ErrorUsuario(
        "correo necesita un índice UNIQUE de una sola columna y sin prefijo.",
      );
    }

    const rol = elegirValor(
      campos.get("rol"),
      ["administrador", "admin"],
      "admin",
    );

    const estado = elegirValor(
      campos.get("estado"),
      ["activo", "1", "true"],
      "activo",
    );

    const salida = new Writable({
      write(fragmento, codificacion, terminar) {
        if (!ocultar) {
          process.stdout.write(fragmento, codificacion);
        }

        terminar();
      },
    });

    interfaz = readline.createInterface({
      input: process.stdin,
      output: salida,
      terminal: true,
      historySize: 0,
    });

    interfaz.on("SIGINT", () => interfaz.close());

    function preguntar(texto, secreta = false) {
      return new Promise((resolve, reject) => {
        const cancelar = () => {
          ocultar = false;
          process.stdout.write("\n");
          reject(new ErrorUsuario("Operación cancelada."));
        };

        interfaz.once("close", cancelar);

        interfaz.question(texto, (respuesta) => {
          interfaz.removeListener("close", cancelar);
          ocultar = false;

          if (secreta) {
            process.stdout.write("\n");
          }

          resolve(respuesta);
        });

        ocultar = secreta;
      });
    }

    const nombre = (await preguntar("Nombre: ")).trim();
    const correo = (await preguntar("Correo: ")).trim();

    contrasena = await preguntar("Contraseña: ", true);
    confirmacion = await preguntar("Repite la contraseña: ", true);

    interfaz.close();

    if (!nombre || /[\u0000-\u001f\u007f]/.test(nombre)) {
      throw new ErrorUsuario("Escribe un nombre válido.");
    }

    if (correo.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      throw new ErrorUsuario("Escribe un correo válido.");
    }

    comprobarLongitud(nombre, campos.get("nombre"));
    comprobarLongitud(correo, campos.get("correo"));

    if (
      [...contrasena].length < 8 ||
      Buffer.byteLength(contrasena, "utf8") > 72 ||
      /^\s+$/.test(contrasena)
    ) {
      throw new ErrorUsuario("Usa una contraseña de al menos 8 caracteres.");
    }

    if (contrasena !== confirmacion) {
      throw new ErrorUsuario("Las contraseñas no coinciden.");
    }

    const hash = await bcrypt.hash(contrasena, 12);

    contrasena = undefined;
    confirmacion = undefined;

    await conexion.query(
      "SET SESSION sql_mode = CONCAT_WS(',', @@SESSION.sql_mode, 'STRICT_ALL_TABLES')",
    );

    await conexion.beginTransaction();
    transaccion = true;

    const [existentes] = await conexion.execute(
      "SELECT id_usuario FROM usuarios WHERE correo = ? LIMIT 1",
      [correo],
    );

    if (existentes.length > 0) {
      throw new ErrorUsuario("Ya existe una cuenta con ese correo.");
    }

    const [resultado] = await conexion.execute(
      "INSERT INTO usuarios (nombre, correo, contrasena, rol, estado) " +
        "VALUES (?, ?, ?, ?, ?)",
      [nombre, correo, hash, rol, estado],
    );

    const idUsuario = Number(resultado.insertId);

    if (!Number.isSafeInteger(idUsuario) || idUsuario <= 0) {
      throw new ErrorUsuario("El identificador generado no es válido.");
    }

    await conexion.commit();
    transaccion = false;

    console.log("Administrador creado correctamente.");
    console.log("Ya puedes iniciar sesión con tu correo y contraseña.");
  } catch (error) {
    if (transaccion && conexion) {
      await conexion.rollback().catch(() => {});
    }

    if (error instanceof ErrorUsuario) {
      console.error(error.message);
    } else if (error.code === "ER_DUP_ENTRY") {
      console.error("Ya existe una cuenta con un valor único registrado.");
    } else {
      console.error(
        "No se pudo confirmar la creación. Comprueba si el correo existe " +
          "antes de repetir. Código: " +
          (error.code || error.name),
      );
    }

    process.exitCode = 1;
  } finally {
    ocultar = false;
    contrasena = undefined;
    confirmacion = undefined;

    if (interfaz) {
      interfaz.close();
    }

    if (conexion) {
      conexion.release();
    }

    await db.end().catch(() => {});
  }
}

crearAdministrador();
