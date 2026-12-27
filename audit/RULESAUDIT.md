# Auditoría de reglas — Oráculo 2 (independiente)

Script: `node audit/oracle2.js <partidas> <semilla> [full|estalla|barb|fb|zit|bag]` (env: `LEVEL=easy|medium|hard`, `ONLY=n`).
Corre partidas IA vs IA con el motor real y, en cada acción, **recalcula lo esperado desde el texto del reglamento** (sin reutilizar código del motor): geometría propia a partir de x/y de `data.json`, ZC, alcance de movimiento, ferrocarril, razón de combate, TRC, efectos, clima, apoyo aéreo, suministro, rendiciones y victoria. Las tablas se han transcrito de las imágenes de las hojas de ayuda del módulo VASSAL.

## Qué cubre (ID de violación → regla)

| ID | Regla |
|----|-------|
| S.CRT | TRC completa, 15 niveles × 6 dados (13.x, hoja de ayuda) |
| S.WTAB / WX | Tabla meteorológica (MAR-ABR, SEP-OCT, NOV-DIC), claro fijo MAY-AGO, nieve ENE-FEB, regla de «Estalla la tormenta» 27.2.1.3 |
| S.MAF | Capacidad de movimiento por ficha × impulso × tiempo (TCM, 5.4, 11.1, 16.x); segundo impulso incl. blindados soviéticos y Guardia |
| S.AIR / AIR.* | Stuka (15.5–15.6, tope por CG) y Sturmovik (15.9, desde turno 14), +3 / +1 niveles |
| S.RAILCAP / RAIL.* | Capacidad ferroviaria 6/3/5 (9.2), solo 1.er impulso, vía propia continua, sin ZC, márgenes (9.3.4), tramo GG19–HH21 (8.6), Bulgaria (5.5), Finlandia (24.5) |
| MOVE.extra / MOVE.missing | Conjunto exacto de hexágonos alcanzables (8.2–8.5, 7.2, 8.3, 8.4, 11.1, 16.2) comparado con `T.reach` en ~5 000 movimientos por tanda |
| S.ZOC | ZC de todas las unidades (incl. CG y líderes), partisanos, estrecho de Kerch 8.5.2 |
| ATT.factors / ATT.ratio / ATT.level | Factores, mitad por falta de suministro, doblado de terreno (14.1), río (14.1.3), redondeo (13.1), aire/artillería, tope |
| CRT / EFF.* / WOODS.* / RET.* | Resultado de tabla y efectos AE, A1, AR, C, EX, D1, DR, DE, DS; bosque 14.2; retirada ≤2, sin ZC, sin agua |
| STACK.* | Apilamiento (6.1–6.3) tras mover y tras combatir |
| S.SUP / SUP.* | Suministro general 17.2 (8 / 4 con nieve), fuentes urbanas y ferroviarias (17.2.2), línea sin ZC ni ciudad enemiga (17.2.3), eliminación en la fase final |
| S.COMBSUP | Suministro en combate 17.3 (turnos 4–6 y 10–12, niveles 2 y 3) |
| SURR.* | Rendición de Finlandia/Rumanía (24.3, 24.5) |
| SEA.* | Transporte marítimo: límite de dado, +1 evacuación, −1 por puerto, +2 soviético en el Báltico, 1 operación por zona y turno, 2 invasiones, Báltico sin invasiones, Eje no invade antes de JUL-AGO 1941, puertos controlados (10.1–10.7) |
| REINF.* / REPL.* | Turno e impulso de llegada de refuerzos (20), reemplazos del Eje solo MAY-JUN 42/43/44 y regreso de Panzerkorps en ENE-FEB 45 (21.2, 20.9.2), rendidos y UT no vuelven (21.3, 22.2), tope de PR, blindados y Guardia por turno (22.5–22.7) |
| REINF.entry/north/south, REPL.entry/imp/pz/class/ally/city/stavka, S.REPL, MOT.*, S.MOT | Hexágono de entrada de refuerzos y reemplazos (20.2–20.6, 21.1, 22.6), cantidades exactas de reemplazos del Eje con reserva completa (21.2–21.6), reemplazos soviéticos por ciudad con UT (22.6), Stavka (22.8) y motorización (23.1/23.2) |
| GARR.BG/WAR, S.GARR, LEAVE | Guarniciones búlgara y de Varsovia (20.7/20.8: año, distancia, impulso, unidades) y abandono del frente (20.9: turnos 19/24/25, SS primero, cantidades) |
| CTRL, LEADER, S.LEAD | Control de ciudades/yacimientos tras cada actualización (17.2.1: ocupación, ZC propia no disputada, nadie si ZC de ambos, partisanos no cuentan) y penalización de liderazgo (11.3) |
| RAIL.city/zoc/route/lost/sovGain/sovCity, REINF.stack | Conversión ferroviaria al final de cada turno (9.4: ciudades propias convertidas, no convertir en ZC enemiga, ruta limpia hasta ciudad/margen, no perder ni ganar ancho indebidamente) y apilamiento de refuerzos al llegar (20.4) |
| S.MOTCH, S.NORTHCH | El jugador humano elige el cuerpo sustituido en la motorización (23.1) y el hexágono de entrada en Laponia (20.6) |
| PARA.* / PART.* / S.PART | Lanzamiento de paracaidistas (18.1, 18.3), colocación y retirada de partisanos (19.1, 19.3) |
| VIC.* / S.VIC | Berlín, Moscú + Stalin, desenlace repentino 25.2 (1942–45), duración de cada escenario |

## Hallazgos de esta auditoría (corregidos en `engine.js`)

1. **Segundo impulso soviético (TCM)**: los blindados soviéticos (no Guardia) y la infantería de la Guardia se quedaban con 0 hexágonos; la tabla da 2 (claro/barro ligero), 1 (nieve). Corregido en `tier2()`.
7. **Elecciones del jugador (23.1, 20.6)**: el motor elegía solo el cuerpo sustituido por la motorización y el hexágono de Laponia; ahora lo elige el jugador humano (la IA sigue automática). Corregido.
6. **ZC de las UT (22.2)**: las unidades de trabajadores no ejercían ZC; la regla dice que se consideran unidades de combate a efectos de generar ZC. Corregido.
4. **Entrada de refuerzos soviéticos (20.5)**: el motor permitía entrar por Sarátov y Stalingrado, que no son margen del mapa. Corregido.
5. **Reemplazos del Eje 5-4/4-4 (21.6)**: faltaba poder sustituir por infantería alemana de menor factor distinta de la 3-4. Corregido.
3. **Lanzamiento de paracaidistas (18.3)**: el motor excluía además las ciudades controladas por el Eje; el reglamento solo prohíbe ZC enemiga, bosque y montaña. Corregido.
2. **ZC de CG y líderes (7.1)**: el motor los excluía; el reglamento dice «cada unidad crea una ZC» y la nota de diseño de la 5.ª ed. confirma «los líderes vuelven a crear ZC». Corregido (`noZoc` solo para obreros).

Falsos positivos del oráculo resueltos (ajustados en el propio oráculo): ZC no cruza el estrecho (8.5.2), tope de Stuka por CG, VA ⇒ no entrar en ZC (16.2), Finlandia rendida es permanente (24.1), rendición por Leningrado (24.5), comprobación de suministro sobre el estado exacto de la fase final, nombre del yacimiento de Maikop (`oil`), lectura simétrica de 25.2.

## Pruebas de mutación (34/34 detectadas)

CRT, rango de suministro (8→9 y nieve 4→5), apilamiento 3→4, CG sin ZC, `tier2`, Stuka +3→+2, barro ligero, Sturmovik desde turno 12, capacidad ferroviaria 6→7, suministro en combate nivel 3, ZC a través del estrecho, rendición de Finlandia un turno tarde, Berlín sin victoria inmediata, bosque sin parada para la Luftwaffe, +2 soviético en el Báltico, distancia de las SS a los partisanos, alcance de lanzamiento, invasión temprana del Eje, lanzamiento en bosque. Script: `audit/run_mut.py` (copia el repo a /tmp y aplica cada mutación).

## LÍMITES (lo que NO verifica; también impresos en cada informe del oráculo)

Ver el array `LIMITS` de `audit/oracle2.js` (L1–L12): datos del mapa (terreno, ríos, lados prohibidos), regiones (Rusia/Bulgaria/Finlandia) tomadas de `data.json`, combate forzado `autoForced`, elección de bajas y retirada «hacia adelante», opciones y variantes (cap. 26–28), transporte marítimo e invasiones, refuerzos/reemplazos/RUFM/motorización/paracaidistas/partisanos/CG, conversión ferroviaria y control de hexágonos, puntuación por PV con línea inicial y victoria por factores salidos por un margen, distribución del dado, calidad de la IA.

- Falso positivo (ATT.factors, barb semilla 58420): el oráculo ignoraba los lados prohibidos (8.1, F17-F18) al comprobar el suministro en combate 17.3.2/17.3.3 (adyacencia a ciudad). Corregido en el oráculo (usa `adj`); el motor era correcto.

- Mejora real (20.9): el jugador humano elige qué Panzerkorps (SS primero, 20.9.2) y qué cuerpos (marzo/mayo 1945, 20.9.3) abandonan el frente mediante popup/selección (`S.pendLeave`, reutiliza el panel de 20.10.1); la IA sigue eligiendo sola. Prueba estática S.LEAVECH; mutación M35 detectada (35/35).
- Falsos positivos corregidos en el oráculo (semilla 3939 full): REPL.axisTurn (un reemplazo elegido en MAY-JUN que espera en Varsovia, 20.1.1 retrasar, se compara con el turno en que se eligió) y VIC.missed (el control de objetivos 25.2.1 se mide al final del turno, antes del inicio del siguiente).

- 20.10 (embolsamientos fuera del mapa) cubierto: S.EXIT (qué hexágonos son margen enemigo, desde 1942, deuda = cf de la unidad) y S.DEBT (pérdida inmediata si no se puede igualar, 20.10.2; deuda previa a colocar refuerzos). Mutaciones M36–M38 detectadas (38/38). El margen es el último hexágono de cada fila del mapa (incluidos los de mar) y solo sale por tierra.

- Cubiertos también: RUFM 20.1 (S.RUFM: qué hexágonos permiten pasar al RUFM y sin ferrocarril gratuito al salir; M39–M40), VA 16.2/16.3 (S.VA16: la VA del 1.er impulso no ataca y se rinde si nadie ataca a los adyacentes; M41) y PV 27.1.2 con línea inicial (VIC.PV: puntuación final, umbrales −1/4/4/−6 y victoria; M42–M43). 43/43 mutaciones detectadas. Límite que queda: la línea inicial (conjunto 'west') sale de data.json, no recalculada desde la hoja de escenario; los PV extra de «Estalla la tormenta» (Stavka/Stalin/CG/Hitler) usan S.vpx del motor.

- PV extra de «Estalla la tormenta» (27.2.1) recalculados por el oráculo desde las eliminaciones observadas (Stavka/Stalin +1, CG/Hitler −1); M44 detectada (44/44). El combate forzado (T.autoForced) sí pasa por el gancho de ataque (ATT.forced): límite L4 reescrito.

- Partisanos 19.2 completado: la conversión ferroviaria del oráculo ya cuenta la ZC del partisano en su hexágono (S.PART2); M45 (partisanos con ZC completa) detectada (45/45). Se exporta T.railConvert para la prueba.

- Kerch 8.5 (S.KERCH, M46) y eliminación en retirada sin ruta (RET.elim, 13.4/13.5) cubiertos; 46/46 mutaciones. Fallo real corregido: la línea de suministro (17.2.2) no terminaba en un hexágono ferroviario fuente ocupado por unidades propias en ZC enemiga, aunque railSrc lo admite como fuente; ahora coincide (partida barb semilla 12756). sw trc-v81.

## L1 datos de mapa (map_check.py)
- Mar/lago: 4 lagos (D5, G14, H4, M5) y 17 hexágonos bálticos bajo paneles eran tierra → agua. Ríos: 18 `rv` falsos quitados, E0/W0 `rv`=1, 49 pares `rivx` sin río quitados, 2 de borde añadidos (E1–E0, V1–W0). `python3 audit/map_check.py` sale 0. Regresión de 6 escenarios sin violaciones; mutaciones 46/46. Pendiente: bosque/montaña/pantano, ferrocarril y PROH contra imagen.
- Terreno por color de map.jpg: S20/S21 bosque→pantano (Pripet); K33,P30,P33,X28,X33,Y29,Y33 llano→montaña (Cárpatos). Regresión full/barb/zit/estalla sin violaciones. sw trc-v83.
- Ferrocarril: superposición de data.rail sobre map.jpg revisada visualmente (centro y sureste), coherente. Sin test automático (vías curvas, 409 aristas). PROH sin verificar contra imagen. Límites restantes dentro del oráculo: bgOpen 20.7, región, opciones 26–28, rutas marítimas 13.8, calidad IA.
