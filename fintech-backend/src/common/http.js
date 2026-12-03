const { z } = require("zod");
const { AppError } = require("./errors");

const ah = (fn) => (req, res, next) => {
  fn(req, res, next).catch(next);
};

function parse(schema, data) {
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Invalid input",
      r.error.flatten().fieldErrors,
    );
  }
  return r.data;
}

const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const emptyToUndef = (v) => (v === "" || v === null ? undefined : v);

const dateRange = (from, to) => {
  const r = {};
  if (from) {
    const d = new Date(from);
    if (Number.isNaN(d.getTime()))
      throw new AppError(400, "VALIDATION_ERROR", "Invalid 'from' date");
    r.gte = d;
  }
  if (to) {
    const d = new Date(to);
    if (Number.isNaN(d.getTime()))
      throw new AppError(400, "VALIDATION_ERROR", "Invalid 'to' date");
    if (to.length <= 10) d.setUTCHours(23, 59, 59, 999);
    r.lte = d;
  }
  return Object.keys(r).length ? r : undefined;
};

function merchantIdOf(req) {
  if (!req.auth?.merchantId)
    throw new AppError(403, "FORBIDDEN", "Merchant account required");
  return req.auth.merchantId;
}

module.exports = {
  ah,
  parse,
  pageSchema,
  emptyToUndef,
  dateRange,
  merchantIdOf,
};
