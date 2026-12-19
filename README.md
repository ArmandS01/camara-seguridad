# Cámara de seguridad

Página web que convierte un teléfono con cámara en una cámara de seguridad: detecta movimiento, guarda fotos y clips de video, vibra y puede sonar una alarma. Todo se procesa en el propio teléfono; nada se envía a ningún servidor.

Ábrela en el navegador del teléfono: https://armands01.github.io/camara-seguridad/

## Solo personas (IA)

Por defecto, la alarma solo se dispara si la IA (TensorFlow.js con el modelo COCO-SSD, ejecutado en el propio teléfono) reconoce una **persona**. Gatos, perros y pájaros se anotan en el registro pero no hacen saltar la alarma. Se puede volver a «Cualquier movimiento» en los ajustes.

## Avisos al móvil y control a distancia (ntfy)

1. Instala la app **ntfy** en tu teléfono personal y suscríbete al canal que muestra la página.
2. Activa «Enviar avisos con foto»: cada detección te llega como notificación con la foto.
3. Activa «Control a distancia» y publica en el canal: `armar`, `desarmar`, `estado`, `foto`, `encender` o `apagar` (con el PIN detrás si configuraste uno, p. ej. `armar 1234`).

Cualquiera que conozca el nombre del canal puede leerlo y escribir en él: usa un nombre aleatorio y un PIN.

## Flash y poca luz

- **Flash:** apagado, automático si está oscuro (mientras está armada), solo al detectar movimiento, o siempre encendido. Funciona en navegadores y cámaras que permiten controlar la linterna (p. ej. Chrome en Android con la cámara trasera). También se controla a distancia con las órdenes `flash` y `sinflash`.
- **Mejorar imagen con poca luz:** amplifica el brillo para detectar movimiento, para la IA y en las fotos, y reduce el ruido promediando píxeles.

## Audio

Los clips se graban con el sonido del micrófono (opción «Grabar también el audio», activada por defecto). Si el navegador no da permiso al micrófono, se graba solo el video.

## QR para conectar tu teléfono

En la sección de avisos, «Mostrar QR para tu teléfono» muestra un código QR con el enlace del canal ntfy. Escanéalo con tu teléfono personal para suscribirte a los avisos y enviar órdenes.

## Ver la cámara en directo

En el teléfono-cámara, pulsa «QR para ver en directo» (activa «Permitir ver en directo desde otro teléfono») y escanéalo con tu teléfono personal. Se abre `ver.html`, que muestra el video y el audio en directo y tiene botones para armar, desarmar y controlar el flash.

El video va directamente de un teléfono a otro (WebRTC); ntfy solo se usa para que los dos teléfonos se encuentren, en el canal `<canal>-directo`. Si la red no permite la conexión directa, el visor muestra una foto nueva cada 10 segundos.
