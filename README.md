# 🚀 PIB Master

App de viajes tipo Uber: **moto, carro, taxi, confort, XL/van, lujo y envíos**.

## Qué hace
- 🗺️ Mapa real (OpenStreetMap). Marca la recogida y el destino tocando el mapa, buscando la dirección o con 📍 *mi ubicación*.
- 🛣️ Calcula la ruta real (OSRM), la distancia y el tiempo.
- 💰 Muestra el precio de cada tipo de vehículo (en pesos colombianos).
- 🚦 Simula el viaje completo: buscar conductor → conductor asignado (nombre, placa, calificación, PIN) → llega → viaje en vivo → pago y calificación con estrellas.
- 🧑‍✈️ **Modo conductor**: te conectas, recibes solicitudes, las aceptas o rechazas y ves tus ganancias.
- 🧾 **Historial** de viajes guardado en el navegador.
- 📱 Funciona en celular y en computador.

## Cómo probarlo
Es una página estática, no necesita servidor ni base de datos:
- Abre `index.html` en el navegador, **o**
- Publícalo con **GitHub Pages**: *Settings → Pages → Branch: `main` / root → Save*.

## Archivos
| Archivo | Qué es |
|---|---|
| `index.html` | Estructura de la app |
| `styles.css` | Diseño y colores |
| `app.js` | Lógica: mapa, rutas, precios, viaje, conductor, historial |

> Es una demo: los conductores y los pagos son simulados.
