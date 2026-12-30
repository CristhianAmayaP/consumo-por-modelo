// Pone los precios del galón, y los gastos que dependen de ellos, en las páginas ya armadas.
// Los buscadores y las IA leen el texto de cada página, así que las cifras van escritas en ella.
//   node actualizar-paginas.mjs precios.json [carpeta]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Por debajo de este cambio no vale la pena volver a subir unas 240 páginas: cada una dice la fecha de su precio.
const CAMBIO_MINIMO = 0.01

const miles = (value) => value.toLocaleString('en-US')
const fecha = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/**
 * data-soles="diesel 20.8333 10 12": ese combustible, por esos galones, redondeado a 10 soles y por 12 meses.
 * data-precio="diesel reference": el precio por galón. data-fecha: el día de esos precios.
 */
export const ponerPrecios = (html, precios) => html
  .replace(/<data value="[^"]*" (data-soles="(\w+) ([\d.]+) (\d+) (\d+)")>[^<]*/g, (_, dato, fuel, galones, paso, veces) => {
    const value = Math.round((galones * precios[fuel].reference) / paso) * paso * veces
    return `<data value="${value}" ${dato}>S/\u00a0${miles(value)}`
  })
  .replace(/<data value="[^"]*" (data-precio="(\w+) (\w+)")>[^<]*/g, (_, dato, fuel, cual) => {
    const value = precios[fuel][cual].toFixed(2)
    return `<data value="${value}" ${dato}>S/\u00a0${value}`
  })
  .replace(/<time datetime="[^"]*" data-fecha>[^<]*/g, `<time datetime="${precios.date}" data-fecha>${fecha(precios.date)}`)

/** Si algún precio de esa página cambió lo suficiente para volver a escribirla. */
export const cambio = (html, precios) => [...html.matchAll(/<data value="([\d.]+)" data-precio="(\w+) reference"/g)]
  .some(([, antes, fuel]) => Math.abs(precios[fuel].reference / antes - 1) >= CAMBIO_MINIMO)

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [archivo = 'precios.json', carpeta = '.'] = process.argv.slice(2)
  const precios = JSON.parse(readFileSync(archivo, 'utf8'))
  let total = 0
  for (const name of readdirSync(carpeta, { recursive: true }).filter((item) => item.endsWith('.html') && !item.startsWith('.git'))) {
    const html = readFileSync(`${carpeta}/${name}`, 'utf8')
    if (!cambio(html, precios)) continue
    writeFileSync(`${carpeta}/${name}`, ponerPrecios(html, precios))
    total++
  }
  console.log(`Páginas con precio nuevo: ${total}`)
}
