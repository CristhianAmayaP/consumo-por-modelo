import { condiciones, efecto, precioUsado } from './motor.js?v=fade76885b'

// Arma el PDF del resultado en el navegador; nada sale de la computadora de la persona.
// jsPDF (licencia MIT) pesa unos 400 KB, así que se carga recién al pedir el PDF.
const TINTA = '#16181d', SUAVE = '#565b66', LINEA = '#dfe2e6'
const TONOS = ['#d91a0b', '#1d4f91', '#b26a00', '#0f766e']
const IZQ = 16, DER = 194, ANCHO = DER - IZQ

let carga
const cargar = () => (carga ??= new Promise((resolve, reject) => {
  const script = document.createElement('script')
  script.src = 'vendor/jspdf.umd.min.js'
  script.onload = () => resolve(window.jspdf.jsPDF)
  script.onerror = () => { carga = null; script.remove(); reject(new Error('jsPDF')) }
  document.head.append(script)
}))

/** La imagen como JPEG sobre blanco, con su proporción. */
async function imagen(url, width) {
  const img = new Image()
  img.src = url
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = Math.round((width * img.naturalHeight) / img.naturalWidth)
  const context = canvas.getContext('2d')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(img, 0, 0, canvas.width, canvas.height)
  return { data: canvas.toDataURL('image/jpeg', 0.9), ratio: canvas.height / canvas.width }
}

const soles = (value) => `S/ ${value.toLocaleString('en-US')}`
export const rango = ([low, high]) => (low === high ? `${low}` : `${low} a ${high}`)
export const tanque = ({ tank }) => `${soles(tank.cost)}, unos ${tank.gallons.toFixed(1)} galones. Alcanza para unos ${tank.km.toLocaleString('en-US')} km`
export const peso = ({ weight, weightEstimated }) => `${weightEstimated ? 'Unos ' : ''}${(weightEstimated ? Math.round(weight / 10) * 10 : weight).toLocaleString('en-US')} kg${weightEstimated ? ', estimado' : ''}`

export async function crearPdf(result, link) {
  const { cars, prices, reference, summary, margin } = result
  const [JsPDF, logo, ...fotos] = await Promise.all([cargar(), imagen('marca/consumo-compacto.svg', 900), ...cars.map((car) => imagen(car.photo, 560))])
  const pdf = new JsPDF({ unit: 'mm', format: 'a4' })
  const texto = (value, x, y, { size = 10, color = TINTA, bold = false, ...options } = {}) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color)
    pdf.text(value, x, y, options)
  }
  const parrafo = (value, x, y, width, options = {}) => {
    const size = options.size ?? 10
    pdf.setFont('helvetica', options.bold ? 'bold' : 'normal').setFontSize(size)
    const lines = pdf.splitTextToSize(value, width)
    texto(lines, x, y, options)
    return y + lines.length * size * 0.42
  }
  const raya = (y) => pdf.setDrawColor(LINEA).setLineWidth(0.3).line(IZQ, y, DER, y)
  const hoy = new Date().toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' })

  pdf.setProperties({ title: `Consumo por modelo: ${cars.map(({ name }) => name).join(', ')}`, author: 'Automotor.pe' })
  pdf.addImage(logo.data, 'JPEG', IZQ, 14, 34, 34 * logo.ratio)
  texto(hoy, DER, 19, { color: SUAVE, align: 'right' })
  raya(30)
  let y = parrafo(cars.length > 1 ? 'Cuál gasta menos en combustible' : 'Esto gastarías en combustible', IZQ, 41, ANCHO, { size: 20, bold: true })
  y = parrafo(`Calculado con ${condiciones(result)}. ${precioUsado(result)}.`, IZQ, y, ANCHO, { size: 11, color: SUAVE })
  if (summary) y = parrafo(summary, IZQ, y + 3, ANCHO, { size: 12, bold: true })
  y += 2

  const top = Math.max(...cars.map(({ month }) => month))
  cars.forEach((car, index) => {
    raya(y)
    const { data, ratio } = fotos[index]
    const wide = Math.min(44, 27 / ratio)
    pdf.addImage(data, 'JPEG', IZQ + (44 - wide) / 2, y + 4 + (27 - wide * ratio) / 2, wide, wide * ratio)
    const x = IZQ + 50
    let line = parrafo(car.name, x, y + 9, 78, { size: 14, bold: true })
    line = parrafo(`${car.engine}. Peso: ${peso(car).replace('Unos', 'unos')}`, x, line, 78, { size: 11, color: SUAVE }) + 1.5
    line = parrafo(`Al mes, entre ${soles(car.monthLow)} y ${soles(car.monthHigh)}`, x, line, 80)
    line = parrafo(`Rinde unos ${car.kmPerGallon} km por galón de ${car.fuel === 'diesel' ? 'diésel' : 'gasolina'}`, x, line, 80)
    if (car.tank) line = parrafo(`Tanque lleno: ${soles(car.tank.cost)}, para unos ${car.tank.km.toLocaleString('en-US')} km`, x, line, 80)
    if (car.premium) line = parrafo(`Con gasolina premium: ${soles(car.premium)} al mes`, x, line, 80)
    const cambio = efecto(result, car)
    if (cambio) line = parrafo(`${cambio[1]} por estas condiciones`, x, line, 80)
    if (car.declared) line = parrafo(`La marca declara ${rango(car.declared.city)} km por galón en ciudad y ${rango(car.declared.highway)} en carretera`, x, line, 80, { color: SUAVE })
    texto(soles(car.month), DER, y + 11, { size: 22, bold: true, align: 'right' })
    texto('al mes', DER, y + 16.5, { color: SUAVE, align: 'right' })
    texto(`${soles(car.year)} al año`, DER, y + 24, { size: 12, bold: true, align: 'right' })
    y = Math.max(y + 34, line + 1)
    if (cars.length > 1) {
      pdf.setFillColor('#f3f5f7').rect(IZQ, y, ANCHO, 2, 'F').setFillColor(TONOS[index]).rect(IZQ, y, (ANCHO * car.month) / top, 2, 'F')
      y += 7
    }
  })
  raya(y)

  const fecha = new Date(`${reference.date}T12:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' })
  const pie = `Es un estimado referencial, con un margen de ${margin} % hacia arriba o hacia abajo. El tráfico, la altura y tu forma de manejar también cambian el resultado. Precio promedio de los grifos ${reference.place === 'Perú' ? 'del Perú' : `de ${reference.place}`} al ${fecha}. Fuente: ${reference.source}.`
  const abajo = Math.max(268, y + 6)
  parrafo(pie, IZQ, abajo, ANCHO, { size: 9, color: SUAVE })
  pdf.setFont('helvetica', 'bold').setFontSize(10).setTextColor('#1d4f91').textWithLink('Ver y ajustar este cálculo en la página', IZQ, abajo + 13, { url: link })
  texto('Automotor.pe', DER, abajo + 13, { color: SUAVE, align: 'right' })
  const name = cars.map((car) => car.name).join(' ').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80).replace(/-$/, '')
  pdf.save(`consumo-${name}.pdf`)
}
