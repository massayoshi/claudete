/**
 * Money value written out in Brazilian Portuguese, as used on receipts:
 * 1234.5 -> "mil duzentos e trinta e quatro reais e cinquenta centavos".
 */

const UNIDADES = [
  "", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove",
  "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove",
]
const DEZENAS = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"]
const CENTENAS = [
  "", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos",
]

/** 1..999 */
function grupo(n: number): string {
  if (n === 100) return "cem"
  const partes: string[] = []
  const c = Math.floor(n / 100)
  const r = n % 100
  if (c) partes.push(CENTENAS[c])
  if (r > 0 && r < 20) partes.push(UNIDADES[r])
  else if (r >= 20) {
    const d = Math.floor(r / 10)
    const u = r % 10
    partes.push(DEZENAS[d])
    if (u) partes.push(UNIDADES[u])
  }
  return partes.join(" e ")
}

const ESCALAS: [singular: string, plural: string][] = [
  ["", ""],
  ["mil", "mil"],
  ["milhão", "milhões"],
  ["bilhão", "bilhões"],
  ["trilhão", "trilhões"],
]

/** Non-negative integer in words ("zero" for 0). */
export function inteiroPorExtenso(n: number): string {
  n = Math.floor(Math.abs(n))
  if (n === 0) return "zero"
  // Split into groups of three digits, lowest first.
  const grupos: number[] = []
  while (n > 0) {
    grupos.push(n % 1000)
    n = Math.floor(n / 1000)
  }
  const pedacos: { txt: string; val: number }[] = []
  for (let i = grupos.length - 1; i >= 0; i--) {
    const g = grupos[i]
    if (!g) continue
    let txt: string
    if (i === 0) txt = grupo(g)
    else if (i === 1) txt = g === 1 ? "mil" : `${grupo(g)} mil`
    else {
      const [sing, plur] = ESCALAS[i] ?? ESCALAS[ESCALAS.length - 1]
      txt = `${grupo(g)} ${g === 1 ? sing : plur}`
    }
    pedacos.push({ txt, val: g })
  }
  if (pedacos.length === 1) return pedacos[0].txt
  // The last group is joined with "e" when it is below 100 or a round hundred
  // ("mil e cinquenta", "mil e trezentos", but "mil duzentos e trinta").
  const ultimo = pedacos.pop()!
  const conj = ultimo.val < 100 || ultimo.val % 100 === 0 ? " e " : " "
  return pedacos.map((p) => p.txt).join(" ") + conj + ultimo.txt
}

/** Money value (R$) in words. Negative values are written as their absolute value. */
export function valorPorExtenso(valor: number): string {
  const totalCentavos = Math.round(Math.abs(Number(valor) || 0) * 100)
  const reais = Math.floor(totalCentavos / 100)
  const centavos = totalCentavos % 100
  if (reais === 0 && centavos === 0) return "zero reais"
  const partes: string[] = []
  if (reais) {
    // "um milhão de reais", "dois bilhões de reais" (round millions take "de").
    const de = reais >= 1_000_000 && reais % 1_000_000 === 0 ? " de" : ""
    partes.push(`${inteiroPorExtenso(reais)}${de} ${reais === 1 ? "real" : "reais"}`)
  }
  if (centavos) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? "centavo" : "centavos"}`)
  return partes.join(" e ")
}
