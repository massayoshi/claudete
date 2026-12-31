/**
 * Static Pix "BR Code" (copia e cola) following the Banco Central EMV spec, so the app can
 * show a Pix QR code for a charge without any payment provider. Any bank app can read it.
 */

function tlv(id: string, value: string) {
  return id + String(value.length).padStart(2, "0") + value
}

/** Removes accents and characters not allowed in the code. */
function clean(s: string, max: number) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 .,\-/@+]/g, "")
    .trim()
    .slice(0, max)
}

/** CRC16-CCITT (poly 0x1021, init 0xFFFF), as required by the BR Code. */
export function crc16(payload: string): string {
  let crc = 0xffff
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, "0")
}

/** Normalises a Pix key: e-mail and random keys as-is, phones must start with +55, otherwise digits (CPF/CNPJ). */
export function normalizePixKey(key: string): string {
  const k = key.trim()
  if (k.includes("@")) return k.toLowerCase()
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k)) return k.toLowerCase()
  if (k.startsWith("+")) return "+" + k.replace(/\D/g, "")
  if (/[a-z]/i.test(k)) return k
  return k.replace(/\D/g, "")
}

export interface PixParams {
  chave: string
  nome: string
  cidade: string
  valor?: number
  txid?: string
  descricao?: string
}

export function pixPayload({ chave, nome, cidade, valor, txid, descricao }: PixParams): string {
  const key = normalizePixKey(chave)
  const desc = descricao ? clean(descricao, 40) : ""
  const mai = tlv("00", "br.gov.bcb.pix") + tlv("01", key) + (desc ? tlv("02", desc) : "")
  const ref = (txid ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***"
  let p =
    tlv("00", "01") +
    tlv("26", mai) +
    tlv("52", "0000") +
    tlv("53", "986") +
    (valor && valor > 0 ? tlv("54", valor.toFixed(2)) : "") +
    tlv("58", "BR") +
    tlv("59", clean(nome, 25) || "RECEBEDOR") +
    tlv("60", clean(cidade, 15) || "BRASIL") +
    tlv("62", tlv("05", ref))
  p += "6304"
  return p + crc16(p)
}
