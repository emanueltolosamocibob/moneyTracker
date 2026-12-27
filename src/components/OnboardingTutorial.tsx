import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/AuthContext'
import {
  IconBank,
  IconHome,
  IconPiggyBank,
  IconReceipt,
  IconSettings,
  IconTrendingUp,
  IconWallet,
  IconZap,
} from './icons'
import Modal from './Modal'

interface TutorialSection {
  heading: string
  body: string
}

interface TutorialStep {
  id: string
  route: string
  menuLabel: string
  title: string
  icon: ReactNode
  intro: string
  sections: TutorialSection[]
}

function buildSteps(isAlphaGroup: boolean, isAdmin: boolean): TutorialStep[] {
  if (isAlphaGroup) {
    return [
      {
        id: 'welcome',
        route: '/investments',
        menuLabel: 'Bienvenida',
        title: 'Bienvenido a AlphaGroup',
        icon: <IconTrendingUp size={20} />,
        intro:
          'Este recorrido rápido te muestra cada sección del menú para que le saques provecho desde el primer día. Solo aparece una vez, y podés volver a abrirlo cuando quieras desde Configuración.',
        sections: [
          {
            heading: 'Menú lateral',
            body: 'Tenés acceso directo a Inversiones, Préstamos, Objetivos y Configuración. En celular el menú se despliega tocando el título arriba.',
          },
          {
            heading: 'Atajos útiles',
            body: 'En las tablas y tarjetas de Inversiones, hacé doble click para abrir el análisis del símbolo o editar un movimiento.',
          },
        ],
      },
      {
        id: 'investments-portfolio',
        route: '/investments',
        menuLabel: 'Inversiones',
        title: 'Inversiones: Cartera y Movimientos',
        icon: <IconTrendingUp size={20} />,
        intro: 'Llevá el registro ordenado de tus compras y ventas tanto en pesos (ByMA / CEDEARs) como en dólares.',
        sections: [
          {
            heading: 'Agregar compra y Cartera actual',
            body: 'Cargá cada compra eligiendo moneda (ARS/USD) y buscando el símbolo. Las tarjetas resumen tu tenencia y precio promedio; con "Vender" descontás lotes automáticamente en orden FIFO. Con doble click en una tarjeta abrís el análisis técnico del símbolo (gap de apertura, volumen relativo RVOL a la misma hora y últimas 10 ruedas).',
          },
          {
            heading: 'Tabla de Movimientos',
            body: 'Muestra tus posiciones abiertas y operaciones cerradas con su ganancia en % y monto. Podés filtrar por período (30, 60, 90, 120 días, 1 año o Personalizado) y hacer doble click en cualquier fila para editarla.',
          },
        ],
      },
      {
        id: 'investments-signals',
        route: '/investments',
        menuLabel: 'Inversiones',
        title: 'Alertas, Candidatos de rebote y SPY',
        icon: <IconTrendingUp size={20} />,
        intro: 'Debajo de Movimientos encontrás el seguimiento en tiempo real de las señales y oportunidades del mercado.',
        sections: [
          {
            heading: 'Alertas de Telegram',
            body: 'Lista cada alerta de compra con ganancia estimada, stop loss, "% desde la alerta" (en alertas cerradas mide desde la apertura hasta el cierre), variación del día, días abierta y estado. Podés filtrar por período o estado y exportar a PDF. Tocando el símbolo abrís el papel y su CEDEAR en TradingView; con doble click en la fila abrís el análisis del símbolo.',
          },
          {
            heading: 'Candidatos de rebote',
            body: 'Detecta automáticamente papeles de alertas recientes y los más operados de ByMA que acumulan 2 o más ruedas bajistas seguidas sin estar en picada, mostrando cómo se comportó ese mismo patrón en el último año. También podés hacer doble click en cualquier fila para analizar el símbolo.',
          },
          {
            heading: 'Benchmark SPY',
            body: 'Muestra el rendimiento acumulado del S&P 500 en lo que va del año calendario como referencia rápida.',
          },
        ],
      },
      {
        id: 'loans',
        route: '/loans',
        menuLabel: 'Préstamos',
        title: 'Préstamos en ARS y UVA',
        icon: <IconBank size={20} />,
        intro: 'Seguí tus préstamos activos, cuotas pagas y saldo pendiente desde un solo lugar.',
        sections: [
          {
            heading: 'Alta de préstamos',
            body: 'Cargá el banco (podés crearlo en el momento o desde Configuración), elegí moneda ARS o UVA, monto solicitado, monto a devolver y cantidad de cuotas.',
          },
          {
            heading: 'Registro de cuotas y conversión UVA',
            body: 'Al registrar el pago de una cuota en UVA, el sistema consulta automáticamente el valor oficial de la UVA de esa fecha y calcula su equivalente en pesos.',
          },
        ],
      },
      {
        id: 'goals',
        route: '/goals',
        menuLabel: 'Objetivos',
        title: 'Objetivos de ahorro',
        icon: <IconPiggyBank size={20} />,
        intro: 'Definí metas financieras con fecha objetivo y medí tu avance aporte a aporte.',
        sections: [
          {
            heading: 'Objetivo activo',
            body: 'Creá tantos objetivos como necesites y marcá con la estrella el prioritario para destacarlo primero.',
          },
          {
            heading: 'Aportes parciales',
            body: 'Registrá cada aporte con su fecha y monto para ver el porcentaje completado y cuánto falta para llegar a la meta.',
          },
        ],
      },
      {
        id: 'settings',
        route: '/settings',
        menuLabel: 'Configuración',
        title: 'Configuración: Bancos y Suscripción',
        icon: <IconSettings size={20} />,
        intro: 'Desde acá administrás tus bancos y tu suscripción mensual en Mercado Pago.',
        sections: [
          {
            heading: 'Bancos',
            body: 'Agregá, editá o eliminá los bancos que después seleccionás al cargar préstamos.',
          },
          {
            heading: 'Cuenta y Suscripción',
            body: 'Revisá el estado de tu suscripción, la fecha de próximo cobro, actualizá el estado o cancelá la renovación automática cuando quieras. También podés volver a abrir este tutorial en cualquier momento.',
          },
        ],
      },
    ]
  }

  return [
    {
      id: 'dashboard',
      route: '/',
      menuLabel: 'Inicio',
      title: 'Inicio: Resumen general',
      icon: <IconHome size={20} />,
      intro: 'Un vistazo rápido de tu mes: gastos por categoría, presupuestos activos y ganancias realizadas de inversiones.',
      sections: [
        {
          heading: 'Distribución mensual',
          body: 'Visualizá cuánto gastaste en cada categoría y comparalo contra tus presupuestos del período.',
        },
      ],
    },
    {
      id: 'transactions',
      route: '/transactions',
      menuLabel: 'Transacciones',
      title: 'Transacciones y sincronización',
      icon: <IconReceipt size={20} />,
      intro: 'Registrá egresos e ingresos a mano o traelos automáticamente desde los avisos bancarios de Gmail.',
      sections: [
        {
          heading: 'Carga manual y edición',
          body: 'Filtrá por mes, categoría o texto, y editá cualquier fila en el momento.',
        },
        {
          heading: 'Escaneo de Gmail',
          body: 'El botón "Traer de Gmail" lee comprobantes bancarios nuevos y los categoriza automáticamente.',
        },
      ],
    },
    {
      id: 'budgets',
      route: '/budgets',
      menuLabel: 'Presupuestos',
      title: 'Presupuestos por período',
      icon: <IconWallet size={20} />,
      intro: 'Definí topes de gasto por categoría en períodos mensuales (con renovación automática) o personalizados.',
      sections: [
        {
          heading: 'Seguimiento e historial',
          body: 'Cada categoría se actualiza automáticamente contra tus transacciones del período.',
        },
      ],
    },
    {
      id: 'investments',
      route: '/investments',
      menuLabel: 'Inversiones',
      title: 'Inversiones, análisis y alertas',
      icon: <IconTrendingUp size={20} />,
      intro: 'Gestioná tu cartera en ARS/USD, movimientos filtrables por período y análisis técnico por doble click.',
      sections: [
        {
          heading: 'Cartera y Movimientos',
          body: 'Cargá compras, registrá ventas FIFO, filtrá Movimientos por período y abrí el análisis intradiario de cualquier símbolo con doble click.',
        },
        ...(isAdmin
          ? [
              {
                heading: 'Alertas de Telegram, Rebote y SPY',
                body: 'Sincronizá alertas del canal, filtralas por 30/60/90/120 días, 1 año o Personalizado, revisá Candidatos de rebote con noticias vía Gemini y compará contra el SPY.',
              },
            ]
          : []),
      ],
    },
    {
      id: 'loans',
      route: '/loans',
      menuLabel: 'Préstamos',
      title: 'Préstamos en ARS y UVA',
      icon: <IconBank size={20} />,
      intro: 'Controlá tus préstamos y cuotas pagas; en UVA convierte cada cuota automáticamente al valor oficial del día.',
      sections: [
        {
          heading: 'Vínculo con transacciones',
          body: 'Cada cuota registrada genera su correspondiente egreso en Transacciones.',
        },
      ],
    },
    {
      id: 'goals',
      route: '/goals',
      menuLabel: 'Objetivos',
      title: 'Objetivos de ahorro',
      icon: <IconPiggyBank size={20} />,
      intro: 'Armá metas con fecha objetivo, destacá tu objetivo activo y registrá aportes parciales.',
      sections: [
        {
          heading: 'Progreso',
          body: 'Mirá el porcentaje alcanzado y el detalle histórico de aportes de cada meta.',
        },
      ],
    },
    {
      id: 'bills',
      route: '/bills',
      menuLabel: 'Pagos',
      title: 'Pagos de servicios e impuestos',
      icon: <IconZap size={20} />,
      intro: 'Checklist mensual agrupado por propiedad con los links directos donde pagás cada servicio o impuesto.',
      sections: [
        {
          heading: 'Control mensual',
          body: 'Marcá cada cuenta como pagada mes a mes y editá cualquier servicio con doble click.',
        },
      ],
    },
    {
      id: 'settings',
      route: '/settings',
      menuLabel: 'Configuración',
      title: 'Configuración',
      icon: <IconSettings size={20} />,
      intro: 'Administrá tus categorías e íconos, fuentes de ingreso, bancos y opciones de cuenta.',
      sections: [
        {
          heading: 'Vista previa y tutorial',
          body: isAdmin
            ? 'Desde tu cuenta admin podés previsualizar exactamente cómo ven la app los clientes de AlphaGroup y volver a abrir este tutorial cuando quieras.'
            : 'Podés volver a abrir este tutorial en cualquier momento desde Configuración.',
        },
      ],
    },
  ]
}

export default function OnboardingTutorial() {
  const { role, tutorialOpen, completeTutorial } = useAuth()
  const navigate = useNavigate()
  const [stepIndex, setStepIndex] = useState(0)

  const isAlphaGroup = role === 'alpha_group'
  const isAdmin = role === 'admin'
  const steps = useMemo(() => buildSteps(isAlphaGroup, isAdmin), [isAlphaGroup, isAdmin])

  useEffect(() => {
    if (tutorialOpen) setStepIndex(0)
  }, [tutorialOpen, isAlphaGroup])

  const step = steps[Math.min(stepIndex, steps.length - 1)]

  useEffect(() => {
    if (!tutorialOpen || !step) return
    navigate(step.route)
  }, [tutorialOpen, step, navigate])

  if (!tutorialOpen || !step) return null

  const isFirst = stepIndex === 0
  const isLast = stepIndex === steps.length - 1
  const progressPct = ((stepIndex + 1) / steps.length) * 100

  async function handleFinish() {
    await completeTutorial()
    navigate(isAlphaGroup ? '/investments' : '/')
  }

  return (
    <Modal scroll>
      <div className="tutorial-header">
        <span className="tutorial-step-badge">
          {step.icon}
          <span>{step.menuLabel}</span>
        </span>
        <span className="tg-muted">
          Paso {stepIndex + 1} de {steps.length}
        </span>
      </div>

      <div className="tutorial-progress" aria-hidden="true">
        <div className="tutorial-progress-bar" style={{ width: `${progressPct}%` }} />
      </div>

      <h3>{step.title}</h3>
      <p className="tutorial-intro">{step.intro}</p>

      <div className="tutorial-sections">
        {step.sections.map((section) => (
          <div key={section.heading} className="tutorial-section-item">
            <strong>{section.heading}</strong>
            <p>{section.body}</p>
          </div>
        ))}
      </div>

      <div className="modal-actions tutorial-actions">
        <button type="button" onClick={handleFinish}>
          Omitir
        </button>
        <div className="tutorial-nav-buttons">
          {!isFirst && (
            <button type="button" onClick={() => setStepIndex((i) => Math.max(0, i - 1))}>
              Anterior
            </button>
          )}
          {isLast ? (
            <button type="button" className="primary" onClick={handleFinish}>
              Finalizar
            </button>
          ) : (
            <button type="button" className="primary" onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}>
              Siguiente
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
