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
| VIC.* / S.VIC | Berlín, Moscú + Stalin, desenlace repentino 25.2 (1942–45), duración de cada escenario |

## Hallazgos de esta auditoría (corregidos en `engine.js`)

1. **Segundo impulso soviético (TCM)**: los blindados soviéticos (no Guardia) y la infantería de la Guardia se quedaban con 0 hexágonos; la tabla da 2 (claro/barro ligero), 1 (nieve). Corregido en `tier2()`.
2. **ZC de CG y líderes (7.1)**: el motor los excluía; el reglamento dice «cada unidad crea una ZC» y la nota de diseño de la 5.ª ed. confirma «los líderes vuelven a crear ZC». Corregido (`noZoc` solo para obreros).

Falsos positivos del oráculo resueltos (ajustados en el propio oráculo): ZC no cruza el estrecho (8.5.2), tope de Stuka por CG, VA ⇒ no entrar en ZC (16.2), Finlandia rendida es permanente (24.1), rendición por Leningrado (24.5), comprobación de suministro sobre el estado exacto de la fase final, nombre del yacimiento de Maikop (`oil`), lectura simétrica de 25.2.

## Pruebas de mutación (15/15 detectadas)

CRT, rango de suministro (8→9 y nieve 4→5), apilamiento 3→4, CG sin ZC, `tier2`, Stuka +3→+2, barro ligero, Sturmovik desde turno 12, capacidad ferroviaria 6→7, suministro en combate nivel 3, ZC a través del estrecho, rendición de Finlandia un turno tarde, Berlín sin victoria inmediata, bosque sin parada para la Luftwaffe. Script: `audit/run_mut.py` (copia el repo a /tmp y aplica cada mutación).

## LÍMITES (lo que NO verifica; también impresos en cada informe del oráculo)

Ver el array `LIMITS` de `audit/oracle2.js` (L1–L11): datos del mapa (terreno, ríos, lados prohibidos), regiones (Rusia/Bulgaria/Finlandia) tomadas de `data.json`, combate forzado `autoForced`, elección de bajas y retirada «hacia adelante», opciones y variantes (cap. 26–28), transporte marítimo e invasiones, refuerzos/reemplazos/RUFM/motorización/paracaidistas/partisanos/CG, conversión ferroviaria y control de hexágonos, puntuación por PV con línea inicial y victoria por factores salidos por un margen, distribución del dado, calidad de la IA.
