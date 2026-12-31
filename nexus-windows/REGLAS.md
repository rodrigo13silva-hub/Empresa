# Reglas de Nexus en el computador

Cada regla tiene su prueba en `Pruebas/Program.cs` o en `App/Prueba.cs`. Si una regla cambia, primero cambia su prueba.

## Cuándo escucha
1. Para empezar hay que llamarlo: «oye Nexus» o un saludo.
2. Después de cumplir algo escucha ocho segundos más sin que lo nombren (modo seguido). En ese rato solo acepta frases que entiende completas y que no hacen daño: `Flujo.Inofensiva` y `Flujo.DeSeguido`. Después de leer algo largo, la página también queda oyendo: si no entiende lo que oye, se calla en vez de contestar (`forMe`, en `docs/js/assistant.js`).
3. Cerrar, borrar, escribir, hacer clic, apagar y mandar al celular siempre necesitan su nombre.
4. Lo que suena mucho más bajo que la persona, o durante una llamada, se ignora.
    Si la persona le enseñó su voz («aprende mi voz») y lo llamó ella, en esa conversación se descarta lo que digan otras voces (`Logica/Timbre.cs`, igual que `Timbre.kt` en el celular). Si no la reconoce, contesta igual a su nombre y no descarta a nadie. No es una clave: no reemplaza ninguna confirmación. La huella son números, queda cifrada en el computador y no va al registro, al vínculo con el celular principal ni al repositorio.

## Cuánto espera
5. Una orden conocida se cumple al instante. Lo que la página sabe contestar espera 0,7 segundos (`Flujo.Corta`). Una pregunta con su signo de cierre, uno.
6. Lo que se dicta (notas, tareas, rutas, visitas) no se acorta nunca.
7. Una frase que termina a medias, como «dime el clima y», espera cinco segundos.

## Cómo entiende
8. Orden de búsqueda: lo que la persona enseñó, sus respuestas, varias cosas en una frase, las órdenes, el libro, la página y, al final, Claude.
9. Las órdenes se cumplen como se dijeron. Con dudas, pregunta.
10. Una frase se parte solo si cada parte se sabe hacer y ninguna, salvo la última, es texto dictado.
    Si la frase no se entiende tal cual, se lleva a una forma conocida con `docs/js/habla.js` (rodeos, verbos, dichos y arrepentimientos). Es un solo archivo para la página y el computador. Ampliarlo es sumar una línea ahí y su prueba en `Pruebas/habla.tsv` o `herramientas/mejora/frases.json`.
    Una frase con «no» delante, un relato («mi hermano apagó…») o algo de la casa («apaga la luz») no es una orden: hay pruebas para eso.
    Lo que se repite todo el día se dice de varias maneras (`Logica/Variado.cs`), sin cambiar nunca un dato.
11. Si no puede, ofrece una salida: buscarlo en internet o decirlo de otra forma. Queda anotado para la revisión.

    Lo que falta en una frase sale de lo recién dicho (`Logica/Contexto.cs` y `docs/js/contexto.js`): «un poco más», «ábrelo de nuevo», «envíale un catálogo» al cliente recién nombrado. Pasado un rato, o si hay dos posibles, pregunta de quién.
    «No, quería decir…» corrige: hace eso, y olvida lo que había entendido.
    Si Claude traduce dos veces una frase de la misma manera, Nexus la aprende y ya no le pregunta. Solo pasos que no hacen daño, y nunca frases con «eso» o «ahí». Queda en `datos/aprendido.json`, en su computador.
    Responde neutro y cercano, sin modismos, aunque los entienda, y solo con lo fundamental.

## Qué confirma
12. Siempre pregunta antes de apagar, vaciar la papelera, borrar, cerrar todo u olvidar una rutina, y antes de tocar botones como Pagar o Eliminar.
13. Lo que exige confirmación no se deja programado, salvo apagar, reiniciar o suspender: se confirma al pedirlo, avisa un minuto antes y se puede cancelar.
14. Al apagar no fuerza el cierre: si falta guardar, Windows avisa.
15. No abre instaladores ni programas recién descargados: los muestra.

## Tareas a una hora
16. Se hacen una sola vez, a su hora, con el computador encendido. Si estuvo suspendido más de diez minutos, no se hacen tarde.
17. Si la persona está hablando o dictando, espera a que termine.

## Privacidad y costo
18. Lo copiado o marcado se lee en voz alta y no se guarda ni se manda a ninguna parte.
19. Nada con costo: Claude solo por el plan de la persona.
    Las historias y las preguntas abiertas («háblame de…», «quién inventó…») van a Claude sin que lo nombre. El celular se las pasa al computador por la copia cifrada (`docs/js/consultar.js`), y lo que habla de la persona o sus clientes no sale sin preguntar.

## El equipo de agentes
20. Ningún agente envía, compra, paga, publica ni borra. Dejan todo listo y lo que falta lo decide la persona.
21. Trabajan de a uno, por dentro, y cuentan el resultado cuando la persona no está hablando, en una llamada ni descansando.
22. El investigador, el comprador y el vigía solo leen la web. El redactor, el planificador y el lector no tienen ninguna herramienta.
23. El lector pregunta antes de pasarle un documento a Claude, y dice cuál. El archivero pregunta antes de mover, no toca lo de hoy y se puede deshacer.
24. El vigía mira cada cosa una vez al día, con un máximo de cinco, y habla solo si cambió algo.
25. Si el plan de Claude llega a su límite, la fila espera y sigue sola.

## El Guardián
26. Es la cara de la conversación que ya existe: no decide ni entiende nada por su cuenta. Tocarlo es decir «oye Nexus».
27. Nunca tapa lo que señala, no quita el foco y los clics de Nexus lo atraviesan (`Logica/Andar.cs`). Un clic no espera a que llegue.
28. Mostrar no es hacer: «muéstrame dónde está» solo señala. Para apretar hay que pedirlo, y lo delicado se confirma igual.
29. Se esconde en pantalla completa, en las fotos de la pantalla, con los monitores apagados y mientras el celular trabaja por el computador. Ahí vuelve el recuadro. No se para sobre la página de Nexus, que puede tener un video.
30. El dibujo está dos veces, en `docs/js/guardian.js` y `App/Guardian.cs`. Si cambia uno, cambia el otro.
