# Sustento matemático — Interpolación espacial y superposición 3D (T09 + T13)

Este documento describe los fundamentos matemáticos utilizados por el motor de cálculo (`calc-engine`, T09) y visualizados en el módulo `terrain-3d` (T13) para estimar superficies continuas de concentración de contaminantes atmosféricos sobre un Modelo Digital de Elevación (DEM).

---

## 1. Ponderación por Distancia Inversa (IDW)

**IDW** (*Inverse Distance Weighting*) es un método determinista que estima el valor en un punto no muestreado `x` como un promedio ponderado de los valores reales `zi` medidos en las `n` estaciones `xi`:

```text
ẑ(x) = [ Σ (i = 1..n) wi * zi ] / [ Σ (i = 1..n) wi ]

donde:
  wi = 1 / d(x, xi)^p
  d(x, xi) = distancia euclidiana en metros en el plano proyectado local
  p > 0    = parámetro de potencia (por defecto p = 2, rango permitido (0, 6])
```

### Comportamiento del parámetro `p`

- **`p` pequeño (p. ej. `0.5 – 1.5`):** produce superficies muy suavizadas donde las estaciones lejanas todavía influyen de manera notable.
- **`p = 2` (estándar):** ofrece un balance clásico entre influencia local y suavidad regional.
- **`p` grande (p. ej. `3 – 6`):** concentra el peso en las estaciones más cercanas, generando mesetas ("efecto ojo de buey") alrededor de cada estación.

### Exactitud en estaciones

Cuando el punto de evaluación coincide con una estación (`d(x, xi) = 0`), el peso tiende a infinito y el estimador devuelve exactamente el valor observado `ẑ(xi) = zi`. IDW no produce varianza de error (`varianzaError = null`).

---

## 2. Variograma empírico

Para aplicar **Kriging Ordinario**, primero se cuantifica la correlación espacial entre las mediciones mediante el **semivariograma empírico**:

```text
γ(h) = [ 1 / (2 * N(h)) ] * Σ (i, j) ∈ N(h) [ z(xi) - z(xj) ]^2

donde:
  h     = distancia media del intervalo (bin) en metros
  N(h)  = conjunto de pares de estaciones cuya separación cae en el bin h
  z(xi) = concentración medida en la estación i
```

### Parámetros estructurales del variograma

- **Pares (`pares`):** cantidad total de pares únicos de estaciones `n * (n - 1) / 2`.
- **Bins:** intervalos regulares desde `0` hasta la distancia máxima entre estaciones; los bins vacíos se descartan y cada bin activo se pondera por `sqrt(count)` durante el ajuste.
- **Nugget (`c0`):** discontinuidad en el origen (`h → 0+`); representa error de medición o variabilidad a microescala menor a la distancia entre estaciones.
- **Sill (`c = c0 + c1`):** meseta que alcanza la semivarianza cuando las mediciones dejan de estar correlacionadas espacialmente (cercana a la varianza muestral).
- **Rango (`a`):** distancia en metros a partir de la cual la correlación espacial es prácticamente nula (o alcanza el 95% de la meseta en modelos asintóticos).

---

## 3. Modelos teóricos de semivariograma

El motor ajusta por mínimos cuadrados no lineales acotados uno de tres modelos válidos (que garantizan `γ(0) = 0`, `0 <= c0 < c` y `a > 0`), con `c1 = c - c0`:

### Modelo esférico (`spherical`)

```text
γ(h) = 0                                                      si h = 0
γ(h) = c0 + c1 * [ 1.5 * (h / a) - 0.5 * (h / a)^3 ]          si 0 < h < a
γ(h) = c                                                      si h >= a
```

### Modelo exponencial (`exponential`)

```text
γ(h) = 0                                                      si h = 0
γ(h) = c0 + c1 * [ 1 - exp( -3 * h / a ) ]                    si h > 0
```

### Modelo gaussiano (`gaussian`)

```text
γ(h) = 0                                                      si h = 0
γ(h) = c0 + c1 * [ 1 - exp( -3 * (h / a)^2 ) ]                si h > 0
```

El factor `3` en los modelos exponencial y gaussiano asegura que a la distancia `h = a` el modelo haya alcanzado aproximadamente el `95%` del incremento `c1`.

---

## 4. Kriging Ordinario

**Kriging Ordinario** es un estimador lineal insesgado óptimo (BLUE) que asume una media local desconocida pero constante y minimiza la varianza del error de estimación.

Para estimar en un punto objetivo `x0`, se resuelve el sistema lineal `(n + 1) × (n + 1)` con un multiplicador de Lagrange `μ`:

```text
┌                                       ┐   ┌    ┐   ┌          ┐
│ γ(x1,x1)  γ(x1,x2)  ...  γ(x1,xn)  1  │   │ λ1 │   │ γ(x0,x1) │
│ γ(x2,x1)  γ(x2,x2)  ...  γ(x2,xn)  1  │   │ λ2 │   │ γ(x0,x2) │
│   ...       ...     ...    ...    ... │ * │ .. │ = │   ...    │
│ γ(xn,x1)  γ(xn,x2)  ...  γ(xn,xn)  1  │   │ λn │   │ γ(x0,xn) │
│    1         1      ...     1      0  │   │ μ  │   │    1     │
└                                       ┘   └    ┘   └          ┘
```

La última fila impone la condición de insesgamiento `Σ (i = 1..n) λi = 1`.

### Valor estimado y varianza de estimación

Una vez obtenidos los pesos `λi` y el multiplicador `μ`:

```text
Estimación:
  ẑ(x0) = Σ (i = 1..n) λi * z(xi)

Varianza de estimación (incertidumbre):
  σ²(x0) = Σ (i = 1..n) λi * γ(x0, xi) + μ
```

La varianza `σ²(x0)` es mínima (cercana a `0` o `c0`) junto a las estaciones y crece conforme el punto se aleja hacia zonas sin monitoreo.

---

## 5. Cómo se usa en la interfaz 3D

1. **Superficie drapeada:** `terrain-3d` construye una textura RGBA con la paleta tipo AQI a partir de `celdas` (orden norte→sur, oeste→este) y la proyecta sobre la geometría del DEM mediante coordenadas UV acotadas al `bbox`.
2. **Estaciones 3D:** cada estación se proyecta en metros locales y su base se muestrea bilinealmente sobre el DEM para quedar apoyada exactamente sobre el relieve, mostrando su `valorReal` con etiqueta `CSS2D`.
3. **Panel de variograma:** cuando el método es `KRIGING`, el panel lateral muestra `modeloVariograma` (`tipo`, `nugget`, `sill`, `rango`, `pares` y si fue `ajustado` automáticamente o se usó respaldo).
4. **Tooltip interactivo:** al pasar el cursor sobre el terreno, se invierte la proyección local a `(lat, lon)`, se muestrea bilinealmente la grilla interpolada y se muestra:
   - El contaminante y su valor estimado con unidad (`µg/m³`, `ppb`, `ppm`).
   - La etiqueta explícita **“Valor estimado”** (`esEstimacion: true`).
   - La **varianza de error** (`varianzaError`) cuando proviene de Kriging.

---

## 6. Limitaciones conocidas

- **Estacionariedad intrínseca:** Kriging Ordinario asume que la estructura de autocorrelación espacial depende solo de la distancia entre puntos (isotropía y estacionariedad de segundo orden). En valles con barreras montañosas o inversión térmica, la dispersión real puede ser anisotrópica.
- **Número mínimo de estaciones:** Kriging requiere al menos `3` estaciones (y se recomiendan `>= 6` pares, es decir `>= 4` estaciones, para ajustar el variograma empírico; con menos pares se emplea un variograma de respaldo).
- **Extrapolación fuera de la envolvente de estaciones:** estimar en celdas alejadas de la red de monitoreo (bordes del `bbox`) aumenta la incertidumbre y tiende hacia la media global en Kriging o hacia un promedio difuso en IDW.
- **Alineación DEM vs. grilla:** `calc-engine` devuelve `elevacionMsnm: null` en cada celda interpolada; por ello `terrain-3d` drapea la textura sobre el DEM cargado y muestrea la elevación de cada estación directamente del terreno (con respaldo en `elevacionMsnm` si cae fuera del DEM).
