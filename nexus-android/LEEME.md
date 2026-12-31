# Nexus para Android

App propia que abre la página publicada de Nexus (`docs/`) y le agrega lo que un navegador no puede: oír «oye Nexus» con el mapa encima o la pantalla apagada, abrir el mapa por voz y controles de música en la notificación. No comparte nada con la app de la empresa de ropa (`app/`).

- Los cambios de `docs/` llegan solos. Solo hay que publicar un APK nuevo cuando cambia algo de esta carpeta.
- `Nexus.kt` tiene la página, la voz y el oído, aparte de la pantalla (`NexusActivity.kt`). Con «Siempre atento» sigue viva al cerrar la app: oye su nombre y responde hablando.
- Android no deja tomar el micrófono sin que la persona toque algo. Por eso, después de reiniciar el teléfono, `Encendido.kt` deja un aviso para retomarlo con un toque.
- En modo atento, `Puerta.kt` hace descansar al motor de voz mientras no suene nada. Con el teléfono bloqueado no se cuentan deudas, ventas, gastos ni notas (`PRIVATE` en `assistant.js`).
- La escucha en segundo plano usa un servicio con aviso permanente. Android exige que parta con la app a la vista, por eso empieza al abrir Conducir y termina al salir, salvo con «Siempre atento».
- `puente.js` se inyecta antes de cargar la página y completa la voz, el dictado, compartir y los controles de música. La página detecta la app con `window.NexusApp`.
- `NexusApp.apps()` entrega las apps con ícono y `NexusApp.abrirApp()` abre una. Con Nexus oculto, Android solo permite dejar un aviso para tocar.
- `VozPropia.kt` habla con voces naturales calculadas en el teléfono (Supertonic 3 con sherpa-onnx). Se descargan una vez desde Ajustes, 129 MB, de las publicaciones de sherpa-onnx en GitHub. Si fallan o el teléfono es lento, habla la voz del teléfono. `Corrido.kt` une las frases de un párrafo y deja solo las pausas de comas y puntos; es lo mismo que `nexus-windows/Logica/Corrido.cs`, y se cambian juntos.
- `Diario.kt` escribe durante el día lo que dice la persona («Lo que dije», `docs/js/midia.js`). No abre otro micrófono: recibe una copia de lo que oye `Oido.kt` con «Siempre atento». Lo que dicen otros se descarta por el timbre antes de pasarlo a texto, el audio no se guarda y el texto queda 30 días en el espacio privado de la app. Escribir a todos se pide aparte, confirma que las demás personas están de acuerdo y se apaga en una hora: en Chile, grabar conversaciones privadas sin permiso puede ser delito (artículo 161-A del Código Penal). Su motor se descarga una vez, 136 MB.
- Con el permiso de ubicación, el mismo servicio la mantiene mientras Conducir está abierto. Es lo que usa la bitácora para notar las paradas.
- `Otra.kt` dice si suena música en otra app y le manda los botones de un audífono, para el recuadro de Conducir. No pide permisos.
- No declarar `BIND_NOTIFICATION_LISTENER_SERVICE`, `BIND_ACCESSIBILITY_SERVICE`, `READ_SMS` ni `RECEIVE_SMS`: Play Protect bloquea la instalación de apps bajadas de internet que los piden ([guía de Google](https://developers.google.com/android/play-protect/warning-dev-guidance)). La 1.3 quedó bloqueada por eso.
- `MandoActivity.kt` y `MandoService.kt` son para un celular conectado por cable a un computador con Nexus para Windows: escucha, entiende, habla y muestra a Nexus, y el computador solo cumple. El computador abre esa pantalla con adb y deja los motores en `/data/local/tmp/nexus`. La puerta es un socket interno del teléfono que solo acepta a adb, y las órdenes exigen una clave que la persona acepta en la pantalla. El otro lado es `nexus-windows/App/Celular.cs`.
- YouTube solo puede sonar a la vista: al ocultarse la app, la página lo pausa (evento `nexusfondo`).

## Compilar

Requiere el SDK de Android (plataforma 36) y JDK 21.

- Prueba: `./gradlew assembleDebug`. Abre la página desde el computador: `python3 -m http.server 8000 -d docs` y `adb reverse tcp:8000 tcp:8000`.
- Pruebas en un Android simulado: `./gradlew connectedDebugAndroidTest` con lo anterior andando. También corren en GitHub en cada pull request.
- Publicar: `NEXUS_FIRMA=/ruta/firma.properties ./gradlew assembleRelease` y copiar el resultado a `docs/nexus.apk`.

Al publicar, sube `versionCode` en `app/build.gradle`, `APK.version` en `docs/js/instalar.js` y `Actual` en `nexus-windows/App/Celular.cs`: con un número viejo ahí, Nexus en el computador no actualiza el celular. Hay que firmar siempre con la misma clave: con otra, Android rechaza la actualización y habría que desinstalar, perdiendo lo guardado. La clave es privada y no va en este repositorio.
