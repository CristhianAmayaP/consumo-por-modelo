// Busca modelos y calcula su gasto en el navegador, con los datos de datos.json.
// Todos los autos se miden con el mismo estimado; lo que declara una marca se muestra aparte y no
// entra en el cálculo, porque compararlo con un estimado favorecería al que lo publica.

const LITERS_PER_GALLON = 3.785
const MAX = 4
const RIVALES = 3
// De cuántos de los modelos más vendidos salen las comparaciones del inicio.
const POPULARES = 40
const CUANTOS = 8
const CUANTOS_MARCA = 60
// Hasta aquí la búsqueda apunta a un modelo (y no a una marca), y se muestran sus rivales.
const POCOS = 3

const sinTildes = (text) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/**
 * Autos (un modelo con uno de sus motores) que coinciden, primero los que empiezan por lo escrito. El resto del orden es el de
 * datos.json: los más vendidos antes.
 * Cada palabra debe ser el comienzo de una palabra del nombre; "crv" y "cx5" también traen "CR-V" y "CX-5".
 * También sirve el motor: "corolla hibrido", "hilux 2.8".
 */
function buscar(q, autos) {
  const escrito = sinTildes(q).trim().slice(0, 60)
  const words = escrito.split(/\s+/).map((word) => word.replace(/[-/]/g, '')).filter(Boolean)
  if (escrito.length < 2 || !words.length) return { autos: [], preciso: false }
  const coincide = ({ marca, modelo, nombre }) => {
    const parts = sinTildes(`${marca} ${modelo}`).split(/[\s\-/]+/).filter(Boolean)
    const joined = parts.flatMap((part, i) => [part, part + (parts[i + 1] ?? ''), part + (parts[i + 1] ?? '') + (parts[i + 2] ?? '')])
    // Un número suelto es del modelo ("mazda 3"), no de la cilindrada.
    const engine = sinTildes(nombre).split(/[\s,]+/)
    return words.every((word) => joined.some((part) => part.startsWith(word)) || (/^(\d\.|[a-z]{3})/.test(word) && engine.some((part) => part.startsWith(word))))
  }
  const empieza = ({ modelo }) => (words.some((word) => sinTildes(modelo).replace(/[-/]/g, '').startsWith(word)) ? 0 : 1)
  const found = autos.filter(coincide).sort((a, b) => empieza(a) - empieza(b))
  const esMarca = found.some(({ marca }) => sinTildes(marca) === escrito)
  return { autos: found.slice(0, esMarca ? CUANTOS_MARCA : CUANTOS), preciso: found.length > 0 && !esMarca && new Set(found.map(({ grupo }) => grupo)).size <= POCOS }
}

const clamp = (value, low, high, fallback) => {
  const number = Number(value)
  return value === undefined || value === '' || !Number.isFinite(number) ? fallback : Math.min(Math.max(number, low), high)
}
// Los estimados parten de pruebas con el aire apagado y 136 kg a bordo, unas dos personas (NBR 6601).
const PERSONAS = 2
const KILOS_PERSONA = 68
// Cuánto sube el consumo con el aire encendido todo el tiempo: promedio de varias mediciones con 23 a 30 °C
// (README, "Aire acondicionado"). Un híbrido gasta poco en ciudad, así que el mismo aire pesa más.
const AIRE = {
  gasolina: { ciudad: 0.13, carretera: 0.05 },
  diesel: { ciudad: 0.13, carretera: 0.05 },
  hibrido: { ciudad: 0.2, carretera: 0.05 },
}
// Cada 45 kg más suben el gasto cerca de 1 % en un auto de 1,600 kg, y más en uno liviano (fueleconomy.gov).
const POR_PESO = 0.35

const round = (value, step) => Math.round(value / step) * step

/** El precio por galón que escribió la persona ("20.50" o "20,50"), o nada si no es un precio posible. */
export function precioPropio(text) {
  const price = Number(String(text ?? '').trim().replace(',', '.'))
  return price >= 5 && price <= 60 ? Math.round(price * 100) / 100 : null
}

/** Gasto mensual y anual de cada auto para un recorrido y unos precios por galón. */
export function fuelCosts(cars, params, { precios, margen: margin }) {
  const km = clamp(params.km, 50, 20000, 1000)
  const cityShare = clamp(params.city, 0, 100, 50) / 100
  // Cada auto ya dice qué combustible usa. El precio del galón es el promedio de los datos, salvo que la persona ponga el suyo.
  const suyos = { gasolina: precioPropio(params.gasolina), diesel: precioPropio(params.diesel) }
  const prices = { gasolina: suyos.gasolina ?? precios.gasolina.reference, diesel: suyos.diesel ?? precios.diesel.reference }
  const aire = params.aire === '1' || params.aire === true
  const personas = Math.round(clamp(params.personas, 1, 7, PERSONAS))
  const carga = Math.round(clamp(params.carga, 0, 500, 0))
  const results = cars.map((car) => {
    const base = km * (cityShare / car.ciudad + (1 - cityShare) / car.carretera)
    const mas = aire ? AIRE[car.hibrido ? 'hibrido' : car.combustible] : { ciudad: 0, carretera: 0 }
    const extra = 1 + (POR_PESO * ((personas - PERSONAS) * KILOS_PERSONA + carga)) / car.peso
    const liters = km * extra * ((cityShare / car.ciudad) * (1 + mas.ciudad) + ((1 - cityShare) / car.carretera) * (1 + mas.carretera))
    const gallons = car.tanque && car.tanque / LITERS_PER_GALLON
    const cost = (liters / LITERS_PER_GALLON) * prices[car.combustible]
    const month = round(cost, 10)
    return {
      id: car.id,
      name: `${car.marca} ${car.modelo}`,
      engine: car.nombre,
      fuel: car.combustible,
      weight: car.peso,
      weightEstimated: Boolean(car.pesoEstimado),
      kmPerGallon: Math.round((km / liters) * LITERS_PER_GALLON),
      // Lo que suman (o restan) al mes el aire, las personas y la carga.
      extra: Math.round(((liters - base) / LITERS_PER_GALLON) * prices[car.combustible]),
      month,
      // Lo mismo con gasolina premium, para quien la usa. Con un precio propio ya no hace falta.
      premium: !suyos.gasolina && car.combustible === 'gasolina' && precios.premium ? round((cost * precios.premium.reference) / prices.gasolina, 10) : null,
      monthLow: round(cost * (1 - margin), 10),
      monthHigh: round(cost * (1 + margin), 10),
      // Doce veces la cifra que se ve, para que la cuenta le salga a quien la haga.
      year: month * 12,
      declared: car.declarado ?? null,
      // Tanque vacío a lleno, y los kilómetros que alcanza con el recorrido elegido.
      tank: gallons ? { gallons, cost: Math.round(gallons * prices[car.combustible]), km: round((gallons * LITERS_PER_GALLON * km) / liters, 10) } : null,
    }
  })
  const verdict = concluir(results, margin)
  return { km, city: Math.round(cityShare * 100), aire, personas, carga, prices, propios: { gasolina: Boolean(suyos.gasolina), diesel: Boolean(suyos.diesel) }, reference: precios, margin: Math.round(margin * 100), cars: results, verdict, summary: verdict && `${verdict.title}. ${verdict.detail}` }
}

const gastaMenos = (uno, otro, margin) => otro.year * (1 - margin) > uno.year

const lista = new Intl.ListFormat('es', { type: 'conjunction' })

/** La conclusión de una comparación. Solo se nombra un ganador si la diferencia supera el margen del estimado. */
function concluir(cars, margin) {
  if (cars.length < 2) return null
  const known = [...cars].sort((a, b) => a.year - b.year)
  const [first, second] = known
  const nombre = (car) => (known.some((other) => other !== car && other.name === car.name) ? `${car.name} ${car.engine}` : car.name)
  if (gastaMenos(first, second, margin)) {
    return { winner: first.id, title: `Menor gasto: ${nombre(first)}`, detail: `Ahorro estimado de S/\u00a0${(second.year - first.year).toLocaleString('en-US')} al año frente al ${nombre(second)}.` }
  }
  const similares = known.filter((car) => !gastaMenos(first, car, margin))
  if (similares.length === known.length) return { winner: null, title: 'Gasto similar', detail: 'La diferencia está dentro del margen del estimado. Conviene decidir por precio, equipamiento y garantía.' }
  return { winner: null, title: 'Menor gasto, con cifras similares', detail: `${lista.format(similares.map(nombre))}. La diferencia entre ellos está dentro del margen del estimado.` }
}

/** Con qué se calculó, en una frase: siempre se muestra junto al resultado. */
export function condiciones({ km, city, aire, personas, carga }) {
  const ruta = city === 50 ? 'recorrido mixto' : `${city} % en ciudad y ${100 - city} % en carretera`
  return `${km.toLocaleString('en-US')} km al mes, ${ruta}, ${aire ? 'con' : 'sin'} aire acondicionado, ${personas === 1 ? '1 persona' : `${personas} personas`} y ${carga ? `${carga} kg de carga` : 'sin carga'}`
}

/** El precio del galón de los combustibles que usan los autos elegidos, y si lo puso la persona. */
export function precioUsado({ cars, prices, propios }) {
  const usados = [...new Set(cars.map(({ fuel }) => fuel))].map((fuel) => {
    const nombre = fuel === 'diesel' ? 'diésel' : propios.gasolina ? 'gasolina' : 'gasolina regular'
    return `${nombre} a S/\u00a0${prices[fuel].toFixed(2)}${propios[fuel] ? ' (precio ingresado)' : ''}`
  })
  return `Precio por galón: ${usados.join(' y ')}`
}

/** Todo lo que respalda las cifras, dicho una sola vez: condiciones, precio y margen. */
export const base = (result) => `Valores estimados para ${condiciones(result)}. ${precioUsado(result)}. Margen de ±${result.margin} %.`

/** Lo mismo que base, en pocas palabras, para tenerlo a la vista en el celular. */
export function resumenCorto({ km, city, aire, personas, carga, cars, prices, margin }) {
  const precios = [...new Set(cars.map(({ fuel }) => fuel))].map((fuel) => `${fuel === 'diesel' ? 'diésel' : 'gasolina'} S/\u00a0${prices[fuel].toFixed(2)}`)
  return [`${km.toLocaleString('en-US')} km al mes`, city === 50 ? 'mixto' : `${city} % ciudad`, `${aire ? 'con' : 'sin'} aire`, personas === 1 ? '1 persona' : `${personas} personas`, carga && `${carga} kg de carga`, ...precios, `margen ±${margin} %`]
    .filter(Boolean).map((text) => text.replaceAll(' ', '\u00a0')).join('\u00a0· ')
}

/** Cuánto cambia el gasto de un auto por esas condiciones, o nada si son las iniciales: [por qué, cuánto]. */
export function efecto({ aire, personas, carga }, { extra }) {
  if (!aire && personas === PERSONAS && !carga) return null
  const causas = [aire && 'aire', personas !== PERSONAS && (personas === 1 ? '1 persona' : `${personas} personas`), carga && `${carga} kg`].filter(Boolean)
  const nombre = causas.length > 1 ? `${causas.slice(0, -1).join(', ')} y ${causas.at(-1)}` : causas[0]
  return [`${extra < 0 ? 'Ahorro' : 'Incluido'} por ${nombre}`, `S/\u00a0${Math.abs(extra)} al mes`]
}

/** Cuánto más gasta un auto al mes que el de menor cifra. Solo dice "Menor gasto" si la diferencia supera el margen. */
export function diferencia({ cars, verdict }, car) {
  const mas = car.month - Math.min(...cars.map(({ month }) => month))
  if (mas) return `S/\u00a0${mas.toLocaleString('en-US')} más`
  return car.id === verdict.winner ? 'Menor gasto' : 'Menor cifra'
}

/** Prepara lo que hizo src/publicar.js y devuelve lo que usa la página. */
export function crearMotor(datos) {
  const modelos = datos.modelos.map((modelo) => ({ ...modelo, motores: [] }))
  const autos = datos.autos.map(({ modelo, ...auto }) => ({ ...auto, grupo: modelos[modelo], marca: modelos[modelo].marca, modelo: modelos[modelo].modelo }))
  for (const auto of autos) auto.grupo.motores.push(auto)
  // Los más vendidos primero y, dentro de un modelo, su motor principal; si no se conoce, el que menos gasta.
  for (const { motores } of modelos) motores.sort((a, b) => Boolean(b.principal) - Boolean(a.principal) || fuelCosts([a], {}, datos).cars[0].month - fuelCosts([b], {}, datos).cars[0].month)
  const enOrden = modelos.flatMap(({ motores }) => motores)
  const byId = new Map(autos.map((auto) => [auto.id, auto]))
  const costos = (cars, params) => fuelCosts(cars, params, datos)

  // Autos en una lista. Los precios y el recorrido son los que la persona ya puso; si no, los iniciales.
  const tarjetas = (elegidos, params) => costos(elegidos, params).cars.map(({ id, name, engine, month }, i) => {
    const { marca, modelo, grupo } = elegidos[i]
    return { id, brand: marca, model: modelo, name, engine, month, photo: grupo.foto }
  })

  /** Hasta tres rivales del primero de los elegidos, uno por marca. */
  function rivales(elegidos) {
    if (!elegidos[0]?.rivales.length) return []
    const usados = new Set(elegidos.map(({ grupo }) => grupo))
    const marcas = new Set()
    return elegidos[0].rivales.map((index) => autos[index])
      .filter(({ grupo, marca }) => !usados.has(grupo) && !marcas.has(marca) && marcas.add(marca)).slice(0, RIVALES)
  }

  /**
   * Comparaciones para el inicio, distintas cada vez y sin repetir modelos: una con un ganador claro (dos
   * motores del mismo modelo, o rivales) y el resto entre autos muy vendidos y sus rivales.
   */
  function comparaciones(cuantas, azar) {
    const mezclar = (list) => list.map((item) => [azar(), item]).sort(([a], [b]) => a - b).map(([, item]) => item)
    const par = (a, b) => {
      const [menos, mas] = costos([a, b], {}).cars.sort((x, y) => x.year - y.year)
      const winner = gastaMenos(menos, mas, datos.margen) ? (a.grupo === b.grupo ? menos.engine : menos.name) : null
      return { autos: [a, b], winner }
    }
    const conRival = (grupos) => mezclar(grupos).flatMap(({ motores: [auto] }) => mezclar(rivales([auto])).map((rival) => par(auto, rival)))
    const claros = mezclar([...modelos.filter(({ motores }) => motores.length > 1).map(({ motores }) => par(motores.at(-1), motores[0])), ...conRival(modelos)].filter(({ winner }) => winner))
    const usados = new Set()
    const elegir = (list, max) => list.filter(({ autos: dos }) => {
      if (max <= 0 || dos.some(({ grupo }) => usados.has(grupo))) return false
      for (const { grupo } of dos) usados.add(grupo)
      max -= 1
      return true
    })
    const primera = elegir(claros, 1)
    return [...primera, ...elegir(conRival(modelos.slice(0, POPULARES)), cuantas - primera.length)]
      .map(({ autos: dos, winner }) => ({ cars: tarjetas(dos, {}), winner }))
  }

  return {
    comparaciones: (cuantas = 3, azar = Math.random) => comparaciones(cuantas, azar),
    inicio: () => ({
      brands: [...new Set(modelos.map(({ marca }) => marca))].sort((a, b) => a.localeCompare(b, 'es')).map((name) => ({ name, models: modelos.filter(({ marca }) => marca === name).length })),
      models: modelos.length,
      engines: autos.length,
      tanques: autos.filter((auto) => auto.tanque).length,
      pesos: autos.filter((auto) => !auto.pesoEstimado).length,
      top: tarjetas(datos.portada.map((index) => modelos[index].motores[0]), {}).map((car, i) => ({ ...car, segment: modelos[datos.portada[i]].segmento })),
      credits: datos.creditos,
    }),
    buscar(params) {
      const { autos: found, preciso } = buscar(params.q ?? '', enOrden)
      const items = preciso ? rivales([found[0]]).filter(({ grupo }) => !found.some((auto) => auto.grupo === grupo)) : []
      return {
        cars: tarjetas(found, params),
        rivals: items.length ? { of: `${found[0].marca} ${found[0].modelo}`, items: tarjetas(items, params) } : null,
      }
    },
    calcular({ autos: ids = '', ...params } = {}) {
      const elegidos = [...new Set(ids.split(','))].flatMap((id) => byId.get(id) ?? []).slice(0, MAX)
      const result = costos(elegidos, params)
      const found = elegidos.length < MAX ? rivales(elegidos) : []
      return {
        ...result,
        cars: result.cars.map((car, i) => ({ ...car, brand: elegidos[i].marca, model: elegidos[i].modelo, photo: elegidos[i].grupo.foto, engines: elegidos[i].grupo.motores.map(({ id, nombre }) => ({ id, name: nombre })) })),
        suggestions: found.length ? {
          base: `${elegidos[0].marca} ${elegidos[0].modelo}`, segment: elegidos[0].grupo.segmento,
          cars: tarjetas(found, params),
        } : null,
      }
    },
  }
}
