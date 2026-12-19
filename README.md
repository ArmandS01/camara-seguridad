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
