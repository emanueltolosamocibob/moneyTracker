// Segunda etapa de "Candidatos de rebote": a pedido (un botón por candidato),
// Gemini con búsqueda web resume si hay una noticia detrás de la baja — el
// riesgo real del patrón, porque una baja por un mal balance no suele
// corregir en 1-2 ruedas. La detección sigue siendo código (rebound.ts); esto
// solo lee noticias, nunca opina sobre precios ni recomienda.
import { generateText, stepCountIs } from 'ai'
import { google } from '@ai-sdk/google'

export type NewsVerdict = 'cause' | 'market' | 'none'

const LABELS: Record<string, NewsVerdict> = {
  'CAUSA CONCRETA': 'cause',
  'CONTEXTO DE MERCADO': 'market',
  'SIN NOTICIAS': 'none',
}

export interface DropExplanation {
  // null si el modelo no respetó el formato de la primera línea.
  verdict: NewsVerdict | null
  summary: string
  sources: { url: string; title: string | null }[]
}

export async function explainDrop(ticker: string, companyName: string | null, since: string): Promise<DropExplanation> {
  const today = new Date().toISOString().slice(0, 10)
  const subject = companyName ? `${ticker} (${companyName})` : ticker
  const { text, sources } = await generateText({
    model: google('gemini-3.5-flash-lite'),
    tools: { web_search: google.tools.googleSearch({}) },
    // Buscar + responder; más pasos son más requests contra la cuota gratis
    // (ver el comentario de stepCountIs en categorize.ts).
    stopWhen: stepCountIs(2),
    prompt: `Hoy es ${today}. El símbolo ${subject} cotiza en BYMA (Argentina): puede ser una acción argentina o el CEDEAR de una empresa del exterior. Viene bajando varias ruedas seguidas desde el ${since}.

Buscá noticias de esa empresa desde unos días antes del ${since} hasta hoy que expliquen la baja: resultados o guidance, cambios de calificación de analistas, problemas regulatorios o judiciales, salida de directivos, noticias del sector, o un movimiento general del mercado.

Respondé en español. La primera línea tiene que ser exactamente una de estas etiquetas, sin nada más:
CAUSA CONCRETA (hay una noticia propia de la empresa que explica la baja)
CONTEXTO DE MERCADO (cae junto con su sector o el mercado, sin noticia propia)
SIN NOTICIAS (no encontraste nada confiable que la explique)

Después, en 2 a 4 líneas, contá qué pasó, con fechas. No des recomendaciones de compra o venta, ni precios objetivo, ni opiniones sobre si va a rebotar.`,
  })

  const [firstLine = '', ...rest] = text.trim().split('\n')
  const label = firstLine.replace(/[*_#:.]/g, '').trim().toUpperCase()
  const verdict = LABELS[label] ?? null
  const titleByUrl = new Map<string, string | null>()
  for (const s of sources) {
    if (s.sourceType === 'url' && !titleByUrl.has(s.url)) titleByUrl.set(s.url, s.title ?? null)
  }
  return {
    verdict,
    summary: (verdict ? rest.join('\n') : text).trim(),
    sources: [...titleByUrl].slice(0, 5).map(([url, title]) => ({ url, title })),
  }
}
