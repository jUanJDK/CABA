const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeEmail } = require("./email");

test("normaliza espacios y mayúsculas", () => {
  assert.equal(normalizeEmail("  DiegoSe@Lab.COM "), "diegose@lab.com");
});

test("rechaza correos inválidos con mensaje claro", () => {
  for (const bad of ["", "   ", "sin-arroba", "a@b", "a b@c.com", undefined, null, 5]) {
    assert.throws(() => normalizeEmail(bad), (e) => e.statusCode === 400 && /correo válido/.test(e.message));
  }
});
