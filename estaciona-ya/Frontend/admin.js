const elemento = (id) => document.getElementById(id);

let usuario = null;
let csrfToken = "";
let cajones = [];
let niveles = [];
let editando = null;
let ocupado = false;
let listos = false;
let permitido = false;

function aviso(texto, error = false) {
  const mensaje = elemento("aviso");

  mensaje.textContent = texto;
  mensaje.hidden = !texto;
  mensaje.className = error ? "aviso error" : "aviso";
  mensaje.setAttribute("role", error ? "alert" : "status");
  mensaje.setAttribute("aria-live", error ? "assertive" : "polite");

  if (error && texto) {
    mensaje.focus();
  }
}

function controles() {
  elemento("perfil").hidden = !usuario;
  elemento("gestion").hidden = !permitido;

  elemento("camposFormulario").disabled =
    ocupado || !permitido || !listos || !niveles.length;

  elemento("actualizarLista").disabled = ocupado || !permitido;
  elemento("cerrarSesion").disabled = ocupado || !usuario || !csrfToken;
  elemento("reintentar").disabled = ocupado;

  document.querySelectorAll("#filas button").forEach((boton) => {
    boton.disabled = ocupado || !permitido || !listos;
  });
}

function fallo(mensaje, status = 0, codigo = "") {
  return Object.assign(new Error(mensaje), { status, codigo });
}

async function api(url, metodo = "GET", cuerpo = {}) {
  const opciones = {
    method: metodo,
    credentials: "same-origin",
    cache: "no-store",
  };

  if (metodo !== "GET") {
    opciones.headers = {
      "Content-Type": "application/json",
      "X-CSRF-Token": csrfToken,
    };

    opciones.body = JSON.stringify(cuerpo);
  }

  let respuesta;

  try {
    respuesta = await fetch(url, opciones);
  } catch {
    throw fallo(
      "No se pudo conectar. Revisa tu conexión y vuelve a intentarlo.",
      0,
      "RED",
    );
  }

  if (respuesta.status === 204 && respuesta.ok) {
    return null;
  }

  const datos = await respuesta.json().catch(() => null);

  if (!respuesta.ok) {
    throw fallo(
      datos?.mensaje || datos?.error || "No se pudo completar la solicitud.",
      respuesta.status,
      datos?.codigo || "",
    );
  }

  if (!datos) {
    throw fallo(
      "La respuesta no se pudo comprobar. Vuelve a actualizar.",
      respuesta.status,
      "RESPUESTA_INVALIDA",
    );
  }

  return datos;
}

function volverAlLogin() {
  usuario = null;
  csrfToken = "";
  permitido = false;
  listos = false;

  controles();
  window.location.replace("/login");
}

async function consultarSesion() {
  const datos = await api("/api/auth/sesion");

  if (!datos || typeof datos !== "object" || !("usuario" in datos)) {
    throw fallo("No se pudo comprobar tu sesión.", 502, "RESPUESTA_INVALIDA");
  }

  if (!datos.usuario) {
    volverAlLogin();
    return false;
  }

  if (
    typeof datos.csrfToken !== "string" ||
    !/^[a-f0-9]{64}$/i.test(datos.csrfToken) ||
    !["nombre", "correo", "rol"].every(
      (campo) => typeof datos.usuario[campo] === "string",
    )
  ) {
    throw fallo("No se pudo comprobar tu sesión.", 502, "RESPUESTA_INVALIDA");
  }

  usuario = datos.usuario;
  csrfToken = datos.csrfToken;

  const rol = usuario.rol.trim().toLowerCase();

  permitido = rol === "administrador";

  if (!permitido) {
    listos = false;
  }

  elemento("saludo").textContent = `Hola, ${usuario.nombre}`;
  elemento("correoUsuario").textContent = usuario.correo;
  elemento("rolUsuario").textContent =
    rol === "administrador"
      ? "Administrador"
      : rol === "operador"
        ? "Operador"
        : usuario.rol;

  controles();

  return true;
}

async function manejarError(error, mutacion = false, confirmado = "") {
  const prefijo = confirmado ? `${confirmado} ` : "";

  if (error.status === 401) {
    volverAlLogin();
    return;
  }

  if (error.status === 403 && error.codigo === "SIN_PERMISOS") {
    try {
      if (!(await consultarSesion())) {
        return;
      }
    } catch (errorSesion) {
      if (errorSesion.status === 401) {
        volverAlLogin();
        return;
      }
    }

    permitido = false;
    listos = false;

    controles();

    aviso(
      `${prefijo}Tu cuenta no tiene permiso para administrar cajones.`,
      true,
    );

    return;
  }

  if (error.status === 403 && error.codigo === "CSRF_INVALIDO") {
    try {
      if (await consultarSesion()) {
        const mensaje =
          !permitido && mutacion
            ? "Tu cuenta no tiene permiso para administrar cajones."
            : confirmado
              ? "La lista no se pudo actualizar. Pulsa Actualizar lista."
              : "La sesión se actualizó. Vuelve a intentar la acción.";

        aviso(`${prefijo}${mensaje}`, true);
      }
    } catch (errorSesion) {
      if (errorSesion.status === 401) {
        volverAlLogin();
      } else {
        aviso(
          `${prefijo}No se pudo comprobar la sesión. Recarga la página para volver a intentarlo.`,
          true,
        );
      }
    }

    return;
  }

  if (confirmado) {
    listos = false;
    elemento("conteo").textContent = "Lista sin actualizar";

    aviso(
      `${confirmado} La lista no se pudo actualizar. Pulsa Actualizar lista.`,
      true,
    );

    return;
  }

  if (
    mutacion &&
    (error.status === 0 ||
      error.status === 503 ||
      error.codigo === "RESPUESTA_INVALIDA")
  ) {
    listos = false;
    elemento("conteo").textContent = "Lista sin actualizar";

    aviso(
      "No se pudo confirmar si el cambio se realizó. Actualiza la lista antes de volver a intentarlo.",
      true,
    );

    return;
  }

  aviso(error.message, true);
}

function pintarTabla() {
  const filas = elemento("filas");

  filas.replaceChildren();

  if (!cajones.length) {
    const fila = filas.insertRow();
    const celda = fila.insertCell();

    celda.colSpan = 5;
    celda.textContent = "No hay cajones registrados.";
  }

  for (const cajon of cajones) {
    const fila = filas.insertRow();

    fila.insertCell().textContent = cajon.identificador;
    fila.insertCell().textContent = cajon.nombre_nivel;

    const etiqueta = document.createElement("span");

    etiqueta.className = "estado";
    etiqueta.textContent =
      cajon.estado === "disponible"
        ? "Disponible"
        : cajon.estado === "ocupado"
          ? "Ocupado"
          : cajon.estado || "Sin estado";

    if (cajon.estado === "disponible" || cajon.estado === "ocupado") {
      etiqueta.classList.add(cajon.estado);
    }

    fila.insertCell().appendChild(etiqueta);
    fila.insertCell().textContent = cajon.ubicacion || "—";

    const acciones = document.createElement("div");

    acciones.className = "acciones";

    for (const accion of ["editar", "eliminar"]) {
      const boton = document.createElement("button");

      boton.type = "button";
      boton.className =
        accion === "eliminar" ? "btn eliminar" : "btn secundario";

      boton.textContent = accion === "editar" ? "Editar" : "Eliminar";

      boton.setAttribute(
        "aria-label",
        `${boton.textContent} ${cajon.identificador}`,
      );

      boton.dataset.accion = accion;
      boton.dataset.id = cajon.id_cajon;

      acciones.appendChild(boton);
    }

    fila.insertCell().appendChild(acciones);
  }

  elemento("conteo").textContent =
    `${cajones.length} ${cajones.length === 1 ? "registro" : "registros"}`;
}

async function cargarDatos() {
  listos = false;
  elemento("conteo").textContent = "Actualizando lista...";

  controles();

  try {
    const [datosCajones, datosNiveles] = await Promise.all([
      api("/api/admin/cajones"),
      api("/api/admin/niveles"),
    ]);

    const idValido = (valor) =>
      Number.isSafeInteger(Number(valor)) && Number(valor) > 0;

    if (
      !datosCajones ||
      !datosNiveles ||
      !Array.isArray(datosCajones.cajones) ||
      !Array.isArray(datosNiveles.niveles) ||
      !datosCajones.cajones.every(
        (cajon) =>
          cajon &&
          idValido(cajon.id_cajon) &&
          idValido(cajon.id_nivel) &&
          ["identificador", "nombre_nivel", "estado"].every(
            (campo) => typeof cajon[campo] === "string",
          ) &&
          (cajon.ubicacion == null || typeof cajon.ubicacion === "string"),
      ) ||
      !datosNiveles.niveles.every(
        (nivel) =>
          nivel && idValido(nivel.id_nivel) && typeof nivel.nombre === "string",
      )
    ) {
      throw fallo(
        "La lista recibida no se pudo comprobar. Pulsa Actualizar lista.",
        502,
        "RESPUESTA_INVALIDA",
      );
    }

    const seleccion = elemento("nivel").value;

    cajones = datosCajones.cajones;
    niveles = datosNiveles.niveles;

    const opcionInicial = document.createElement("option");

    opcionInicial.value = "";
    opcionInicial.textContent = "Selecciona un nivel";
    opcionInicial.disabled = true;
    opcionInicial.defaultSelected = true;

    elemento("nivel").replaceChildren(opcionInicial);

    for (const nivel of niveles) {
      const opcion = document.createElement("option");

      opcion.value = nivel.id_nivel;
      opcion.textContent = nivel.nombre;

      elemento("nivel").appendChild(opcion);
    }

    elemento("nivel").value = niveles.some(
      (nivel) => String(nivel.id_nivel) === seleccion,
    )
      ? seleccion
      : "";

    pintarTabla();

    listos = true;
    controles();
  } finally {
    if (!listos) {
      elemento("conteo").textContent = "Lista sin actualizar";
    }
  }
}

function limpiarFormulario() {
  editando = null;

  elemento("formularioCajon").reset();
  elemento("tituloFormulario").textContent = "Agregar cajón";
  elemento("guardarCajon").textContent = "Agregar cajón";
  elemento("cancelarEdicion").hidden = true;
}

function editarCajon(cajon) {
  editando = cajon.id_cajon;

  elemento("identificador").value = cajon.identificador;
  elemento("nivel").value = cajon.id_nivel;
  elemento("estado").value = ["disponible", "ocupado"].includes(cajon.estado)
    ? cajon.estado
    : "";

  elemento("ubicacion").value = cajon.ubicacion || "";

  elemento("tituloFormulario").textContent =
    `Editar cajón ${cajon.identificador}`;

  elemento("guardarCajon").textContent = "Guardar cambios";
  elemento("cancelarEdicion").hidden = false;

  aviso("");
  elemento("identificador").focus();
}

async function ejecutarCambio(url, metodo, cuerpo = {}) {
  ocupado = true;

  controles();
  aviso("Guardando cambios...");

  let confirmado = "";

  try {
    const datos = await api(url, metodo, cuerpo);

    if (typeof datos?.mensaje !== "string") {
      throw fallo(
        "No se pudo comprobar el resultado.",
        502,
        "RESPUESTA_INVALIDA",
      );
    }

    confirmado = datos.mensaje;

    if (
      metodo !== "DELETE" ||
      (editando !== null && Number(datos.id_cajon) === Number(editando))
    ) {
      limpiarFormulario();
    }

    await cargarDatos();

    aviso(confirmado);
  } catch (error) {
    if (error.status === 404 && !confirmado) {
      await recuperarRegistro(error);
    } else {
      await manejarError(error, true, confirmado);
    }
  } finally {
    ocupado = false;
    controles();
  }
}

async function recuperarRegistro(error) {
  try {
    await cargarDatos();

    if (
      editando !== null &&
      !cajones.some((cajon) => Number(cajon.id_cajon) === Number(editando))
    ) {
      editando = null;

      elemento("tituloFormulario").textContent = "Agregar cajón";
      elemento("guardarCajon").textContent = "Agregar cajón";
      elemento("cancelarEdicion").hidden = true;

      aviso(
        `${error.message} Conservamos el formulario para que puedas agregarlo como un cajón nuevo.`,
        true,
      );
    } else {
      aviso(error.message, true);
    }
  } catch (errorCarga) {
    await manejarError(errorCarga);

    if (errorCarga.status !== 401 && errorCarga.status !== 403) {
      aviso(
        `${error.message} No se pudo actualizar la lista. Pulsa Actualizar lista.`,
        true,
      );
    }
  }
}

async function actualizarLista() {
  if (ocupado || !permitido) {
    return;
  }

  ocupado = true;

  controles();
  aviso("Actualizando lista...");

  try {
    await cargarDatos();
    aviso("");
  } catch (error) {
    elemento("conteo").textContent = "Lista sin actualizar";
    await manejarError(error);
  } finally {
    ocupado = false;
    controles();
  }
}

async function iniciar() {
  if (ocupado) {
    return;
  }

  ocupado = true;
  usuario = null;
  csrfToken = "";
  permitido = false;
  listos = false;

  limpiarFormulario();

  elemento("reintentar").hidden = true;

  controles();
  aviso("Cargando tu cuenta...");

  try {
    if (!(await consultarSesion())) {
      return;
    }

    if (!permitido) {
      aviso("Tu cuenta no tiene permiso para administrar cajones.", true);
      return;
    }

    await cargarDatos();
    aviso("");
  } catch (error) {
    elemento("conteo").textContent = "Lista sin actualizar";

    await manejarError(error);

    elemento("reintentar").hidden = !!usuario;
  } finally {
    ocupado = false;
    controles();
  }
}

elemento("formularioCajon").addEventListener("submit", (evento) => {
  evento.preventDefault();

  if (
    ocupado ||
    !permitido ||
    !listos ||
    !evento.currentTarget.reportValidity()
  ) {
    return;
  }

  const cuerpo = {
    id_nivel: Number(elemento("nivel").value),
    identificador: elemento("identificador").value.trim(),
    estado: elemento("estado").value,
    ubicacion: elemento("ubicacion").value.trim(),
  };

  if (!cuerpo.identificador) {
    aviso("Escribe el identificador del cajón.", true);
    return;
  }

  if (
    !Number.isSafeInteger(cuerpo.id_nivel) ||
    cuerpo.id_nivel <= 0 ||
    !["disponible", "ocupado"].includes(cuerpo.estado)
  ) {
    aviso("Selecciona un nivel y un estado válidos.", true);
    return;
  }

  ejecutarCambio(
    editando === null ? "/api/admin/cajones" : `/api/admin/cajones/${editando}`,
    editando === null ? "POST" : "PUT",
    cuerpo,
  );
});

elemento("filas").addEventListener("click", (evento) => {
  const boton = evento.target.closest("button[data-accion]");

  if (!boton || ocupado || !permitido || !listos) {
    return;
  }

  const cajon = cajones.find(
    (item) => Number(item.id_cajon) === Number(boton.dataset.id),
  );

  if (!cajon) {
    return;
  }

  if (boton.dataset.accion === "editar") {
    editarCajon(cajon);
  }

  if (
    boton.dataset.accion === "eliminar" &&
    window.confirm(`¿Eliminar el cajón ${cajon.identificador}?`)
  ) {
    ejecutarCambio(`/api/admin/cajones/${cajon.id_cajon}`, "DELETE");
  }
});

elemento("cerrarSesion").addEventListener("click", async () => {
  if (ocupado || !usuario || !csrfToken) {
    return;
  }

  ocupado = true;

  controles();
  aviso("Cerrando sesión...");

  try {
    await api("/api/auth/logout", "POST");
    volverAlLogin();
  } catch (error) {
    await manejarError(error);
  } finally {
    ocupado = false;
    controles();
  }
});

elemento("cancelarEdicion").addEventListener("click", () => {
  if (!ocupado) {
    limpiarFormulario();
    aviso("");
  }
});

elemento("actualizarLista").addEventListener("click", actualizarLista);
elemento("reintentar").addEventListener("click", iniciar);

window.addEventListener("pageshow", (evento) => {
  if (evento.persisted) {
    if (ocupado) {
      window.location.reload();
    } else {
      iniciar();
    }
  }
  s;
});

iniciar();
