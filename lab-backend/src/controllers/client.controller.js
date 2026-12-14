const { createClientSchema, updateClientSchema } = require("../validators/client.schema");
const { listClients, createClient, updateClient } = require("../services/client.service");

// Devuelve los datos validados, o responde 400 con mensajes legibles.
function parseOrReply(schema, body, res) {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  res.status(400).json({
    message: parsed.error.issues.map((issue) => issue.message).join(". "),
    issues: parsed.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })),
  });
  return null;
}

async function getClients(req, res, next) {
  try {
    const q = req.query.q?.trim();
    const data = await listClients(q);
    res.json(data);
  } catch (e) { next(e); }
}

async function postClient(req, res, next) {
  try {
    const body = parseOrReply(createClientSchema, req.body, res);
    if (!body) return;
    const created = await createClient(body);
    res.status(201).json(created);
  } catch (e) { next(e); }
}

async function putClient(req, res, next) {
  try {
    const body = parseOrReply(updateClientSchema, req.body, res);
    if (!body) return;
    const updated = await updateClient(req.params.id, body);
    res.json(updated);
  } catch (e) { next(e); }
}

module.exports = { getClients, postClient, putClient };
