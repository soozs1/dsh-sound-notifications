# DSH Sound Notifications

[English](README.md) | [简体中文](README.zh.md) | **Español** | [Русский](README.ru.md)

[![CI](https://github.com/soozs1/dsh-sound-notifications/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/soozs1/dsh-sound-notifications/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Un plugin web de [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) (DSH) que reproduce sonidos sintetizados cuando el agente necesita tu atención o termina su trabajo y, en Windows, muestra notificaciones nativas (toasts) y un contador de chats sin leer sobre los **iconos propios** de DSH en la bandeja del sistema y en la barra de tareas.

El módulo funciona con **DSH 0.4.0-rc.1** (línea `0.4.x`). Es un port moderno y una extensión de [AlonDan/dsh-notifications](https://github.com/AlonDan/dsh-notifications) v0.0.5.

![La tarjeta de notificaciones de sonido en DSH](assets/screenshot.png)

## Características

- **Seis eventos de notificación**, cada uno con su interruptor y selector de sonido: pregunta del agente, solicitud de aprobación, tarea completada, trabajo en segundo plano terminado, subagente terminado y error o fallo.
- **20 sonidos integrados**, sintetizados en el navegador con WebAudio: sin archivos de audio ni peticiones de red.
- **Interruptor general y volumen general**, más un botón de escucha en cada fila (silencioso si el interruptor general o la fila están apagados).
- **Guardado automático con respuesta real**: los controles reaccionan al instante, las escrituras se encolan y agrupan, los valores aceptados vuelven del Host y una escritura rechazada o fallida revierte el control y muestra un error en línea en lugar de ocultarlo.
- **Notificaciones Toast de Windows** con un mensaje breve localizado y el título de la sesión, mostradas como verdaderos toasts WinRT bajo la identidad registrada de **DeepSeek Harness** (`com.deepseek.dsh`).
- **Contador de chats sin leer sobre los iconos originales de DSH**: en Windows el plugin dibuja una pequeña insignia roja con el número sobre el icono de bandeja **existente** de DeepSeek Harness y coloca una insignia compacta como superposición en la esquina del botón de DeepSeek Harness en la barra de tareas; no se crea un segundo icono de bandeja.
- **Conteo de subagentes configurable**: la insignia de no leídos ignora por defecto los chats de subagentes; el interruptor **Contar chats de subagentes** de la tarjeta (`countSubagents`) permite incluirlos.
- **Los sonidos siguen funcionando con la interfaz de ajustes cerrada**: el motor de observación se ejecuta a nivel del plugin.
- **Interfaz localizada**: English, 简体中文, Español y Русский para la tarjeta, las ayudas y los textos de los toasts.
- **Metadatos para el gestor de plugins de DSH**: título y descripción localizados (`locale/*.json`) e icono original autocontenido (`icon.svg`).

### Vista previa de la integración con Windows

| Toast nativo de Windows | Icono original de bandeja de DSH con insignia |
|---|---|
| ![Toast WinRT de DeepSeek Harness](assets/windows-toast.png) | ![Icono ballena original de DSH con insignia roja](assets/tray-badge.png) |

## Dónde encontrarlo en DSH

1. Abre **Plugins** en la barra lateral.
2. Selecciona el paquete **sound-notifications** (`dsh-sound-notifications`).
3. Abre su pestaña de **Ajustes**: la tarjeta de notificaciones aparece siempre expandida.

El motor de observación y el puente nativo de Windows siguen funcionando aunque esa página esté cerrada.

## Requisitos

- **DeepSeek Harness 0.4.0-rc.1** (línea `0.4.x`; `engines.dsh` es `^0.4.0-rc.1`) con el cliente web.
- Un perfil que incluya el paquete web y su servicio de formularios de configuración (`configForms`).
- **Windows 10/11** para los toasts nativos, la insignia de la bandeja y la superposición de la barra de tareas. Usan Windows PowerShell integrado: WinForms para la bandeja/barra de tareas y WinRT para los toasts; no se descarga ningún binario, servicio o módulo adicional.
- En hosts que no son Windows funciona todo salvo la integración nativa: sonidos, ajustes, tarjeta y, cuando el perfil ofrece los servicios, notificaciones de trabajos. El puente de Windows no se monta allí.

> Versiones antiguas de DSH: los usuarios de 0.1.7 deben quedarse con el plugin 0.0.5. Las versiones 0.1.0–0.4.1 apuntan a la línea de API DSH 0.4.

## Instalación

```bash
# Desde el archivo comprimido de la release (recomendado):
dsh plugin --profile web add ./dsh-sound-notifications-0.4.1.tgz

# Desde una copia local de este repositorio (ejecutar dentro de la carpeta):
dsh plugin --profile web add .
```

Sustituye `web` por el nombre de tu perfil si es otro. Reinicia DSH (o recarga el cliente) después de añadir el plugin.

También puedes instalar la carpeta del paquete desde **Plugins → Añadir plugin** cuando trabajes con una copia local.

### Instalar desde Git y actualizar mediante el índice de DSH Plugin Market

El repositorio incluye la salida compilada `lib/`, por lo que puede instalarse directamente desde GitHub en un commit fijado:

```bash
dsh plugin --profile web add "git+https://github.com/soozs1/dsh-sound-notifications.git#<commit-completo-de-40-caracteres>"
```

DSH solo marca una copia Git como actualizable cuando la dependencia del perfil está fijada a un commit completo de 40 caracteres. Para comprobar actualizaciones manualmente desde **Plugins → Discover**, añade esta URL de índice de plugins como fuente de índice:

```text
https://raw.githubusercontent.com/soozs1/dsh-sound-notifications/main/index.json
```

La URL del repositorio `git+https://github.com/soozs1/dsh-sound-notifications.git` también sirve como fuente de índice Git (DSH lee `index.json` en la raíz del repositorio). El índice lista las versiones publicadas con sus fuentes Git fijadas por commit. Cuando aparece una versión más nueva, Discover marca la copia Git instalada como actualizable y ofrece la acción estándar Update; la actualización del índice sigue el comportamiento normal de caché/refresco de Discover. El plugin no incluye un comprobador de actualizaciones propio.

### Actualización

```bash
dsh plugin --profile <name> update dsh-sound-notifications
```

El espacio de nombres de ajustes es `notifications` desde 0.0.4, así que actualizar desde 0.0.4 o posterior conserva los valores guardados. Actualizar desde 0.0.3 o anterior los restablece (el espacio antiguo era `dsh-notifications`); esta versión no migra esa clave anterior a 0.4.

### Desinstalación

```bash
dsh plugin --profile <name> remove dsh-sound-notifications
```

## Eventos y valores por defecto

| Evento | Cuándo se activa | Sonido por defecto | Activado por defecto |
|---|---|---|---|
| Pregunta realizada (Question asked) | El agente hace una pregunta que bloquea la sesión (incluida la revisión de planes y cualquier tipo futuro de interacción pendiente distinto de aprobación) | chime | sí |
| Aprobación solicitada (Approval requested) | Una llamada a herramienta espera tu aprobación | pulse | sí |
| Tarea completada (Task complete) | El turno actual terminó sin error de ejecución | complete | sí |
| Trabajo en segundo plano terminado (Background job finished) | Un trabajo visible se completó correctamente o se detuvo (killed) | sparkle | sí |
| Subagente terminado (Subagent finished) | Un subagente de la sesión actual dejó de ejecutarse | soft-ping | no |
| Error o fallo (Error or failure) | El turno terminó con error, un trabajo falló o un trabajo se completó con código de salida distinto de cero | alert | sí |

Solo las sesiones mostradas en la **vista principal** reproducen sonidos/toasts. Una finalización ocurrida mientras miras otra sesión (o mientras el padre de un subagente está oculto) no se reproduce después al volver.

## Integración nativa con Windows

La mitad del navegador envía pequeñas actualizaciones JSON del mismo origen a la ruta del Host:

```text
POST /dsh-sound-notifications/notify
```

La ruta solo se monta en un Host Windows y aplica estas condiciones:

- al menos un **peer propietario** autenticado y activo (la ruta usa `auth: 'required'` y luego comprueba `peer.principal.kind === 'owner'`);
- `Origin` del mismo origen (cuando el navegador lo envía);
- `Content-Type: application/json`;
- límite de 16 KB para el cuerpo y validación estricta del contenido (`kind: 'count' | 'toast'`, contador acotado, texto saneado).

El puente del Host (`WindowsDesktopBridge`) valida el contenido y envía una línea a `native/windows-notifier.ps1`:

```text
COUNT|<unread>|<localized tooltip>
TOAST|<localized title>|<localized body>
```

Qué hace el ayudante nativo:

- **Toasts**: cada línea `TOAST` lanza `native/windows-toast.ps1`, que construye un `ToastNotification` WinRT (`ToastText02`) y lo muestra mediante `ToastNotificationManager` con `com.deepseek.dsh` (con AppID descubierto del menú Inicio como alternativa y Explorer como último recurso). El título y el cuerpo viajan en UTF-8 codificado en base64 para que Windows PowerShell 5.1 no estropee el ruso o el chino. Los toasts respetan el interruptor general y el de cada evento.
- **Icono original de bandeja**: el ayudante **no crea ningún icono de bandeja propio**. Encuentra la ventana anfitriona del icono de bandeja de Electron de DeepSeek Harness (`Electron_NotifyIconHostWindow`), localiza el id existente con `Shell_NotifyIconGetRect` (actualmente `uID = 3`) y modifica ese icono en su sitio mediante `Shell_NotifyIcon(NIM_MODIFY)` usando la ballena original de `resources/icon.png` con una insignia roja de 17 px (borde blanco, sombra suave). Restaura el icono original `resources/tray.ico` y la ayuda `DeepSeek Harness` al volver a 0 o al descargar el plugin, y reafirma la insignia cada ~3 segundos mientras haya pendientes por si Electron vuelve a etiquetar la bandeja. La composición usa `icon.png` porque `Icon.ToBitmap()` de GDI+ produce ruido con los fotogramas PNG comprimidos de `tray.ico`.
- **Superposición en la barra de tareas**: una insignia roja compacta con el número sobre un lienzo transparente de 32 px se aplica a la ventana principal de DeepSeek Harness con `ITaskbarList3.SetOverlayIcon`, y la ayuda localizada de no leídos se usa como tooltip de la miniatura. La ballena original sigue visible alrededor.
- **Contador de no leídos**: se calcula en el cliente a partir de la tabla de estado del Host: una sesión cuenta cuando `completionUnread` es verdadero (finalización/fallo sin leer) o tiene una interacción pendiente (pregunta/aprobación). Los chats de subagentes (`origin === 'subagent'`) se **excluyen por defecto**; activa **Contar chats de subagentes** (`countSubagents`) en la tarjeta para incluirlos. El contador se recalcula al instante cuando cambia el interruptor o cuando las filas de subagentes aparecen/desaparecen del catálogo de sesiones. Se muestra como `1`…`99+`; cuando todo está leído o resuelto la insignia desaparece y el icono/ayuda de bandeja vuelven a ser los originales. La insignia es independiente de los interruptores de silencio; los toasts y sonidos respetan `master` y `<event>On`.
- **Ciclo de vida**: el ayudante arranca con el plugin del Host, termina al cerrarse stdin (descarga del plugin/cierre del Host), se reinicia de forma perezosa tras un fallo y restaura el icono de bandeja al salir normalmente. Si PowerShell falta o el ayudante falla, los sonidos y ajustes nunca se rompen: la ruta responde `native: false`.

### Compatibilidad y futuras actualizaciones de DSH

- Solo se usan observables documentados del cliente: `ctx.sessions.list`, `ctx.uiSession.pendingInteractions` y, opcionalmente, `ctx.uiSession.sessionStatus` y `ctx.jobs`.
- Las fuentes opcionales se conectan mediante `ctx.inject([...])`; si un perfil o una versión futura elimina la tabla de estado o el servicio de trabajos, el plugin sigue cargando y conserva el resto de notificaciones. Los sonidos de trabajos desaparecen con el servicio; la clasificación de errores degrada a la marca de error de la sesión abierta.
- `engines.dsh: "^0.4.0-rc.1"` fija un límite probado explícito en vez de fingir compatibilidad con `"*"`. `@deepseek-ai/schemastery` está fijado como dependencia directa (`~3.21.0`) para que una copia local antigua no rompa la activación del Host.
- La tarjeta se renderiza desde la instantánea de `configForms` y solo superpone el campo que se está editando; los valores aceptados vuelven a la instantánea para que el estado oculto no diverja del Host.
- El estilo usa solo tokens `--dsw-alias-*` que informa el servicio de tema en ejecución; renombrar un token empeora el aspecto, nunca rompe el renderizado.
- La integración nativa está aislada en el puente del Host y el ayudante de PowerShell; no requiere parchear el shell de Electron ni lee archivos o DOM de otros plugins.

## Notas y limitaciones

- Los eventos se siguen para la **sesión actual de la vista principal** (fin de turno, trabajos y subagentes).
- Los navegadores bloquean el audio hasta la primera interacción del usuario. El plugin crea/reanuda el AudioContext en el primer gesto de puntero, tecla o toque, así que los sonidos posteriores suenan con normalidad; lo anterior queda en silencio por política del navegador.
- Todos los sonidos se sintetizan localmente con WebAudio; la única petición de red es la actualización local al mismo origen de la ruta del Host descrita arriba. Nada sale de la máquina.
- El sonido de error se basa en el resultado de finalización informado por el Host (`completionFailed`) y en `lastAgentError` de la sesión abierta. Un turno fallido con exactamente el mismo texto de error mientras la sesión está visible puede clasificarse como finalización normal en ventanas de tiempo raras: la tabla de estado del Host oculta el estado sin leer de la sesión visible. Cuando no estás mirando la sesión, `completionFailed` es la fuente autoritativa para errores idénticos repetidos.
- Hay que permitir las notificaciones de Windows para **DeepSeek Harness**; Asistente de concentración / No molestar puede ocultar el banner pero el toast sigue en el Centro de notificaciones. Las funciones nativas son solo para Windows.
- Si el ayudante se mata bruscamente mientras hay elementos sin leer, el icono compuesto de bandeja puede permanecer hasta que el plugin se reinicie o se envíe un contador 0. La descarga/cierre normal del plugin restaura el icono original.
- `@deepseek-ai/schemastery` se distribuye como dependencia directa; la mitad Host no tiene otras importaciones en tiempo de ejecución.

## Desarrollo

```bash
npm ci                 # o npm install
npm run typecheck
npm run build          # tsdown (Host + cliente) y luego tsc --emitDeclarationOnly -> lib/
npm test               # smoke de Host + smoke de cliente + lógica + puente de escritorio
npm pack --dry-run     # revisar la lista de archivos publicados
```

Estructura del repositorio:

- `src/index.ts` — mitad Host: esquema `Config` volátil y montaje opcional del puente de Windows.
- `src/host/desktop.ts` — ruta de notificación solo para propietario, validación y ciclo de vida del ayudante.
- `src/client/` — tarjeta (`NotificationsCard.tsx`), motor de observación (`controller.ts`), audio, diccionarios, reportero de escritorio y ruta de escritura de ajustes.
- `native/windows-notifier.ps1`, `native/windows-toast.ps1` — insignia de bandeja/barra de tareas y toasts WinRT.
- `locale/*.json`, `icon.svg` — metadatos del gestor de plugins en inglés, chino, español y ruso.
- `scripts/` — pruebas contra el bundle compilado: `smoke-host.mjs`, `smoke-client.mjs`, `logic-test.mjs`, `desktop-test.mjs`, `run-tests.mjs`.

Las pruebas lógicas usan fuentes falsas de DSH 0.4 (catálogo de sesiones con `retainedBy.mainView`, interacciones pendientes, tabla de estado, listas de trabajos, WebAudio y `fetch` para el reportero) y cubren los seis eventos, la regresión de la marca de error, fallos repetidos con el mismo mensaje, reproducción de subagentes idos, códigos de salida de trabajos, trabajos huérfanos duplicados, silencio/volumen, coalescencia/reversión de escrituras, ids de sonido desconocidos, render SSR, cargas útiles localizadas de toast/insignia y transiciones del contador. La prueba de escritorio cubre el puente del Host sin lanzar PowerShell: admisión, protocolo de líneas, reinicio y limpieza del ayudante.

Las contribuciones son bienvenidas: abre un issue o pull request en [soozs1/dsh-sound-notifications](https://github.com/soozs1/dsh-sound-notifications).

## Registro de cambios

### 0.4.1 — compilación instalable desde Git e índice de DSH Plugin Market

- Se ha incluido la salida compilada `lib/` en el repositorio para instalar el plugin directamente desde GitHub en un commit fijado (`git+https://github.com/soozs1/dsh-sound-notifications.git#<sha-de-40-caracteres>`).
- Se ha añadido `index.json` en la raíz (DSH Plugin Market format 1) con la versión 0.4.1 y su fuente Git fijada por commit; añade `https://raw.githubusercontent.com/soozs1/dsh-sound-notifications/main/index.json` (o la URL del repositorio) como índice en **Plugins → Discover** para recibir avisos manuales de actualización y la acción estándar Update.
- No cambia el comportamiento en tiempo de ejecución; se mantienen todas las correcciones de 0.4.0 (incluido `countSubagents`, por defecto `false`).

### 0.4.0 — conteo opcional de subagentes en la insignia de no leídos

- Nueva opción `countSubagents` (booleana, por defecto `false`): los chats de subagentes ya no se cuentan por defecto como chats sin leer en la insignia de bandeja/barra de tareas; el nuevo interruptor **Contar chats de subagentes** de la tarjeta permite incluirlos. El contador reacciona al instante al interruptor y a la aparición/desaparición de filas de subagentes en el catálogo de sesiones.
- Se conservan los ajustes existentes (el campo nuevo vale false al actualizar). Textos localizados nuevos en English, 简体中文, Español y Русский; el esquema del Host tiene ahora 15 campos volátiles.

### 0.3.0 — acabado de la release

- Añadidos textos en español para tarjeta, ayudas y toasts (diccionario `es` junto a `en`, `zh`, `ru`).
- Añadidos metadatos del gestor de plugins de DSH: `icon.svg`, `locale/*.json` localizados y exportaciones `./locale/*.json` / `./icon`.
- Documentación multilingüe (English, 简体中文, Español, Русский), flujo CI, metadatos del repositorio y capturas.

### 0.2.1 — insignia sobre los iconos originales de DSH

- Ya no se crea un icono de bandeja aparte: la insignia de no leídos se compone sobre la ballena original (`resources/icon.png`) y se aplica en sitio al icono de bandeja de Electron de DSH mediante `Shell_NotifyIcon(NIM_MODIFY)`; el icono y la ayuda originales se restauran a 0 y al descargar, con reafirmación periódica mientras haya no leídos.
- Insignia más pequeña y limpia: círculo rojo de 17 px con aro blanco y sombra suave en la esquina inferior derecha de la ballena; se usa `icon.png` porque GDI+ corrompe los fotogramas PNG de `tray.ico`.
- La superposición de la barra de tareas usa el mismo estilo compacto sobre lienzo transparente; la ayuda empieza por `DeepSeek Harness — …`.

### 0.2.0 — notificaciones Windows e insignia de no leídos

- Toasts nativos WinRT con texto localizado y título de sesión; al pulsar un toast se activa la app registrada DeepSeek Harness.
- Insignia de chats sin leer: sesiones con finalización/fallo no leídos o pregunta/aprobación pendiente (`completionUnread || pendingInteraction`), mostrada como `1`…`99+` con ayuda localizada y vuelta automática a 0 cuando todo se lee o resuelve.
- Puente Host `POST /dsh-sound-notifications/notify`: autenticación de propietario, comprobación de principal, mismo origen/JSON/16 KB, validación estricta, ayudante PowerShell persistente con reinicio perezoso, salida limpia al cerrar stdin y `native: false` seguro.
- Reportero de cliente con contadores agrupados y toasts de eventos; los fallos nativos se ignoran sin afectar a sonidos/ajustes. El contador es independiente del silencio; los toasts siguen `master` y `<event>On`.

### 0.1.0 — port a DSH 0.4 y correcciones

- Portado a DSH 0.4.0-rc.1 (`engines.dsh: ^0.4.0-rc.1`, `configForms` con id `notifications`, `sessions.list`, `uiSession.pendingInteractions`, `uiSession:sessionStatus` y `ctx.jobs` opcionales, `@deepseek-ai/schemastery ~3.21.0`).
- Trabajos en segundo plano desde `ctx.jobs.watchRows`: completed→sparkle, killed→sparkle, failed o salida distinta de cero→alert.
- Errores de turno: el error visible antes de que cambie el bit running ya no se pierde; fallos repetidos con el mismo mensaje se reconocen mediante `completionFailed`; la fuente de estado es opcional.
- Subagentes: base y limpieza por padre; una finalización mientras el padre está oculto no se reproduce al volver y el estado no crece sin límite.
- Tarjeta optimista desde la instantánea del Host con borradores por campo, reversión y error en línea ante rechazo/fallo; se omiten escrituras sin cambio y se agrupan commits duplicados.
- Audio desbloqueado al primer gesto, captura de contextos no soportados/rechazados, liberación del grafo en `ended`, cierre del AudioContext al descargar e ignorado seguro de ids desconocidos.
- Localización (zh/en/ru), ARIA localizada, controles realmente deshabilitados con el interruptor general apagado, tipos emitidos tras tsdown, pruebas en `npm test`, `package-lock.json` incluido.

### Versiones anteriores

- **0.0.5** — corrige la activación en DSH 0.1.7-rc.2 declarando `@deepseek-ai/schemastery` como dependencia directa.
- **0.0.4** — port al modelo de ajustes de DSH 0.1.7 (`configForms`, Config volátil); obsoleto frente a 0.0.5.
- **0.0.3** — port a la API de plugins de DSH 1.0.0; renombrado a `dsh-sound-notifications`.
- **0.0.1** — versión inicial.

## Créditos y licencia

Basado en [AlonDan/dsh-notifications](https://github.com/AlonDan/dsh-notifications) v0.0.5. Licencia MIT — consulta [LICENSE](LICENSE).
