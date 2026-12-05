let filtroActual = "todos";
let cajonesActuales = [];
let nivelSeleccionado = null;
let detalleCargado = false;
let ultimoResumen = null;
let ultimoDetalle = null;
let errorResumen = "";
let errorDetalle = "";
let version = 0;
let cargando = false;
let pendiente = false;
let controlador = null;
let temporizador = null;
let ultimoDibujo = "";

const tarjetas = new Map();
const INTERVALO = 2000;
const TIEMPO_LIMITE = 5000;

function numero(valor) {
  const resultado = Number(valor);

  if (
    valor === null ||
    valor === "" ||
    !["number", "string"].includes(typeof valor) ||
    !Number.isFinite(resultado) ||
    resultado < 0
  ) {
    throw new Error("La información recibida no se pudo comprobar.");
  }

  return resultado;
}

function validarResumen(datos) {
  if (!datos || !Array.isArray(datos.niveles)) {
    throw new Error("No se pudo leer el resumen.");
  }

  const resultado = {
    capacidad_total: numero(datos.capacidad_total),
    disponibles: numero(datos.disponibles),
    ocupados: numero(datos.ocupados),
    porcentaje_ocupacion: numero(datos.porcentaje_ocupacion),
    niveles: datos.niveles.map((nivel) => {
      if (!nivel || typeof nivel.nombre !== "string") {
        throw new Error("No se pudieron leer los niveles.");
      }

      const id = numero(nivel.id_nivel);

      if (!Number.isSafeInteger(id) || id < 1) {
        throw new Error("No se pudo identificar un nivel.");
      }

      return {
        id_nivel: id,
        nombre: nivel.nombre,
        capacidad: numero(nivel.capacidad),
        ocupados: numero(nivel.ocupados),
        disponibles: numero(nivel.disponibles),
      };
    }),
  };

  if (resultado.porcentaje_ocupacion > 100) {
    throw new Error("No se pudo comprobar el porcentaje.");
  }

  return resultado;
}

function validarDetalle(datos, idNivel) {
  if (
    !datos?.nivel ||
    Number(datos.nivel.id_nivel) !== idNivel ||
    typeof datos.nivel.nombre !== "string" ||
    !Array.isArray(datos.cajones) ||
    !datos.cajones.every(
      (cajon) =>
        cajon &&
        typeof cajon.identificador === "string" &&
        ["disponible", "ocupado"].includes(cajon.estado),
    )
  ) {
    throw new Error("No se pudieron comprobar los cajones de este nivel.");
  }

  return datos;
}

async function consultar(url, signal) {
  const respuesta = await fetch(url, {
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!respuesta.ok) {
    throw new Error(
      respuesta.status === 404
        ? "Este nivel ya no está disponible."
        : "No se pudo consultar la información.",
    );
  }

  return respuesta.json();
}

function hora(fecha) {
  return new Date(fecha).toLocaleTimeString("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function actualizarMensajes() {
  const resumen = document.getElementById("actualizacion");

  resumen.textContent = errorResumen
    ? `${errorResumen} ${
        ultimoResumen
          ? `Se conservan los datos de las ${hora(ultimoResumen)}; pueden estar desactualizados.`
          : "Todavía no hay datos disponibles."
      } Se volverá a intentar automáticamente.`
    : ultimoResumen
      ? `Última actualización: ${hora(ultimoResumen)}. Consulta automática activa.`
      : "Consultando disponibilidad...";

  resumen.style.color = errorResumen ? "#b91c1c" : "";

  const detalle = document.getElementById("estadoCajones");

  if (detalle) {
    detalle.textContent = errorDetalle
      ? `${errorDetalle} ${
          ultimoDetalle
            ? `Se conservan los cajones consultados a las ${hora(ultimoDetalle)}; pueden estar desactualizados.`
            : "Todavía no se pudieron obtener los cajones."
        } Se volverá a intentar automáticamente.`
      : ultimoDetalle
        ? `Última actualización del nivel: ${hora(ultimoDetalle)}.`
        : "Consultando cajones...";

    detalle.style.color = errorDetalle ? "#b91c1c" : "";
  }
}

function pintarResumen(datos) {
  document.getElementById("capacidadTotal").textContent = datos.capacidad_total;

  document.getElementById("disponibles").textContent = datos.disponibles;

  document.getElementById("ocupados").textContent = datos.ocupados;

  document.getElementById("porcentaje").textContent =
    `${datos.porcentaje_ocupacion}%`;

  const lista = document.getElementById("listaNiveles");
  const vigentes = new Set();

  datos.niveles.forEach((nivel, posicion) => {
    const id = nivel.id_nivel;

    vigentes.add(id);

    let tarjeta = tarjetas.get(id);

    if (!tarjeta) {
      tarjeta = document.createElement("div");
      tarjeta.className = "tarjeta";

      tarjeta.innerHTML = `
        <h3></h3>

        <div class="datos-nivel">
          <div>
            <span>Capacidad</span>
            <strong data-campo="capacidad"></strong>
          </div>
          <div>
            <span>Ocupados</span>
            <strong class="numero-ocupados" data-campo="ocupados"></strong>
          </div>
          <div>
            <span>Disponibles</span>
            <strong class="numero-disponibles" data-campo="disponibles"></strong>
          </div>
        </div>

        <div class="barra-ocupacion">
          <div class="barra-progreso"></div>
        </div>

        <div class="detalle-ocupacion">
          <span>Ocupación del nivel</span>
          <strong></strong>
        </div>

        <button class="btn-cajones" type="button">
          Ver cajones
        </button>
      `;

      tarjeta
        .querySelector("button")
        .addEventListener("click", () => mostrarCajones(id));

      tarjetas.set(id, tarjeta);
    }

    tarjeta.querySelector("h3").textContent = nivel.nombre;

    for (const campo of ["capacidad", "ocupados", "disponibles"]) {
      tarjeta.querySelector(`[data-campo="${campo}"]`).textContent =
        nivel[campo];
    }

    const porcentaje = nivel.capacidad
      ? Math.round((nivel.ocupados / nivel.capacidad) * 100)
      : 0;

    tarjeta.querySelector(".barra-progreso").style.width =
      `${Math.min(100, porcentaje)}%`;

    tarjeta.querySelector(".detalle-ocupacion strong").textContent =
      `${porcentaje}%`;

    tarjeta
      .querySelector("button")
      .setAttribute("aria-pressed", String(id === nivelSeleccionado));

    if (lista.children[posicion] !== tarjeta) {
      lista.insertBefore(tarjeta, lista.children[posicion] || null);
    }
  });

  for (const [id, tarjeta] of tarjetas) {
    if (!vigentes.has(id)) {
      tarjeta.remove();
      tarjetas.delete(id);
    }
  }
}

function prepararDetalle() {
  const contenedor = document.getElementById("contenedorCajones");

  contenedor.innerHTML = `
    <h2></h2>
    <p id="estadoCajones"></p>

    <div class="leyenda-cajones">
      <span>
        <span class="indicador disponible"></span>
        Disponible
      </span>
      <span>
        <span class="indicador ocupado"></span>
        Ocupado
      </span>
    </div>

    <div id="cuadriculaCajones" class="cuadricula-cajones"></div>
    <p id="mensajeFiltro"></p>
  `;

  const nombre = tarjetas
    .get(nivelSeleccionado)
    ?.querySelector("h3").textContent;

  contenedor.querySelector("h2").textContent = nombre
    ? `Cajones de ${nombre}`
    : "Cajones del nivel seleccionado";

  actualizarMensajes();
}

function aplicarFiltro() {
  const cuadricula = document.getElementById("cuadriculaCajones");
  const mensaje = document.getElementById("mensajeFiltro");

  if (!cuadricula || !mensaje || !detalleCargado) {
    return;
  }

  const dibujo = JSON.stringify([
    nivelSeleccionado,
    filtroActual,
    cajonesActuales,
  ]);

  if (dibujo === ultimoDibujo) {
    return;
  }

  ultimoDibujo = dibujo;

  const filtrados = filtrarCajones(cajonesActuales, filtroActual);

  cuadricula.replaceChildren();

  for (const cajon of filtrados) {
    const elemento = document.createElement("div");

    elemento.className = `cajon ${cajon.estado}`;
    elemento.textContent = cajon.identificador;
    elemento.setAttribute(
      "aria-label",
      `${cajon.identificador}: ${cajon.estado}`,
    );

    cuadricula.appendChild(elemento);
  }

  mensaje.textContent = filtrados.length
    ? ""
    : !cajonesActuales.length
      ? "Este nivel no tiene cajones registrados."
      : filtroActual === "disponibles"
        ? "No hay cajones disponibles en este nivel."
        : filtroActual === "ocupados"
          ? "No hay cajones ocupados en este nivel."
          : "No se encontraron cajones.";
}

async function cargarDisponibilidad() {
  if (document.hidden || cargando) {
    return;
  }

  clearTimeout(temporizador);

  cargando = true;
  pendiente = false;

  const inicio = Date.now();
  const versionActual = version;
  const idNivel = nivelSeleccionado;
  const control = new AbortController();

  controlador = control;

  let vencido = false;

  const limite = setTimeout(() => {
    vencido = true;
    control.abort();
  }, TIEMPO_LIMITE);

  const vigente = () => versionActual === version && !document.hidden;

  const resumen = (async () => {
    try {
      const datos = validarResumen(
        await consultar("/api/disponibilidad", control.signal),
      );

      if (!vigente()) {
        return;
      }

      pintarResumen(datos);

      ultimoResumen = Date.now();
      errorResumen = "";
    } catch (error) {
      if (!vigente()) {
        return;
      }

      errorResumen = vencido
        ? "El resumen tardó demasiado en responder."
        : "No se pudo actualizar el resumen.";
    }

    if (vigente()) {
      actualizarMensajes();
    }
  })();

  const detalle = (async () => {
    if (idNivel !== null) {
      try {
        const datos = validarDetalle(
          await consultar(`/api/niveles/${idNivel}/cajones`, control.signal),
          idNivel,
        );

        if (!vigente()) {
          return;
        }

        cajonesActuales = datos.cajones;
        detalleCargado = true;
        ultimoDetalle = Date.now();
        errorDetalle = "";

        document.querySelector("#contenedorCajones h2").textContent =
          `Cajones de ${datos.nivel.nombre}`;

        aplicarFiltro();
      } catch (error) {
        if (!vigente()) {
          return;
        }

        errorDetalle = vencido
          ? "Los cajones tardaron demasiado en responder."
          : "No se pudieron actualizar los cajones del nivel.";
      }
    }

    if (vigente()) {
      actualizarMensajes();
    }
  })();

  try {
    await Promise.allSettled([resumen, detalle]);
  } finally {
    clearTimeout(limite);

    if (controlador === control) {
      controlador = null;
    }

    cargando = false;

    if (!document.hidden) {
      temporizador = setTimeout(
        cargarDisponibilidad,
        pendiente ? 0 : Math.max(0, INTERVALO - (Date.now() - inicio)),
      );
    }
  }
}

function mostrarCajones(idNivel) {
  const id = Number(idNivel);

  if (!Number.isSafeInteger(id) || id < 1) {
    return;
  }

  if (id !== nivelSeleccionado) {
    nivelSeleccionado = id;
    version++;
    cajonesActuales = [];
    detalleCargado = false;
    ultimoDetalle = null;
    errorDetalle = "";
    ultimoDibujo = "";

    prepararDetalle();

    if (controlador) {
      controlador.abort();
    }
  }

  for (const [nivel, tarjeta] of tarjetas) {
    tarjeta
      .querySelector("button")
      .setAttribute("aria-pressed", String(nivel === id));
  }

  document.getElementById("contenedorCajones").scrollIntoView({
    behavior: "smooth",
    block: "start",
  });

  pendiente = true;

  clearTimeout(temporizador);

  if (!cargando) {
    cargarDisponibilidad();
  }
}

document.querySelectorAll(".filtro").forEach((boton) => {
  boton.addEventListener("click", () => {
    filtroActual = boton.dataset.filtro;

    document.querySelectorAll(".filtro").forEach((elemento) => {
      elemento.classList.remove("activo");
    });

    boton.classList.add("activo");

    aplicarFiltro();
  });
});

document.addEventListener("visibilitychange", () => {
  clearTimeout(temporizador);

  if (document.hidden) {
    version++;

    if (controlador) {
      controlador.abort();
    }
  } else {
    pendiente = true;

    if (!cargando) {
      cargarDisponibilidad();
    }
  }
});

window.addEventListener("pageshow", (evento) => {
  if (evento.persisted && !document.hidden) {
    pendiente = true;

    clearTimeout(temporizador);

    if (!cargando) {
      cargarDisponibilidad();
    }
  }
});

for (const id of ["capacidadTotal", "disponibles", "ocupados", "porcentaje"]) {
  document.getElementById(id).textContent = "—";
}

cargarDisponibilidad();
