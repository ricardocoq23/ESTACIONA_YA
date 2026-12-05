const test = require("node:test");
const assert = require("node:assert/strict");

const { filtrarCajones } = require("../../Frontend/filtroCajones.js");

const cajones = [
  { identificador: "A01", estado: "ocupado" },
  { identificador: "A02", estado: "ocupado" },
  { identificador: "A03", estado: "disponible" },
  { identificador: "A04", estado: "ocupado" },
  { identificador: "A05", estado: "disponible" },
];

test("Mostrar todos los cajones", () => {
  const resultado = filtrarCajones(cajones, "todos");

  assert.equal(resultado.length, 5);
});

test("Mostrar cajones disponibles", () => {
  const resultado = filtrarCajones(cajones, "disponibles");

  assert.equal(resultado.length, 2);
  assert.equal(resultado[0].identificador, "A03");
  assert.equal(resultado[1].identificador, "A05");
});

test("Mostrar cajones ocupados", () => {
  const resultado = filtrarCajones(cajones, "ocupados");

  assert.equal(resultado.length, 3);
});

test("Mostrar todos cuando el filtro es desconocido", () => {
  const resultado = filtrarCajones(cajones, "otro");

  assert.equal(resultado.length, 5);
});
