function filtrarCajones(cajones, filtro) {
  if (filtro === "disponibles") {
    return cajones.filter((cajon) => cajon.estado === "disponible");
  }

  if (filtro === "ocupados") {
    return cajones.filter((cajon) => cajon.estado === "ocupado");
  }

  return cajones;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { filtrarCajones };
}
