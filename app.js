// Busca, elige y muestra; el cálculo está en motor.js.
// Los autos y el recorrido van en la dirección, para compartir el resultado y para que funcione "Atrás".
import { base, crearMotor, efecto, precioPropio, resumenCorto } from './motor.js?v=2c85e3375a'
import { crearPdf, peso, rango, tanque } from './pdf.js?v=2c85e3375a'

const $ = (id) => document.getElementById(id)
const soles = (value) => `S/\u00a0${value.toLocaleString('en-US')}`
const MAX = 4
const INICIAL = { km: '1000', city: '50', aire: '0', personas: '2', carga: '0', gasolina: '', diesel: '' }
const PAGINAS = ['como-funciona', 'datos', 'calculo', 'marcas']
const TITULO = document.title
const estado = { autos: [], pagina: '', ...INICIAL }
const lista = new Intl.ListFormat('es', { type: 'conjunction' })
const unicos = (list) => [...new Set(list)]

function nodo(tag, text, className) {
  const element = document.createElement(tag)
  if (text) element.textContent = text
  if (className) element.className = className
  return element
}
function boton(text, onClick, className) {
  const element = nodo('button', text, className)
  element.type = 'button'
  if (onClick) element.addEventListener('click', onClick)
  return element
}
function imagen(url) {
  const box = nodo('span', '', 'foto')
  if (url) {
    const img = nodo('img')
    img.src = url
    img.alt = ''
    img.loading = 'lazy'
    box.append(img)
  }
  return box
}
const leer = async (url, options) => {
  const response = await fetch(url, options)
  if (!response.ok) throw new Error()
  return response.json()
}
// precios.json se actualiza solo cada día. Si falta o viene mal, valen los precios que trae datos.json.
const preciosDeHoy = leer('precios.json', { cache: 'no-cache' })
  .then((precios) => (['gasolina', 'diesel'].every((fuel) => precios[fuel]?.reference > 1 && precios[fuel].reference < 100) ? precios : null))
  .catch(() => null)
const motor = Promise.all([leer('datos.json?v=2c85e3375a'), preciosDeHoy]).then(([datos, precios]) => crearMotor({ ...datos, precios: precios ?? datos.precios }))
const recorrido = () => Object.fromEntries(Object.keys(INICIAL).map((key) => [key, estado[key]]))
function fallo(text) {
  $('error').textContent = text ?? ''
  $('error').hidden = !text
}

// --- Buscador ---

const EJEMPLOS = ['Hyundai Accent', 'Toyota Hilux', 'KIA Seltos', 'Mazda CX-30', 'Suzuki Swift', 'Nissan Kicks']
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches

// Escribe y borra ejemplos en el buscador vacío. Se detiene mientras la persona lo usa.
function escribirEjemplos(input, demo) {
  const word = nodo('strong')
  if (quieto) demo.textContent = 'Ej.: Hyundai Accent, Toyota Hilux'
  else demo.append('Busca ', word, nodo('i'))
  let index = 0, length = 0, erasing = false, timer
  const step = () => {
    const text = EJEMPLOS[index]
    length += erasing ? -1 : 1
    word.textContent = text.slice(0, length)
    let wait = erasing ? 45 : 95
    if (!erasing && length === text.length) { erasing = true; wait = 1500 }
    else if (erasing && !length) { erasing = false; index = (index + 1) % EJEMPLOS.length; wait = 350 }
    timer = setTimeout(step, wait)
  }
  const revisar = () => {
    const show = !input.value && document.activeElement !== input
    demo.hidden = !show
    clearTimeout(timer)
    if (show && !quieto) timer = setTimeout(step, 600)
  }
  for (const event of ['focus', 'blur', 'input']) input.addEventListener(event, revisar)
  revisar()
  return revisar
}

function crearBuscador(root, { name, demo }) {
  const form = nodo('form', '', 'buscador')
  form.setAttribute('role', 'search')
  const label = nodo('label', name, 'oculto')
  const input = nodo('input')
  const list = nodo('ul', '', 'encontrados')
  input.id = `${root.id}-texto`
  list.id = `${root.id}-lista`
  label.htmlFor = input.id
  Object.assign(input, { type: 'search', autocomplete: 'off', spellcheck: false, enterKeyHint: 'search', maxLength: 60, placeholder: demo ? '' : 'Marca o modelo' })
  for (const [key, value] of Object.entries({ role: 'combobox', 'aria-expanded': 'false', 'aria-controls': list.id, 'aria-autocomplete': 'list' })) input.setAttribute(key, value)
  list.setAttribute('role', 'listbox')
  list.setAttribute('aria-label', 'Modelos encontrados')
  list.hidden = true
  const clear = boton('×', () => { escribir(''); input.focus() }, 'borrar')
  clear.setAttribute('aria-label', 'Borrar búsqueda')
  clear.hidden = true
  const go = nodo('button', 'Buscar', 'principal')
  form.append(label, input, clear, go, list)
  root.append(form)
  let revisar = () => {}
  if (demo) {
    const hint = nodo('span', '', 'demo')
    hint.setAttribute('aria-hidden', 'true')
    form.append(hint)
    revisar = escribirEjemplos(input, hint)
  }

  let options = [], modelos = 0, active = -1, turn = 0, timer, pending = false
  const abrir = (open) => { list.hidden = !open; input.setAttribute('aria-expanded', String(open)) }
  function marcar(index) {
    active = index
    options.forEach(({ element }, i) => element.setAttribute('aria-selected', String(i === index)))
    if (index < 0) input.removeAttribute('aria-activedescendant')
    else {
      input.setAttribute('aria-activedescendant', options[index].element.id)
      options[index].element.scrollIntoView({ block: 'nearest' })
    }
  }
  function elegir(item) {
    escribir('')
    input.blur()
    agregar(item.id)
  }
  function fila(item) {
    const element = nodo('li')
    element.id = `${list.id}-${options.length}`
    element.setAttribute('role', 'option')
    element.setAttribute('aria-selected', 'false')
    const names = nodo('span', '', 'nombre')
    names.append(nodo('small', item.brand), nodo('strong', item.model), nodo('small', item.engine))
    const cost = nodo('span', '', 'gasto')
    cost.append(nodo('b', soles(item.month)), nodo('small', 'al mes'))
    element.append(imagen(item.photo), names, cost)
    // Sin esto, el campo pierde el foco antes del clic.
    element.addEventListener('mousedown', (event) => event.preventDefault())
    element.addEventListener('click', () => elegir(item))
    options.push({ element, item })
    return element
  }
  const aviso = (text) => {
    const element = nodo('li', text, 'aviso')
    element.setAttribute('role', 'option')
    element.setAttribute('aria-disabled', 'true')
    element.setAttribute('aria-selected', 'false')
    return element
  }
  async function buscar(choose) {
    clearTimeout(timer)
    const mine = ++turn
    const q = input.value.trim()
    try {
      const found = (await motor).buscar({ q, ...recorrido() })
      if (mine !== turn) return
      pending = false
      options = []
      modelos = new Set(found.cars.map(({ name }) => name)).size
      list.replaceChildren(...found.cars.map(fila))
      if (!found.cars.length) list.append(aviso(`No encontramos “${q}”. Prueba con otra marca o modelo.`))
      if (found.rivals) {
        const title = nodo('li', `Rivales del ${found.rivals.of}`, 'grupo')
        title.setAttribute('role', 'presentation')
        list.append(title, ...found.rivals.items.map(fila))
      }
    } catch {
      if (mine !== turn) return
      options = []
      list.replaceChildren(aviso('No pudimos buscar. Inténtalo otra vez.'))
    }
    list.scrollTop = 0
    marcar(-1)
    abrir(true)
    if (choose && options.length && modelos === 1) elegir(options[0].item)
  }
  function escribir(text) {
    input.value = text
    clear.hidden = !text
    clearTimeout(timer)
    turn++
    options = []
    marcar(-1)
    abrir(false)
    revisar()
  }
  input.addEventListener('input', () => {
    clear.hidden = !input.value
    clearTimeout(timer)
    turn++
    if (input.value.trim().length < 2) { options = []; pending = false; marcar(-1); return abrir(false) }
    pending = true
    timer = setTimeout(buscar, 160)
  })
  input.addEventListener('focus', () => {
    // En el celular el teclado tapa media pantalla: el buscador sube para dejar sitio a la lista.
    if (matchMedia('(max-width: 760px)').matches) form.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' })
    if (input.value.trim().length >= 2 && list.children.length) abrir(true)
  })
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') return abrir(false)
    if (!['ArrowDown', 'ArrowUp'].includes(event.key) || !options.length) return
    event.preventDefault()
    abrir(true)
    const step = event.key === 'ArrowDown' ? 1 : -1
    marcar(active < 0 && step < 0 ? options.length - 1 : (active + step + options.length) % options.length)
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (input.value.trim().length < 2) return input.focus()
    if (pending || !options.length) return buscar(true)
    if (active >= 0) return elegir(options[active].item)
    if (modelos === 1) return elegir(options[0].item)
    abrir(true)
  })
  document.addEventListener('pointerdown', (event) => { if (!form.contains(event.target)) abrir(false) })
  form.addEventListener('focusout', (event) => { if (event.relatedTarget && !form.contains(event.relatedTarget)) abrir(false) })
  return { limpiar: () => escribir(''), buscar: (text) => { escribir(text); clear.hidden = false; input.focus(); buscar() } }
}

new IntersectionObserver(([logo]) => document.querySelector('.marca').classList.toggle('visible', !logo.isIntersecting), { rootMargin: '-68px 0px 0px' })
  .observe(document.querySelector('.portada h1 img'))

const portada = crearBuscador($('buscador-inicio'), { name: 'Busca un auto por marca o modelo', demo: true })
const otro = crearBuscador($('buscador-comparar'), { name: 'Busca otro auto para comparar', demo: false })

// --- Tarjetas de modelos (más vendidos y rivales) ---

function tarjeta({ photo, top, name, detail, month, id, accion }) {
  const item = nodo('li')
  const button = boton('', () => agregar(id))
  const cost = nodo('b', soles(month))
  cost.append(nodo('span', ' al mes'))
  button.append(...[imagen(photo), top && nodo('small', top), nodo('strong', name), nodo('small', detail), cost, accion && nodo('span', accion, 'accion')].filter(Boolean))
  item.append(button)
  return item
}

/** Dos autos frente a frente; al tocarla se abre la comparación completa. */
function comparacion({ cars, winner }) {
  const item = nodo('li')
  const button = boton('', async () => {
    estado.autos = cars.map(({ id }) => id)
    await cambiar({ enfocar: '#titulo' })
    scrollTo(0, 0)
  })
  for (const { photo, name, month, engine } of cars) {
    const side = nodo('span', '', 'lado')
    const cost = nodo('b', soles(month))
    cost.append(nodo('span', ' al mes'))
    side.append(imagen(photo), nodo('strong', name), cost, nodo('small', engine))
    button.append(side)
  }
  button.append(nodo('span', winner ? `Menor gasto: ${winner}` : 'Gasto similar', 'veredicto'))
  item.append(button)
  return item
}

// --- Resultado ---

// Las fotos ya cargadas se reutilizan, para que no parpadeen al mover un ajuste.
const fotos = new Map()
function fotoFija(url) {
  if (!fotos.has(url)) {
    const box = imagen(url)
    box.firstChild.loading = 'eager'
    fotos.set(url, box)
  }
  return fotos.get(url)
}
let masDatos = false

/** El motor: un texto o, si el modelo tiene varios, una lista para cambiarlo. */
function motorDe(car, index) {
  if (car.engines.length < 2) return nodo('small', car.engine, 'motor')
  const box = nodo('span', '', 'motor elegible')
  const select = nodo('select')
  select.setAttribute('aria-label', `Motor y combustible del ${car.name}`)
  for (const { id, name } of car.engines) {
    const option = new Option(name, id, false, id === car.id)
    // El mismo motor no puede estar dos veces en la comparación.
    option.disabled = id !== car.id && estado.autos.includes(id)
    select.append(option)
  }
  select.addEventListener('change', () => {
    estado.autos = estado.autos.map((id) => (id === car.id ? select.value : id))
    cambiar({ enfocar: `select[data-lugar="${index}"]` })
  })
  select.dataset.lugar = index
  const text = nodo('small', car.engine)
  text.setAttribute('aria-hidden', 'true')
  box.append(text, select)
  return box
}

/** Los datos que se consultan menos, iguales para todos los autos: [nombre, valor de cada auto]. */
function secundarios(result) {
  const { cars } = result
  const rows = []
  const row = (name, value) => rows.push([name, cars.map(value)])
  if (cars.length > 1) row('Rango estimado al mes', (car) => `${soles(car.monthLow)} a ${soles(car.monthHigh)}`)
  if (cars.some(({ premium }) => premium)) row('Gasto al mes con premium', (car) => (car.premium ? soles(car.premium) : 'No aplica'))
  const cambio = efecto(result, cars[0])
  if (cambio) row(cambio[0], (car) => efecto(result, car)[1])
  row('Peso', peso)
  if (cars.some(({ declared }) => declared)) row('Rendimiento según la marca (km por galón)', (car) => (car.declared ? `Ciudad ${rango(car.declared.city)}, carretera ${rango(car.declared.highway)}` : 'No publicado'))
  return rows
}
function botonMas(pintarOtraVez) {
  const button = boton(masDatos ? 'Ver menos datos' : 'Ver más datos', () => {
    masDatos = !masDatos
    pintarOtraVez()
    document.querySelector('.mas').focus({ preventScroll: true })
  }, 'mas')
  button.setAttribute('aria-expanded', String(masDatos))
  return button
}

/** Un solo auto: el gasto al mes en grande, y el tanque y el año al lado. */
function pintarUno(result) {
  const [car] = result.cars
  const head = nodo('div', '', 'auto')
  const title = nodo('div')
  title.append(nodo('h2', car.name), motorDe(car, 0))
  head.append(fotoFija(car.photo), title)
  const amount = nodo('p', soles(car.month), 'monto')
  amount.append(nodo('span', ' al mes'))
  const facts = nodo('dl', '', 'claves')
  const fact = (list, name, ...values) => { const row = nodo('div'); row.append(nodo('dt', name), ...values.map((value) => nodo('dd', value))); list.append(row) }
  fact(facts, 'Tanque lleno', car.tank ? soles(car.tank.cost) : 'Sin dato', car.tank ? tanque(car) : 'Capacidad no publicada')
  fact(facts, 'Gasto al año', soles(car.year), `Rinde ${car.kmPerGallon} km por galón`)
  const box = nodo('div', '', 'uno')
  box.append(head, nodo('p', 'Gasto estimado', 'antes'), amount, nodo('p', `Rango: ${soles(car.monthLow)} a ${soles(car.monthHigh)}`, 'rango'), facts)
  if (masDatos) {
    const more = nodo('dl', '', 'otros')
    for (const [name, [value]] of secundarios(result)) fact(more, name, value)
    box.append(more)
  }
  box.append(botonMas(() => pintarAutos(result)))
  return box
}

/** Varios autos: una columna por auto, para leer la misma cifra de lado a lado también en el celular. */
function pintarTabla(result) {
  const { cars, verdict } = result
  const table = nodo('table', '', `tabla de-${cars.length}`)
  const con = (tag, role, ...children) => { const element = nodo(tag); element.setAttribute('role', role); element.append(...children); return element }
  // En el celular las filas se dibujan como cuadrícula; los roles conservan la tabla para los lectores de pantalla.
  table.setAttribute('role', 'table')
  table.setAttribute('aria-labelledby', 'titulo')
  const head = con('tr', 'row', con('td', 'cell'), ...cars.map((car, index) => con('th', 'columnheader', fotoFija(car.photo), nodo('small', car.brand), nodo('strong', car.model), motorDe(car, index))))
  const body = con('tbody', 'rowgroup')
  const row = (name, cells, className) => {
    const element = con('tr', 'row', con('th', 'rowheader', name), ...cells.map((cell) => con('td', 'cell', ...[cell].flat())))
    if (className) element.className = className
    body.append(element)
  }
  const top = Math.max(...cars.map(({ month }) => month), 1)
  row('Gasto al mes', cars.map((car) => {
    const bar = nodo('span', '', car.id === verdict.winner ? 'columna gana' : 'columna')
    const fill = nodo('i')
    fill.style.height = `${(car.month / top) * 100}%`
    bar.append(fill)
    return [bar, nodo('b', soles(car.month))]
  }), 'mes')
  row('Tanque lleno y kilómetros que rinde', cars.map(({ tank }) => (tank ? [nodo('b', soles(tank.cost)), nodo('small', `${tank.gallons.toFixed(1)} galones`), nodo('small', `${tank.km.toLocaleString('en-US')} km`)] : [nodo('small', 'Sin dato')])), 'lleno')
  row('Gasto al año', cars.map((car) => soles(car.year)))
  row('Rendimiento (km por galón)', cars.map((car) => String(car.kmPerGallon)))
  if (masDatos) for (const [name, values] of secundarios(result)) row(name, values, 'otro')
  row('', cars.map((car) => {
    const remove = boton('Quitar', () => { estado.autos = estado.autos.filter((id) => id !== car.id); cambiar({ enfocar: '#titulo' }) }, 'enlace')
    remove.setAttribute('aria-label', `Quitar ${car.name} ${car.engine}`)
    return remove
  }), 'quitar')
  table.append(con('thead', 'rowgroup', head), body)
  return [table, botonMas(() => pintarAutos(result))]
}
const pintarAutos = (result) => $('autos').replaceChildren(...[result.cars.length > 1 ? pintarTabla(result) : pintarUno(result)].flat())

function pintarPrecios({ reference: ref, margin }) {
  const range = ({ min, max }) => `S/ ${min.toFixed(2)} y S/ ${max.toFixed(2)}`
  $('margen').textContent = margin
  const date = new Date(`${ref.date}T12:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' })
  const detalle = ({ reference, ...item }) => `S/ ${reference.toFixed(2)} por galón (la mayoría de grifos, entre ${range(item)})`
  $('precios').textContent = `Usamos el precio promedio de los grifos ${ref.place === 'Perú' ? 'del Perú' : `de ${ref.place}`} al ${date}, que se actualiza cada día: gasolina regular a ${detalle(ref.gasolina)} ${ref.premium ? `, premium a ${detalle(ref.premium)}` : ''} y diésel a ${detalle(ref.diesel)}. Fuente: ${ref.source}.`
}

/** El precio de cada combustible que usan los autos: el promedio, o el que puso la persona. */
function pintarCampos({ cars, prices, propios, reference }) {
  for (const campo of document.querySelectorAll('[data-precio]')) {
    const fuel = campo.dataset.precio
    const [input, nota, volver] = ['input', 'small', 'button'].map((tag) => campo.querySelector(tag))
    const promedio = reference[fuel].reference.toFixed(2)
    campo.hidden = !cars.some((car) => car.fuel === fuel)
    // Mientras la persona escribe, no se le cambia el texto.
    if (document.activeElement !== input) input.value = prices[fuel].toFixed(2)
    const raro = document.activeElement === input && input.value.trim() && !precioPropio(input.value)
    nota.textContent = raro ? 'Ingresa un precio entre 5 y 60 soles.'
      : propios[fuel] ? 'Precio ingresado por ti.' : `Promedio de ${fuel === 'diesel' ? 'diésel' : 'regular'} en ${reference.place}, según Facilito. Cámbialo por el que pagas.`
    volver.textContent = `Usar el promedio: S/\u00a0${promedio}`
    volver.hidden = !propios[fuel]
  }
}

let ultimo
function pintar(result) {
  const { cars, suggestions } = result
  ultimo = result
  const varios = cars.length > 1
  pintarPrecios(result)
  $('titulo').textContent = varios ? 'Comparativo de gasto' : 'Gasto en combustible'
  $('resumen').children[0].textContent = result.verdict?.title ?? ''
  $('resumen').children[1].textContent = result.verdict?.detail ?? ''
  $('resumen').hidden = !result.summary
  pintarAutos(result)
  // El gasto de cada auto se repite en la barra de abajo y en el panel de ajustes, que en el celular tapa el resultado.
  for (const id of ['gastos', 'vivo']) $(id).replaceChildren(...cars.map((car) => {
    const item = nodo('li')
    const cost = nodo('b', soles(car.month))
    cost.append(nodo('span', ' al mes'))
    item.append(nodo('small', car.name), cost)
    return item
  }))
  $('cuerpo').className = varios ? 'varios' : ''
  $('comparar').hidden = cars.length >= MAX
  $('lleno').hidden = cars.length < MAX
  $('sugeridos').hidden = !suggestions
  if (suggestions) {
    $('sugeridos-titulo').textContent = `Rivales del ${suggestions.base}`
    $('sugeridos').querySelector('ul').replaceChildren(...suggestions.cars.map((car) => tarjeta({ ...car, top: '', detail: car.engine, accion: 'Comparar' })))
    $('sugeridos').querySelector(':scope > small').textContent = `Segmento ${suggestions.segment}. Primero los más parecidos y más vendidos en Perú, según la AAP.`
  }
  pintarCampos(result)
  $('condiciones').firstChild.textContent = resumenCorto(result)
  $('whatsapp').href = `https://wa.me/?text=${encodeURIComponent(mensaje(result))}`
}

// La dirección de la barra se guarda con una pausa; esta siempre es la del resultado que se ve.
const enlace = () => new URL(direccion(), location.href).href
function mensaje(result) {
  const { cars, summary } = result
  const varios = cars.length > 1
  return [
    varios ? '*Comparativo de gasto en combustible*' : `*${cars[0].name} ${cars[0].engine}*`,
    ...cars.flatMap((car) => {
      const lleno = car.tank && `${varios ? 'tanque lleno' : 'Tanque lleno:'} ${soles(car.tank.cost)}`
      return varios ? [`• ${car.name} ${car.engine}: *${soles(car.month)} al mes*${lleno ? `, ${lleno}` : ''}`] : [`Gasto estimado: *${soles(car.month)} al mes*`, lleno].filter(Boolean)
    }),
    ...(summary ? ['', summary] : []), '', base(result), '',
    `Ajústalo a tu recorrido: ${enlace()}`,
  ].join('\n')
}

function marcarOpciones() {
  for (const group of document.querySelectorAll('[data-campo]')) for (const button of group.children) button.setAttribute('aria-pressed', String(estado[group.dataset.campo] === button.value))
}

function direccion() {
  if (estado.pagina) return `?pagina=${estado.pagina}`
  const params = new URLSearchParams(Object.entries(recorrido()).filter(([key, value]) => value && value !== INICIAL[key]))
  if (!estado.autos.length) return location.pathname
  const extra = params.toString()
  return `?autos=${estado.autos.join(',')}${extra ? `&${extra}` : ''}`
}
function leerDireccion() {
  const params = new URLSearchParams(location.search)
  const pagina = params.get('pagina')
  estado.pagina = PAGINAS.includes(pagina) ? pagina : ''
  estado.autos = estado.pagina ? [] : unicos((params.get('autos') ?? '').split(',').filter(Boolean)).slice(0, MAX)
  for (const key of Object.keys(INICIAL)) estado[key] = params.get(key) ?? INICIAL[key]
  ponerKm()
}
function ponerKm(desde) {
  if (desde !== 'km') $('km').value = estado.km
  if (desde !== 'km-rango') $('km-rango').value = estado.km
}

let turno = 0
async function mostrar({ enfocar } = {}) {
  const mio = ++turno
  marcarOpciones()
  try {
    if (!estado.autos.length) return ver(estado.pagina || 'inicio', enfocar)
    const result = (await motor).calcular({ ...recorrido(), autos: estado.autos.join(',') })
    if (mio !== turno) return
    // Un enlace viejo puede traer autos que ya no están.
    estado.autos = result.cars.map(({ id }) => id)
    if (!estado.autos.length) { history.replaceState(null, '', location.pathname); return ver('inicio') }
    pintar(result)
    ver('resultado', enfocar)
  } catch {
    if (mio === turno) fallo('No pudimos calcular. Revisa tu conexión y recarga la página.')
  }
}
/** Muestra una sola parte: el inicio, el resultado o una página del menú. */
function ver(parte, enfocar) {
  fallo()
  document.body.dataset.parte = parte
  if (parte !== 'resultado') panel(false)
  $('inicio').hidden = parte !== 'inicio'
  $('resultado').hidden = parte !== 'resultado'
  for (const pagina of PAGINAS) $(`pagina-${pagina}`).hidden = parte !== pagina
  for (const link of document.querySelectorAll('#barra [data-pagina]')) {
    if (link.dataset.pagina === parte) link.setAttribute('aria-current', 'page')
    else link.removeAttribute('aria-current')
  }
  const title = parte === 'resultado' ? lista.format(ultimo.cars.map(({ name }) => name)) : PAGINAS.includes(parte) && $(`pagina-${parte}`).querySelector('h1').textContent
  document.title = title ? `${title} | Consumo por modelo` : TITULO
  if (enfocar) document.querySelector(enfocar)?.focus({ preventScroll: true })
}
function cambiar(options) {
  clearTimeout(guardar)
  history.pushState(null, '', direccion())
  return mostrar(options)
}

let avisoTimer
function avisar(text) {
  $('hecho').textContent = text
  clearTimeout(avisoTimer)
  avisoTimer = setTimeout(() => { $('hecho').textContent = '' }, 3000)
}
async function agregar(id) {
  if (estado.autos.includes(id)) return avisar('Ese auto ya está en tu comparación.')
  if (estado.autos.length >= MAX) return
  estado.autos.push(id)
  estado.pagina = ''
  await cambiar({ enfocar: '#titulo' })
  scrollTo(0, 0)
}
async function irA(pagina) {
  estado.autos = []
  estado.pagina = pagina
  otro.limpiar()
  portada.limpiar()
  await cambiar({ enfocar: pagina && `#pagina-${pagina} h1` })
  scrollTo(0, 0)
}

// Una consulta nueva empieza de cero: también vuelve al recorrido inicial.
$('nueva').addEventListener('click', async () => {
  Object.assign(estado, INICIAL)
  ponerKm()
  await irA('')
  $('buscador-inicio-texto').focus()
})
for (const link of document.querySelectorAll('[data-pagina]')) link.addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  irA(link.dataset.pagina)
})
$('pdf').addEventListener('click', async () => {
  $('pdf').disabled = true
  avisar('Preparando el PDF.')
  try { await crearPdf(ultimo, enlace()); avisar('PDF listo. Búscalo en tus descargas.') } catch { avisar('No pudimos crear el PDF. Inténtalo otra vez.') }
  $('pdf').disabled = false
})
// Abre el menú de compartir del equipo; si no tiene, copia el enlace.
$('compartir').addEventListener('click', async () => {
  if (navigator.share) {
    try { return await navigator.share({ title: document.title, url: enlace() }) } catch (error) { if (error.name === 'AbortError') return }
  }
  try { await navigator.clipboard.writeText(enlace()); avisar('Enlace copiado.') } catch { avisar('No pudimos copiarlo. Copia la dirección del navegador.') }
})
addEventListener('popstate', () => { clearTimeout(guardar); leerDireccion(); mostrar() })

// En el celular los ajustes son un panel sobre la barra de abajo: el gasto sigue a la vista mientras se cambian.
const celular = matchMedia('(max-width: 760px)')
function panel(abierto) {
  document.body.classList.toggle('ajustando', abierto)
  $('cambiar').setAttribute('aria-expanded', String(abierto))
}
$('cambiar').addEventListener('click', () => {
  if (!celular.matches) { $('ajustes').scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' }); return $('km').focus({ preventScroll: true }) }
  panel(true)
  $('ajustes').scrollTop = 0
  $('ajustes-titulo').focus({ preventScroll: true })
})
function cerrarPanel() { panel(false); $('cambiar').focus({ preventScroll: true }) }
$('listo').addEventListener('click', cerrarPanel)
$('ajustes').addEventListener('keydown', (event) => { if (event.key === 'Escape' && celular.matches) cerrarPanel() })

let pausa, guardar
// Safari limita cuántas veces por minuto cambia la dirección, así que se guarda al terminar de mover.
const ajustar = () => { clearTimeout(guardar); guardar = setTimeout(() => { if (estado.autos.length) history.replaceState(null, '', direccion()) }, 300); mostrar() }
$('km').addEventListener('input', () => { estado.km = $('km').value; ponerKm('km'); clearTimeout(pausa); pausa = setTimeout(ajustar, 250) })
$('km-rango').addEventListener('input', () => { estado.km = $('km-rango').value; ponerKm('km-rango'); ajustar() })
for (const campo of document.querySelectorAll('[data-precio]')) {
  const fuel = campo.dataset.precio
  const input = campo.querySelector('input')
  const poner = (text) => {
    const precio = precioPropio(text)
    const promedio = ultimo.reference[fuel].reference
    estado[fuel] = precio && precio !== Math.round(promedio * 100) / 100 ? precio.toFixed(2) : ''
    ajustar()
  }
  input.addEventListener('focus', () => input.select())
  input.addEventListener('input', () => { clearTimeout(pausa); pausa = setTimeout(() => poner(input.value), 350) })
  // Al salir se guarda lo escrito; si no es un precio, vuelve el que estaba en uso.
  input.addEventListener('change', () => { clearTimeout(pausa); poner(input.value) })
  input.addEventListener('blur', () => { if (ultimo) pintarCampos(ultimo) })
  campo.querySelector('button').addEventListener('click', () => { input.value = ultimo.reference[fuel].reference.toFixed(2); poner(''); input.focus() })
}
for (const group of document.querySelectorAll('[data-campo]')) group.addEventListener('click', ({ target }) => {
  if (target.tagName !== 'BUTTON') return
  estado[group.dataset.campo] = target.value
  if (group.dataset.campo === 'km') ponerKm()
  ajustar()
})

// Una pestaña abierta, o la copia que guarda el navegador, puede quedarse en una versión anterior.
// Si ya hay otra publicada, recarga; la consulta sigue igual porque va en la dirección.
const version = new URL(import.meta.url).searchParams.get('v')
async function renovar() {
  if (!version || document.hidden) return
  const nueva = await leer('version.json', { cache: 'no-store' }).then((data) => data.version).catch(() => null)
  if (!nueva || nueva === version || document.activeElement.tagName === 'INPUT') return
  try {
    // Un solo intento por versión, para no recargar sin fin.
    if (sessionStorage.getItem('renovada') === nueva) return
    sessionStorage.setItem('renovada', nueva)
  } catch { return }
  location.reload()
}
renovar()
document.addEventListener('visibilitychange', renovar)
setInterval(renovar, 5 * 60 * 1000)

leerDireccion()
mostrar()
motor.then((listo) => {
  const { brands, models, engines, pesos, tanques, top, credits } = listo.inicio()
  // La nota de precios se ve también en el inicio.
  if (!estado.autos.length) pintarPrecios(listo.calcular())
  $('cuantos').textContent = `${models} modelos de ${brands.length} marcas, con ${engines} combinaciones de motor y combustible`
  $('pesos').textContent = `Así tenemos el de ${pesos} de los ${engines} motores. En los demás lo estimamos con su peso bruto o su tamaño, y lo indicamos en el resultado.`
  $('tanques').textContent = `Tenemos la de ${tanques} de los ${engines} motores; en los demás lo decimos.`
  $('nota-autos').textContent = `${models} modelos nuevos de ${brands.length} marcas en Perú`
  $('comparaciones').replaceChildren(...listo.comparaciones().map(comparacion))
  $('vendidos').replaceChildren(...top.map((car) => tarjeta({ ...car, top: car.segment, detail: car.engine })))
  $('marcas').replaceChildren(...brands.map(({ name, models: count }) => {
    const item = nodo('li')
    const button = boton('', async () => { await irA(''); portada.buscar(name) })
    button.append(nodo('strong', name), nodo('small', count === 1 ? '1 modelo' : `${count} modelos`))
    item.append(button)
    return item
  }))
  $('creditos').replaceChildren(...credits.map(({ auto, autor, licencia, url }) => {
    const item = nodo('li', `${auto}: ${autor}, ${licencia}. `)
    const link = nodo('a', 'Ver original')
    link.href = url
    item.append(link)
    return item
  }))
}).catch(() => {
  $('vendidos').parentElement.hidden = true
  fallo('No pudimos cargar los autos. Revisa tu conexión y recarga la página.')
})
