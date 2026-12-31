# Gestión de Empresa - Ropa Corporativa

App Android para gestionar catálogo de productos, cotizaciones y facturación para empresa de ropa corporativa.

## Características

- 🔐 **Autenticación segura** con roles (Admin, Vendedor, Cliente)
- 📦 **Catálogo de productos** con fotos y características
- 📋 **Generación de cotizaciones** personalizadas
- 💳 **Sistema de facturación** automático
- 👥 **Gestión de clientes** y usuarios
- 📊 **Reportes y estadísticas**

## Estructura del Proyecto

```
/app
  /src
    /main
      /java/com/empresa
        /ui
          - LoginActivity
          - MenuPrincipalActivity
          - CatalogoActivity
          - CotizacionActivity
          - FacturaActivity
        /models
          - Usuario
          - Producto
          - Cotizacion
          - Factura
          - Cliente
        /adapters
          - ProductoAdapter
          - CotizacionAdapter
        /database
          - AppDatabase
          - DAO interfaces
        /services
          - AuthService
          - ProductoService
          - CotizacionService
      /res
        /layout
        /drawable
        /values
      AndroidManifest.xml
  build.gradle
```

## Tecnología

- **Lenguaje:** Kotlin/Java
- **Base de datos:** Room (SQLite local) + Firebase (opcional)
- **UI:** Material Design
- **Autenticación:** JWT o Firebase Auth

## Instalación

1. Clonar el repositorio
2. Abrir en Android Studio
3. Descargar dependencias: `./gradlew build`
4. Ejecutar en emulador o dispositivo físico

## Próximos pasos

- [ ] Crear estructura de proyecto base
- [ ] Implementar autenticación
- [ ] Crear catálogo de productos
- [ ] Sistema de cotizaciones
- [ ] Sistema de facturación
- [ ] Base de datos

## Nexus (app personal para el celular y el computador)

Para trabajar en el código (personas o agentes): `CLAUDE.md` tiene el mapa, las reglas y cómo probar. Todas las pruebas que no necesitan navegador corren con `bash herramientas/probar-todo.sh`.

En el computador, Nexus tiene un equipo de agentes que trabaja con el Claude de la persona: investigador, comprador, vigía, redactor, planificador, lector, archivero y, desde ahora, el **guionista** («hazme un plan de video sobre…») y el **vendedor** de RYS («prepárame una propuesta para una viña…»). Ninguno envía ni publica: dejan el borrador listo.

Antes se llamó RUTA y Nexo. Los nombres internos (`ruta` en la base del teléfono y en los respaldos) no se cambian, para no perder datos guardados.

En `docs/` hay una app web instalable, publicada con GitHub Pages: música y audiolibros con modo conducción, y notas con imágenes comentadas que se envían al calendario. No usa dependencias ni compilación.

- Los audios y las notas se guardan solo en el teléfono (IndexedDB); no hay servidor.
- Para probarla: `python3 -m http.server -d docs` y abrir `http://localhost:8000`.
- El asistente reconoce su nombre y las órdenes con Vosk dentro del celular (`docs/voz/`) y las interpreta con reglas propias (`docs/js/voice.js`); no usa servicios pagados.
- «Abre WhatsApp» (`docs/js/apps.js`) usa la lista de apps instaladas que entrega la app de Android desde la versión 1.1. En la web, o con la 1.0, abre las más conocidas por su enlace. La app que se abre al pedir YouTube se elige en Ajustes (`youtubeApp`).
- «Mi empresa» (`docs/js/empresa.js`) lee un archivo privado que la persona abre en su teléfono (`{app: 'ruta-empresa', nombre, fecha, mapa, empresas, cotizaciones}`). Ese archivo nunca va en el repositorio, y Nexus no modifica el sistema de origen.
- «Correos» (`docs/js/correo.js`) cuenta en voz alta los correos de la empresa, los catálogos que salieron y a qué empresas, y si alguien contestó. Los lee un programa de Google Apps Script que la persona instala una vez en su propia cuenta (`docs/js/correo-lector.js`), con permiso de solo lectura y una clave que Nexus crea en el equipo. El correo va directo de Gmail al equipo: nada pasa por este repositorio, y los que traen códigos o claves no salen de Gmail. La prueba está en `herramientas/correo`.
- «Clientes nuevos» (`docs/js/prospectos.js`) busca empresas cerca de lo recorrido, de un punto, en una comuna o en toda la zona, por rubro (`rubros.js`), nombre y tipo de contacto, dentro del teléfono. El directorio lo arma `herramientas/empresas/empresas.py` con datos públicos de Overture Maps y la persona lo abre como archivo: trae teléfonos y correos, así que no va en el repositorio. Nexus no envía cotizaciones: copia la solicitud y abre el proyecto que las prepara, cuya dirección viene en ese archivo.
- «Nexus» no está en el vocabulario del motor de voz: se reconoce por palabras que suenan igual (`SOUNDS` en `docs/js/voice.js`). Por eso también responde a «oye Nexo».
- Avisos (`avisos.js`), cuentas (`calculo.js`), búsqueda en lo guardado (`memoria.js`), rutinas (`rutinas.js`) y costumbres (`costumbres.js`) funcionan sin internet ni modelos de lenguaje. Las ideas vienen de OpenJarvis, Dicio, Home Assistant y Leon; el código es propio.
- Los avisos solo suenan con Nexus abierto. Si estaba cerrado, avisa al volver que llegó tarde.
- En el computador (ventana de 1000 px o más, con mouse) la misma página muestra otra versión (`oficina.js`, `escritorio.css`): menú a la izquierda, la oficina de RYS y una barra para escribirle a Nexus. Se instala como programa desde Chrome o Edge.
- «Mis equipos» (`enlace.js`, `enlace-datos.js`, `vincular.js`) comparte los datos entre celular y computador. Cada equipo deja su parte cifrada (AES-GCM) en un gist secreto de la cuenta de GitHub de la persona; la clave viaja solo en el código QR. Gana el cambio más nuevo. Al agregar un dato que deba compartirse, sumarlo en `collect` y `writeRows`. Prueba: `node herramientas/enlace/enlace.test.mjs`.
- `docs/js/lib/` trae qrcode-generator (MIT) y jsQR (Apache 2.0), sin cambios; se cargan solo al vincular.
- Al publicar un cambio hay que subir `VERSION` en `docs/sw.js`; si no, los celulares siguen usando la copia anterior.
- El repositorio y la página son públicos: los enlaces a informes privados se guardan en el teléfono, nunca en el código.
- Lo que se dice en Conducir para callar a Nexus y manejar las alarmas se prueba con `node --test herramientas/callar/callar.test.mjs`.
- Inicio y Conducir comparten `docs/js/horizonte.js`: el día es un camino, visto desde arriba en Inicio y desde el asiento en Conducir. Cada momento trae un título, un botón grande que no cambia de lugar y, a lo más, otro. En Conducir no hay menús: lo demás se pide hablando.
