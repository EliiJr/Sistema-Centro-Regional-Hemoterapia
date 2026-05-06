'use client'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'

type Campo = {
  label: string
  name: string
  type?: string
  placeholder?: string
  opciones?: { value: string; label: string }[]
  requerido?: boolean
  mitad?: boolean
}

const CAMPOS: Campo[] = [
  { label: 'DNI',           name: 'dni',              placeholder: '27345678',    requerido: true,  mitad: true },
  { label: 'Sexo',          name: 'sexo',              type: 'select', opciones: [{ value: 'M', label: 'Masculino' }, { value: 'F', label: 'Femenino' }], requerido: true, mitad: true },
  { label: 'Nombre',        name: 'nombre',            placeholder: 'Juan',        requerido: true,  mitad: true },
  { label: 'Apellido',      name: 'apellido',          placeholder: 'García',      requerido: true,  mitad: true },
  { label: 'Fecha de nacimiento', name: 'fecha_nacimiento', type: 'date', requerido: true, mitad: true },
  { label: 'Tipo de sangre', name: 'tipo_sangre', type: 'select', opciones: [{ value:'A', label:'A' }, { value:'B', label:'B' }, { value:'AB', label:'AB' }, { value:'O', label:'O' }], requerido: true, mitad: true },
  { label: 'Factor RH',     name: 'factor_rh',   type: 'select', opciones: [{ value:'+', label:'Positivo (+)' }, { value:'-', label:'Negativo (-)' }], requerido: true, mitad: true },
  { label: 'Teléfono',      name: 'telefono',          placeholder: '3874001001',  mitad: true },
  { label: 'Email',         name: 'email',             type: 'email', placeholder: 'donante@email.com' },
]

const INICIAL = {
  dni: '', nombre: '', apellido: '', fecha_nacimiento: '', sexo: '',
  tipo_sangre: '', factor_rh: '', telefono: '', email: '',
  email_opt_in: false, whatsapp_opt_in: false,
}

export default function InscripcionPage() {
  const router = useRouter()
  const [token, setToken]         = useState('')
  const [usuario, setUsuario]     = useState<any>(null)
  const [form, setForm]           = useState(INICIAL)
  const [errores, setErrores]     = useState<Record<string, string>>({})
  const [loading, setLoading]     = useState(false)
  const [emailLoading, setEmailLoading] = useState(false)
  const [resultado, setResultado] = useState<{ ok: boolean; mensaje: string; donante?: any } | null>(null)
  const [emailResult, setEmailResult]   = useState<{ ok: boolean; mensaje: string } | null>(null)

  useEffect(() => {
    const t = localStorage.getItem('token')
    const u = localStorage.getItem('usuario')
    if (!t) { router.push('/login'); return }
    setToken(t)
    if (u) setUsuario(JSON.parse(u))
  }, [])

  const set = (name: string, value: string | boolean) =>
    setForm(f => ({ ...f, [name]: value }))

  const validar = () => {
    const e: Record<string, string> = {}
    if (!form.dni.trim())             e.dni = 'El DNI es requerido'
    if (!form.nombre.trim())          e.nombre = 'El nombre es requerido'
    if (!form.apellido.trim())        e.apellido = 'El apellido es requerido'
    if (!form.fecha_nacimiento)       e.fecha_nacimiento = 'La fecha es requerida'
    if (!form.sexo)                   e.sexo = 'Seleccioná el sexo'
    if (!form.tipo_sangre)            e.tipo_sangre = 'Seleccioná el tipo de sangre'
    if (!form.factor_rh)              e.factor_rh = 'Seleccioná el factor RH'
    if (form.email_opt_in && !form.email) e.email = 'Se requiere email para notificaciones'
    setErrores(e)
    return Object.keys(e).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validar()) return
    setLoading(true)
    setResultado(null)
    try {
      const res = await fetch(`${API}/api/donantes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al registrar')
      setResultado({ ok: true, mensaje: '¡Donante registrado correctamente!', donante: data })
      setForm(INICIAL)
      setErrores({})
    } catch (err: any) {
      setResultado({ ok: false, mensaje: err.message })
    } finally {
      setLoading(false)
    }
  }

  const enviarEmailPrueba = async () => {
    if (!resultado?.donante?.id) return
    setEmailLoading(true)
    setEmailResult(null)
    try {
      // Creamos una donación de prueba para disparar la notificación
      const resDon = await fetch(`${API}/api/donaciones`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          donante_id: resultado.donante.id,
          fecha_donacion: new Date().toISOString().split('T')[0],
          tipo_donacion: 'sangre_total',
          estado: 'completada',
        }),
      })
      if (!resDon.ok) {
        const d = await resDon.json()
        throw new Error(d.error || 'No se pudo crear la donación de prueba')
      }
      setEmailResult({ ok: true, mensaje: `Email programado para ${resultado.donante.email || 'el donante'}. Revisá la bandeja de entrada.` })
    } catch (err: any) {
      setEmailResult({ ok: false, mensaje: err.message })
    } finally {
      setEmailLoading(false)
    }
  }

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between sticky top-0 z-10 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-red-700 flex items-center justify-center">
            <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 21.593c-5.63-5.539-11-10.297-11-14.402 0-3.791 3.068-5.191 5.281-5.191 1.312 0 4.151.501 5.719 4.457 1.59-3.968 4.464-4.447 5.726-4.447 2.54 0 5.274 1.621 5.274 5.181 0 4.069-5.136 8.625-11 14.402z"/>
            </svg>
          </div>
          <span className="font-semibold text-gray-800 text-sm">Centro Regional de Hemoterapia</span>
        </div>
        {usuario && (
          <div className="flex items-center gap-3">
            <span className="text-xs text-gray-500">
              {usuario.nombre}
            </span>
            <button
              onClick={() => { localStorage.clear(); router.push('/login') }}
              className="text-xs text-gray-400 hover:text-red-600 transition"
            >
              Salir
            </button>
          </div>
        )}
      </header>

      <main className="max-w-2xl mx-auto px-4 py-8">

        <div className="mb-6">
          <h1 className="font-display text-2xl text-gray-900">Inscripción de donante</h1>
          <p className="text-sm text-gray-500 mt-1">Completá los datos del nuevo donante</p>
        </div>

        {/* Formulario */}
        <div className="card">
          <form onSubmit={handleSubmit}>

            {/* Datos personales */}
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">
              Datos personales
            </h2>
            <div className="grid grid-cols-2 gap-x-4 gap-y-4 mb-6">
              {CAMPOS.map(campo => (
                <div key={campo.name} className={campo.mitad === false ? 'col-span-2' : ''}>
                  <label className="block text-xs font-medium text-gray-600 mb-1.5">
                    {campo.label}
                    {campo.requerido && <span className="text-red-500 ml-0.5">*</span>}
                  </label>
                  {campo.type === 'select' ? (
                    <select
                      className={`input ${errores[campo.name] ? 'error' : ''}`}
                      value={(form as any)[campo.name]}
                      onChange={e => set(campo.name, e.target.value)}
                    >
                      <option value="">Seleccionar...</option>
                      {campo.opciones?.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={campo.type || 'text'}
                      className={`input ${errores[campo.name] ? 'error' : ''}`}
                      placeholder={campo.placeholder}
                      value={(form as any)[campo.name]}
                      onChange={e => set(campo.name, e.target.value)}
                    />
                  )}
                  {errores[campo.name] && (
                    <p className="text-xs text-red-500 mt-1">{errores[campo.name]}</p>
                  )}
                </div>
              ))}
            </div>

            {/* Notificaciones */}
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">
              Preferencias de notificación
            </h2>
            <div className="space-y-3 mb-6">
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-red-700"
                  checked={form.email_opt_in}
                  onChange={e => set('email_opt_in', e.target.checked)}
                />
                <span className="text-sm text-gray-700">
                  Acepta recibir recordatorios por <strong>email</strong>
                </span>
              </label>
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-red-700"
                  checked={form.whatsapp_opt_in}
                  onChange={e => set('whatsapp_opt_in', e.target.checked)}
                />
                <span className="text-sm text-gray-700">
                  Acepta recibir recordatorios por <strong>WhatsApp</strong>
                </span>
              </label>
            </div>

            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? <><Spinner /> Registrando...</> : 'Registrar donante'}
            </button>
          </form>
        </div>

        {/* Resultado del registro */}
        {resultado && (
          <div className={`mt-4 p-4 rounded-xl border text-sm ${
            resultado.ok
              ? 'bg-green-50 border-green-100 text-green-800'
              : 'bg-red-50 border-red-100 text-red-700'
          }`}>
            <p className="font-medium">{resultado.mensaje}</p>

            {/* Botón de email de prueba */}
            {resultado.ok && resultado.donante?.email && resultado.donante?.email_opt_in && (
              <div className="mt-4 pt-4 border-t border-green-200">
                <p className="text-xs text-green-700 mb-3">
                  El donante tiene email activado. Podés simular una donación ahora para que se programe la notificación automática.
                </p>
                <button
                  onClick={enviarEmailPrueba}
                  disabled={emailLoading}
                  className="flex items-center gap-2 px-4 py-2 bg-green-700 text-white text-xs font-medium rounded-lg hover:bg-green-800 disabled:opacity-50 transition"
                >
                  {emailLoading ? <><Spinner /> Procesando...</> : <>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                    Registrar donación y programar email
                  </>}
                </button>

                {/* Botón para forzar envío inmediato — solo para demo */}
                  <div className="mt-3 pt-3 border-t border-green-200">
                    <p className="text-xs text-green-700 mb-2">
                      ¿Querés ver el email ahora sin esperar el scheduler?
                    </p>
                    <button
                      onClick={async () => {
                        const token = localStorage.getItem('token');
                        const res = await fetch(
                          `${process.env.NEXT_PUBLIC_API_URL}/api/notificaciones/enviar-ahora`,
                          { method: 'POST', headers: { Authorization: `Bearer ${token}` } }
                        );
                        const data = await res.json();
                        alert(data.mensaje || data.error);
                      }}
                      className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 transition"
                    >
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                      </svg>
                      Enviar emails ahora (demo)
                    </button>
                  </div>

                {emailResult && (
                  <p className={`mt-2 text-xs font-medium ${emailResult.ok ? 'text-green-700' : 'text-red-600'}`}>
                    {emailResult.ok ? '✓ ' : '✗ '}{emailResult.mensaje}
                  </p>
                )}
              </div>
            )}

            {resultado.ok && resultado.donante?.email && !resultado.donante?.email_opt_in && (
              <p className="text-xs mt-2 text-green-600">
                El donante no activó notificaciones por email. Para probar el envío, registralo con "Acepta email" marcado.
              </p>
            )}

            {resultado.ok && !resultado.donante?.email && (
              <p className="text-xs mt-2 text-green-600">
                Para probar el envío de email, registrá un donante con email y la opción de notificación activada.
              </p>
            )}
          </div>
        )}

      </main>
    </div>
  )
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/>
    </svg>
  )
}
