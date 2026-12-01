# AutoGasto UI kit

La capa visual de AutoGasto/MoneyTracker, extraída para reusar en otro proyecto
React + Vite. Fondo con gradiente + grano, paneles translúcidos, esquinas casi
rectas (`--radius: 2px`), dark-only.

Es una **copia única**: no hay paquete ni dependencia entre los dos proyectos.
Una vez copiada, evoluciona por su cuenta.

## Ver el kit

```bash
npm install && npm run dev
```

`src/demo/App.tsx` es una vitrina con todos los componentes y clases. No es
parte de la librería — al copiar, esa carpeta se queda acá.

## Llevarlo al otro proyecto

1. Copiá **`src/ui/`** entero al proyecto destino (por ejemplo a `src/ui/`).
2. Importá la hoja de estilos una sola vez, en el entry point:

   ```ts
   import './ui/styles/ui.css'
   ```

3. Copiá los tres `<link>` de fuentes del `index.html` de acá. **Sin esto el
   look no es el mismo**: Space Grotesk es la tipografía de todo y Space Mono
   la de los números que tienen que alinearse.
4. Importá lo que necesites desde el barrel:

   ```tsx
   import { AppShell, DateField, Modal, Select, IconPlus } from './ui'
   ```

Dependencias: solo `react` y `react-dom`. Nada de router, Supabase, Tailwind ni
librerías de UI.

## Qué trae

### Componentes (`src/ui/components/`)

| Archivo | Qué es |
| --- | --- |
| `AppShell.tsx` | Layout de app: sidebar colapsable en desktop, barra desplegable en mobile. **Reescrito** para no depender del router ni del auth — ver abajo. |
| `Select.tsx` | Dropdown propio (no `<select>` nativo). Soporta ícono por opción, mini-form inline de "+ agregar" (`onCreate`) y botón de borrar por opción (`onDelete`). |
| `DateField.tsx` | Date picker propio (no `<input type="date">`). Muestra `d/m/aaaa`. |
| `Modal.tsx` | Overlay full-screen + panel de vidrio. Bloquea todos los clicks de atrás. |
| `icons.tsx` | ~52 íconos de línea SVG, todos con prop `size` (default 18) y `currentColor`. |

Los cuatro últimos están copiados **literalmente** del proyecto original.

### Estilos (`src/ui/styles/ui.css`)

Un solo archivo global, ~1400 líneas comentadas. Cubre: tokens, superficie con
gradiente, pantalla de auth, app shell, botones, inputs, formularios, select,
date picker, tablas con scroll interno, toolbar, paginación, modales, paneles,
icon picker, badges y el breakpoint mobile.

## Por qué estos componentes son a mano y no nativos

No es capricho: el popup de un `<select>` nativo lo dibuja el sistema operativo
y no se puede restylear para que matchee paneles translúcidos sobre un fondo con
gradiente. Con el date input pasó algo peor — iOS Safari pinta los segmentos
día/mes/año más anchos que su propio border-box en un formulario apilado y se
sale de pantalla; después de varias rondas de CSS la conclusión fue que es un
bug de WebKit, no un problema de sizing. Por eso los tres (Select, DateField,
Modal) reemplazan al control nativo en vez de estilarlo.

## AppShell: qué cambió respecto del original

El `Layout.tsx` original importaba `react-router-dom`, el `AuthContext` y el
cliente de Supabase. Acá esas tres cosas entran por props, así que el shell
sirve con cualquier router (o sin ninguno):

```tsx
<AppShell
  brand="Mi App"
  routeKey={location.pathname}   // opcional: cierra el menú mobile al navegar
  nav={
    <>
      <NavLink to="/" end className="nav-btn">
        <IconHome /> <span className="nav-label">Inicio</span>
      </NavLink>
      {/* ... */}
    </>
  }
  footer={
    <>
      <span className="nav-label">{user.email}</span>
      <button onClick={logout}><IconLogout /> <span className="nav-label">Salir</span></button>
    </>
  }
>
  <Outlet />
</AppShell>
```

El estado activo del link es la clase `active` sobre `.nav-btn` — el `NavLink`
de react-router ya la pone solo. El `<span className="nav-label">` no es
decorativo: es lo que se esconde cuando la sidebar está colapsada.

## Clases renombradas

En el original varias clases genéricas tenían nombre de dominio (`tx-`, `gmail-`,
`budget-`). Acá están renombradas. Si portás una pantalla desde MoneyTracker,
usá esta tabla:

| MoneyTracker | UI kit |
| --- | --- |
| `.tx-header` | `.page-header` |
| `.tx-section-heading` | `.section-heading` |
| `.gmail-scan-btn` | `.btn` |
| `.gmail-scan-btn.danger` | `.btn.danger` |
| `.tx-edit-btn` / `.tx-delete-btn` | `.icon-btn` |
| `.tx-form` | `.form-row` |
| `.tx-form-toggle` | `.form-toggle` |
| `.tx-field` | `.field` |
| `.tx-edit-form` / `.budget-form` | `.form-stack` |
| `.budget-form-hint` | `.form-stack-hint` |
| `.budget-checkbox-row` | `.checkbox-row` |
| `.amount-input` | `.mono-input` |
| `.tx-table-scroll` | `.table-scroll` |
| `.tx-table` | `.data-table` |
| `.tx-actions` | `.cell-actions` |
| `.tx-category-inner` | `.cell-inner` |
| `.tx-amount` | `.amount` |
| `.tx-amount-header` | `.amount-header` |
| `.tx-table-divider` | `.table-divider` |
| `.tx-controls` | `.toolbar` |
| `.tx-controls-right` | `.toolbar-right` |
| `.tx-month-nav` | `.toolbar-nav` |
| `.tx-counter` | `.counter` |
| `.tx-pagination*` | `.pagination*` |
| `.settings-panel` | `.panel` |
| `.settings-panel-header` | `.panel-header` |
| `.settings-grid` | `.two-column-grid` |
| `.review-dot` | `.dot-marker` |
| `.tg-badge` | `.badge` (con `.income` / `.warning` / `.danger`) |

Sin cambios: `.gradient-bg`, `.app-shell`, `.sidebar*`, `.nav-btn`, `.nav-label`,
`.app-content`, `.auth-screen`, `.auth-card`, `.select*`, `.date-field*`,
`.modal*`, `.type-toggle`, `.icon-picker*`, `.field-error`, `.empty-state`,
`.error`. `.google-btn` pasó a llamarse `.auth-btn` (no tiene nada de Google).

## Qué quedó afuera

Todo lo atado al dominio de AutoGasto: `.budget-*` (anillos de progreso),
`.loan-*` (tarjetas de préstamo), `.dashboard-*` (grilla de 4 cuadrantes y el
gráfico de torta), `.tg-*` (alertas de Telegram) y `.gmail-*`. También
`SymbolSearch.tsx` (autocomplete atado al endpoint de símbolos) y
`categoryIcons.tsx` (mapa nombre→ícono de categorías de gasto). Si alguno te
sirve, están en el repo original y se apoyan en estas mismas clases base.

## Cambios respecto del original

Dos deliberados, ambos para que el kit sea más sano que la fuente:

- **La receta de estilo de los inputs va una sola vez.** En MoneyTracker estaba
  copiada literal en tres contextos (`.tx-form input`, `.budget-form input`,
  `.tx-edit-form input`) y esa duplicación causó dos bugs de layout reales. Acá
  hay un solo bloque: `.input` suelto, o cualquier `<input>` adentro de un
  `.field` / `.form-row` / `.form-stack`.
- **El azul de marca y el gradiente son variables** (`--brand`), no valores
  hardcodeados. Es lo primero que vas a querer cambiar en otro proyecto.

## Quirks conocidos

Están comentados en el CSS, pero los que muerden:

- **Nunca pongas `display: flex` en un `<td>`.** Deja de comportarse como celda
  de tabla y descoloca la fila entera. Usá un `<span className="cell-inner">`
  adentro. Este error ya se cometió dos veces en el proyecto original.
- **`flex-basis` sigue el eje del contenedor.** Una regla ancha como
  `.form-row input { flex: 1 1 160px }` pensada para hermanos en fila, aplicada
  a un input adentro de un wrapper `flex-direction: column`, se reinterpreta
  como *alto* y estira el campo 160px para abajo. Por eso el sizing está
  scopeado a hijos directos (`.form-row > input`).
- **`.form-row` estira sus hijos a la altura del más alto** de su línea
  (`align-items: stretch`). Consecuencias: (a) un control adentro de un wrapper
  necesita `flex: 1` para llenar ese alto — por eso existen `.field input` y
  `.select { display: flex }`; (b) si mostrás un `.field-error`, ese campo crece
  y los controles sueltos de la misma línea se estiran con él. Si te molesta,
  metelos a todos en un `.field`.
- **iOS Safari ignora el estilado de scrollbars.** Dibuja su propia scrollbar
  overlay; no hay forma de tocarla desde CSS. En el resto de los browsers el
  recipe de `.table-scroll` (Firefox por `scrollbar-width`, WebKit/Blink por
  `::-webkit-scrollbar`) sí aplica.
- **`.app-shell` tiene `overflow: hidden`.** Cualquier contenido más ancho que
  el viewport tiene que scrollear adentro de su propio `.table-scroll`, o queda
  recortado sin manera de llegar a él.
- **Usá `100dvh`, no `100vh`.** Ya está en `.app-shell` y `.auth-screen`: con
  `100vh` a secas, en mobile asoma una franja negra del `body` debajo del
  gradiente cuando la barra del navegador se colapsa.
- **Todo lo translúcido asume que hay un `.gradient-bg` atrás.** Sobre un fondo
  plano, los bordes `rgba(255,255,255,.2)` casi no se ven.

## Verificado

Con `npm run dev` en Chrome: dropdown y calendario abren y posicionan bien, el
calendario no queda recortado, el modal bloquea el fondo, la tabla scrollea sola
sin desbordar la página, y en 375px la sidebar pasa a barra desplegable con el
formulario apilado. `npm run build` pasa el typecheck.
