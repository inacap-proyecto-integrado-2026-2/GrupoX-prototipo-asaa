// RUT chileno: normaliza ("12.345.678-5" → "12345678-5") y valida el dígito verificador (módulo 11).
export function normalizeRut(input) {
  const clean = String(input ?? '').replace(/[.\s]/g, '').toUpperCase();
  const match = /^(\d{1,8})-?([\dK])$/.exec(clean);
  if (!match) return null;
  const body = match[1].replace(/^0+(?=\d)/, '');
  let sum = 0;
  for (let i = body.length - 1, factor = 2; i >= 0; i--, factor = factor === 7 ? 2 : factor + 1) sum += Number(body[i]) * factor;
  const remainder = 11 - (sum % 11);
  const expected = remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder);
  return match[2] === expected ? `${body}-${expected}` : null;
}
