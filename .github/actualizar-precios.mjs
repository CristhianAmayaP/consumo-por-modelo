// Saca el precio promedio del galón en Perú del registro de Osinergmin y lo guarda en precios.json.
// Es la lista que los grifos reportan y que Facilito muestra. No necesita instalar nada (Node 20).
//   node actualizar-precios.mjs precios.json [archivo.xlsx]
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { inflateRawSync } from 'node:zlib'

const PAGINA = 'https://www.osinergmin.gob.pe/empresas/hidrocarburos/scop/documentos-scop'
const archivo = (year) => `https://www.osinergmin.gob.pe/seccion/centro_documental/hidrocarburos/SCOP/SCOP-DOCS/${year}/Registro-precios/Ultimos-Precios-Registrados-EVPC.xlsx`
const PRODUCTOS = {
  gasolina: { label: 'Gasohol regular', nombre: 'GASOHOL REGULAR' },
  premium: { label: 'Gasohol premium', nombre: 'GASOHOL PREMIUM' },
  diesel: { label: 'Diésel B5 S-50 UV', nombre: 'DIESEL B5 S-50 UV' },
}
// Se guardan si vienen bien; si no, queda el precio anterior y los demás se actualizan igual.
// El GNV cuesta en provincias hasta 60 % más que en Lima, así que se acepta el doble de la mediana.
const GASES = {
  glp: { label: 'GLP', nombre: 'GLP - G', unidad: /^gal/i, minimo: 500, tope: 2 },
  gnv: { label: 'GNV', nombre: 'GAS NATURAL VEHICULAR COMPRIMIDO', unidad: /^metros/i, minimo: 100, tope: 2 },
}
const MINIMO_GRIFOS = 1000
const CAMBIO_MAXIMO = 0.25
const DIAS_MAXIMO = 7
const DIA = 86400000
// Excel cuenta los días desde el 30-12-1899.
const INICIO_EXCEL = Date.UTC(1899, 11, 30)
const hoyEnLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima' }).format(new Date())

/** Archivos de un .zip, por nombre. */
function descomprimir(zip) {
  let fin = zip.length - 22
  while (fin >= 0 && zip.readUInt32LE(fin) !== 0x06054b50) fin--
  if (fin < 0) throw new Error('Osinergmin no devolvió un Excel')
  const files = new Map()
  let at = zip.readUInt32LE(fin + 16)
  for (let left = zip.readUInt16LE(fin + 10); left > 0; left--) {
    const method = zip.readUInt16LE(at + 10)
    const size = zip.readUInt32LE(at + 20)
    const name = zip.toString('utf8', at + 46, at + 46 + zip.readUInt16LE(at + 28))
    const local = zip.readUInt32LE(at + 42)
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    files.set(name, () => {
      const data = zip.subarray(start, start + size)
      return (method ? inflateRawSync(data) : data).toString('utf8')
    })
    at += 46 + zip.readUInt16LE(at + 28) + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
  }
  return files
}

const texto = (xml) => xml.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')

/** Filas de la primera hoja, con los títulos de la primera fila como nombres. */
export function leerExcel(buffer) {
  const files = descomprimir(buffer)
  const strings = [...(files.get('xl/sharedStrings.xml')?.() ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(([, xml]) => texto(xml))
  const hoja = [...files.keys()].filter((name) => /^xl\/worksheets\/[^/]+\.xml$/.test(name)).sort()[0]
  if (!hoja) throw new Error('El Excel de Osinergmin no tiene hojas')
  const filas = [...files.get(hoja)().matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)].map(([, row]) => {
    const cells = {}
    for (const [, column, attributes, inside = ''] of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const value = texto(/<v>([\s\S]*?)<\/v>/.exec(inside)?.[1] ?? inside)
      cells[column] = /\bt="s"/.test(attributes) ? strings[value] : value
    }
    return cells
  })
  const titulos = Object.entries(filas.shift() ?? {})
  return filas.map((cells) => Object.fromEntries(titulos.map(([column, title]) => [title, cells[column]])))
}

const dosDecimales = (value) => Math.round(value * 100) / 100

/** Promedio simple entre grifos. min y max dejan fuera al 5 % más barato y al 5 % más caro. */
export function resumir(filas, { minimo = MINIMO_GRIFOS, hoy = hoyEnLima() } = {}) {
  const precios = {}
  let ultimo = 0
  // Un grifo que registra mal el año no puede adelantar la fecha de toda la lista.
  const manana = (Date.parse(hoy) - INICIO_EXCEL) / DIA + 1
  for (const [clave, { label, nombre, unidad = /^gal/i, minimo: suyo, tope = 1.5 }] of Object.entries({ ...PRODUCTOS, ...GASES })) {
    const validas = filas.filter((fila) => fila.PRODUCTO?.trim().toUpperCase() === nombre
      && fila.PRODUCTO_ACTIVO === 'SI' && unidad.test(fila.UNIDAD ?? '') && Number(fila.PRECIO_VENTA) > 0)
    if (suyo && validas.length < Math.min(suyo, minimo)) continue
    if (validas.length < minimo && !suyo) throw new Error(`Solo hay ${validas.length} grifos con ${label}; no parece la lista completa`)
    const todos = validas.map((fila) => Number(fila.PRECIO_VENTA)).sort((a, b) => a - b)
    const mediana = todos[Math.floor(todos.length / 2)]
    // Hay errores de digitación, como S/ 2 por galón: no cuentan los que se alejan más de la mitad.
    const buenos = todos.filter((price) => price > mediana * 0.5 && price < mediana * tope)
    const corte = (share) => buenos[Math.round((buenos.length - 1) * share)]
    precios[clave] = {
      label, min: corte(0.05), max: corte(0.95),
      reference: dosDecimales(buenos.reduce((sum, price) => sum + price, 0) / buenos.length), grifos: buenos.length,
    }
    for (const fila of validas) if (Number(fila.FCHA_REGISTRO) < manana) ultimo = Math.max(ultimo, Number(fila.FCHA_REGISTRO))
  }
  if (!ultimo) throw new Error('El Excel de Osinergmin no trae fechas')
  // La fecha ya viene en hora de Perú.
  const date = new Date(INICIO_EXCEL + Math.floor(ultimo) * DIA).toISOString().slice(0, 10)
  return { ...precios, place: 'Perú', date, source: 'Osinergmin, los precios que muestra Facilito', url: PAGINA }
}

/** Si la lista dejó de actualizarse o un precio salta de golpe, mejor quedarse con el anterior y avisar. */
export function revisar(nuevo, anterior, hoy = hoyEnLima()) {
  if (Date.parse(hoy) - Date.parse(nuevo.date) > DIAS_MAXIMO * DIA) throw new Error(`La lista es del ${nuevo.date}: Osinergmin no la actualiza hace más de ${DIAS_MAXIMO} días`)
  if (!anterior) return
  for (const clave of Object.keys(GASES)) {
    const salto = nuevo[clave] && anterior[clave] ? Math.abs(nuevo[clave].reference / anterior[clave].reference - 1) : 0
    if (anterior[clave] && (!nuevo[clave] || salto > CAMBIO_MAXIMO)) nuevo[clave] = anterior[clave]
  }
  // Una fecha futura ya guardada es un error y no debe frenar a las listas correctas.
  if (nuevo.date < anterior.date && anterior.date <= hoy) throw new Error(`La lista es del ${nuevo.date}, más antigua que la guardada (${anterior.date})`)
  for (const clave of Object.keys(PRODUCTOS)) {
    const cambio = nuevo[clave].reference / anterior[clave].reference - 1
    if (Math.abs(cambio) > CAMBIO_MAXIMO) throw new Error(`${nuevo[clave].label} pasó de ${anterior[clave].reference} a ${nuevo[clave].reference}; revísalo a mano`)
  }
}

// El sitio de Osinergmin a veces corta la descarga: se intenta tres veces antes de avisar.
async function bajar(url) {
  for (let intento = 1; ; intento++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120000) })
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`Osinergmin respondió ${response.status}`)
      return Buffer.from(await response.arrayBuffer())
    } catch (error) {
      if (intento === 3) throw error
      await new Promise((resolve) => { setTimeout(resolve, 15000 * intento) })
    }
  }
}

async function descargar() {
  const year = Number(new Intl.DateTimeFormat('en', { timeZone: 'America/Lima', year: 'numeric' }).format(new Date()))
  // La carpeta lleva el año; los primeros días de enero puede que solo exista la anterior.
  for (const url of [archivo(year), archivo(year - 1)]) {
    const excel = await bajar(url)
    if (excel) return excel
  }
  throw new Error('No está el Excel de precios de Osinergmin; quizá cambió de dirección')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [destino = 'precios.json', local] = process.argv.slice(2)
  const nuevo = resumir(leerExcel(local ? readFileSync(local) : await descargar()))
  revisar(nuevo, existsSync(destino) ? JSON.parse(readFileSync(destino, 'utf8')) : null)
  writeFileSync(destino, `${JSON.stringify(nuevo, null, 1)}\n`)
  console.log(`Precios al ${nuevo.date}: ${Object.keys({ ...PRODUCTOS, ...GASES }).filter((clave) => nuevo[clave]).map((clave) => `${nuevo[clave].label} S/ ${nuevo[clave].reference}`).join(', ')}`)
}
