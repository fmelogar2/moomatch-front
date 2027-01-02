# Formato de carga masiva de vacas (CSV / Excel)

Pantalla: **Cow Intake → Importar archivo** (`/cows/import`). La definición en código está en
`src/app/features/cow-import/cow-import.format.ts`; si cambias una, cambia la otra.

## Reglas generales

- Archivo `.csv` (o `.txt`) o `.xlsx`. En Excel se lee **la primera hoja**.
- **Una fila por vaca**. La primera fila (no vacía) son los encabezados. Las filas vacías se ignoran.
- El orden de las columnas no importa. Las columnas desconocidas se ignoran (se muestran como aviso).
- Los encabezados se comparan sin distinguir mayúsculas, tildes, espacios ni guiones:
  `Fecha de Nacimiento`, `fecha_nacimiento` y `FECHA-NACIMIENTO` son lo mismo. Cada columna acepta
  el nombre canónico (inglés) o su alias en español.
- CSV: separador `,` o `;` (se detecta solo, así funciona el CSV de Excel en español), UTF-8 (con o sin BOM) o Windows-1252, que es como Excel guarda el CSV por defecto.
- Decimales con punto o coma (`3.8` o `3,8`). No uses separador de miles.
- Fechas: `AAAA-MM-DD` o `DD/MM/AAAA` (también `DD-MM-AAAA`). En Excel también sirven las celdas con formato fecha.
- Opciones (objetivo, estado, etc.): el código en inglés o el valor en español, sin importar
  mayúsculas ni tildes (`PREGNANT`, `pregnant`, `Preñada` y `PRENADA` son lo mismo). A la API siempre
  se envía el código en inglés.
- **La plantilla sale en el idioma activo de la aplicación.** En español usa los encabezados en español,
  valores de opciones en español, fechas `DD/MM/AAAA`, coma decimal y `;` como separador del CSV. En
  inglés usa los nombres canónicos. Cualquier archivo, en cualquiera de los dos idiomas, se importa igual.
- Solo `identifier` es obligatoria. **Lo que quede en blanco no se inventa**: un rasgo lineal en blanco
  no se guarda (queda sin clasificar) y un estado reproductivo en blanco queda sin registrar. Si hay
  fecha de último parto o días abiertos, el estado reproductivo es obligatorio.
- La identificación no se puede repetir dentro del archivo (sin distinguir mayúsculas).
- Las filas con errores se muestran con su número de fila y **se omiten**. Las válidas se importan.
- Los **eventos de salud no se importan** (son varios por vaca); regístralos desde el ingreso manual.

## Columnas

| Columna | Alias en español | Tipo | Valores / rango | Por defecto |
| --- | --- | --- | --- | --- |
| `identifier` * | `identificacion`, `id`, `arete`, `ear_tag` | texto | único en el archivo | — |
| `registration_name` | `nombre_registro`, `nombre` | texto | | vacío |
| `date_of_birth` | `fecha_nacimiento` | fecha | | vacío |
| `objective` | `objetivo` | opción | `TPI`, `FERTILITY`, `HEALTH`, `MILK`, `SHOW` | `TPI` |
| `STATURE` | `estatura` | rasgo | entero 1–9 | sin clasificar |
| `CHEST_WIDTH` | `ancho_pecho`, `ancho_de_pecho` | rasgo | entero 1–9 | sin clasificar |
| `BODY_DEPTH` | `profundidad_corporal` | rasgo | entero 1–9 | sin clasificar |
| `RUMP_ANGLE` | `angulo_grupa` | rasgo | entero 1–9 | sin clasificar |
| `RIB_STRUCTURE` | `estructura_costillas`, `angulosidad` | rasgo | entero 1–9 | sin clasificar |
| `FOOT_ANGLE` | `angulo_pezuna` | rasgo | entero 1–9 | sin clasificar |
| `REAR_LEGS_SET` | `patas_traseras_vista_lateral`, `patas_traseras` | rasgo | entero 1–9 | sin clasificar |
| `LOCOMOTION` | `locomocion` | rasgo | entero 1–9 | sin clasificar |
| `FORE_UDDER_ATTACHMENT` | `insercion_ubre_anterior` | rasgo | entero 1–9 | sin clasificar |
| `UDDER_DEPTH` | `profundidad_ubre` | rasgo | entero 1–9 | sin clasificar |
| `REAR_UDDER_HEIGHT` | `altura_ubre_posterior` | rasgo | entero 1–9 | sin clasificar |
| `TEAT_LENGTH` | `largo_pezones`, `longitud_pezones` | rasgo | entero 1–9 | sin clasificar |
| `BODY_CONDITION_SCORE` | `condicion_corporal`, `cc` | rasgo | entero 1–9 | sin clasificar |
| `lactation_number` | `numero_lactancia`, `lactancia` | entero | 1–20 | vacío |
| `days_in_milk` | `dias_en_leche`, `del` | entero | 0–1000 | vacío |
| `milk_yield_kg` | `produccion_leche_kg`, `leche_kg` | decimal | 0–100000 | vacío |
| `fat_percent` | `grasa_pct`, `grasa` | decimal | 0–100 | vacío |
| `protein_percent` | `proteina_pct`, `proteina` | decimal | 0–100 | vacío |
| `solids_percent` | `solidos_pct`, `solidos` | decimal | 0–100 | vacío |
| `somatic_cell_count` | `recuento_celulas_somaticas`, `rcs`, `scc` | recuento (células/mL) | entero 1.000–10.000.000; acepta `125000`, `125.000` o `125,000` | vacío |
| `somatic_cell_score` | `puntaje_celulas_somaticas`, `scs` | decimal | 0–10 (solo archivos antiguos; no está en la plantilla y se ignora si hay recuento) | vacío |
| `measurement_basis` | `base_medicion` | opción | `CURRENT_TEST_DAY`, `LACTATION_AVERAGE`, `MATURE_EQUIVALENT_305D` | `CURRENT_TEST_DAY` |
| `reproductive_status` | `estado_reproductivo` | opción | `OPEN`, `BRED`, `PREGNANT`, `DRY`, `FRESH` | sin registrar (obligatorio si hay fecha de parto o días abiertos) |
| `last_calving_date` | `fecha_ultimo_parto` | fecha | | vacío |
| `days_open` | `dias_abiertos` | entero | 0–1000 | vacío |
| `sire_registry_id` | `registro_padre`, `padre` | texto | número de registro, p. ej. `HO840003283437601`, o código de pajilla (NAAB) `744HO17043` | desconocido |
| `dam_registry_id` | `registro_madre`, `madre` | texto | número de registro | desconocido |
| `paternal_grandsire_registry_id` | `registro_abuelo_paterno`, `abuelo_paterno` | texto | número de registro o código NAAB | desconocido |
| `maternal_grandsire_registry_id` | `registro_abuelo_materno`, `abuelo_materno` | texto | número de registro o código NAAB | desconocido |

Un rasgo lineal en blanco no se envía ni se guarda: la vaca queda sin esa clasificación.

El pedigrí se usa para calcular la consanguinidad esperada con cada toro. Use el número de registro
completo (raza + país + número, como lo publica la NAAB: `HO840003283437601`); espacios y guiones se ignoran.
Un ancestro en blanco queda como desconocido.

Para el padre y los abuelos también se acepta el código corto de la pajilla (NAAB, p. ej.
`744HO17043`). La vista previa muestra debajo de cada código el número de registro y el nombre del
toro según el catálogo, y al importar se guarda el número de registro. Un código que el catálogo no
tiene muestra «Toro no identificado en catálogo» y se guarda tal cual; para la consanguinidad ese
ancestro cuenta como desconocido. La madre no tiene código de pajilla: su ID se guarda tal cual.

## Valores de las opciones

| Columna | Código (inglés) → valor en español |
| --- | --- |
| `objective` / `objetivo` | `TPI` → `TPI`, `FERTILITY` → `FERTILIDAD`, `HEALTH` → `SALUD`, `MILK` → `LECHE`, `SHOW` → `EXPOSICION` |
| `measurement_basis` / `base_medicion` | `CURRENT_TEST_DAY` → `CONTROL_ACTUAL`, `LACTATION_AVERAGE` → `PROMEDIO_LACTANCIA`, `MATURE_EQUIVALENT_305D` → `EQUIVALENTE_ADULTO_305D` |
| `reproductive_status` / `estado_reproductivo` | `OPEN` → `VACIA`, `BRED` → `SERVIDA`, `PREGNANT` → `PREÑADA`, `DRY` → `SECA`, `FRESH` → `FRESCA` |

Los nombres completos de los rasgos (p. ej. `insercion_ubre_anterior` = "Inserción de ubre anterior")
son los mismos que muestra la aplicación; están en `public/i18n/*.json` bajo `trait`.

## Ejemplo (CSV)

```csv
identifier,registration_name,date_of_birth,objective,STATURE,fat_percent,reproductive_status
CO 000123,Luna,2021-03-15,TPI,6,3.8,PREGNANT
CO 000124,Estrella,15/04/2020,MILK,7,4.1,OPEN
```

El mismo archivo exportado desde Excel en español:

```csv
Identificación;Fecha Nacimiento;Grasa;Estado Reproductivo
CO 000123;15/03/2021;3,8;PREÑADA
```

## Backend

La pantalla carga los rebaños activos (`GET /api/herds`), pide elegir uno y envía las vacas válidas en un solo
`POST /api/cows/bulk` a `cow-profile-service`: `{ "herdId": "…", "cows": [ … ] }`, máximo 5000 vacas.

- Se guardan todas las vacas nuevas o, si algo falla, ninguna.
- Las identificaciones que ya existen en el rebaño (sin distinguir mayúsculas) se omiten, no se actualizan.
  La respuesta las lista: `{ "created": [{ "identifier", "cowId" }], "duplicates": ["…"] }`.
- Requiere la migración `V3__cow_bulk_import.sql`, que ejecuta `backoffice-service` al iniciar.
- Rasgos ausentes no se guardan. Sin `reproductiveStatus.status` no se crea fila de estado reproductivo (requiere
  moomatch-service con la rama `claude/bulk-import-no-invented-values`; antes se guardaba OPEN).

## Células somáticas

En la finca se mide el **recuento** de células somáticas (RCS, células/mL). Las pruebas de los toros y
el scoring usan el **puntaje lineal** (SCS, 0–10). La app convierte el recuento al guardar, tanto en el
archivo como en el ingreso manual, con la fórmula estándar:

SCS = log₂(RCS ÷ 100.000) + 3

Ejemplos: 50.000 → 2,0 · 100.000 → 3,0 · 125.000 → 3,32 · 200.000 → 4,0 · 400.000 → 5,0. El puntaje se
redondea a 2 decimales y se limita a 0–10.

