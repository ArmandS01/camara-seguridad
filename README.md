# Cámara de seguridad

Página web que convierte un teléfono con cámara en una cámara de seguridad: detecta movimiento, guarda fotos y clips de video, vibra y puede sonar una alarma. Todo se procesa en el propio teléfono; nada se envía a ningún servidor.

Ábrela en el navegador del teléfono: https://armands01.github.io/camara-seguridad/

## Solo personas (IA)

Por defecto, la alarma solo se dispara si la IA (TensorFlow.js con el modelo COCO-SSD, ejecutado en el propio teléfono) reconoce una **persona**. Gatos, perros y pájaros se anotan en el registro pero no hacen saltar la alarma. Se puede volver a «Cualquier movimiento» en los ajustes.

## Flash y poca luz

- **Flash:** se apaga siempre al apagar la cámara o cerrar la página. Modos: apagado, automático si está oscuro (mientras está armada), solo al detectar movimiento, o siempre encendido. Funciona en navegadores y cámaras que permiten controlar la linterna (p. ej. Chrome en Android con la cámara trasera). También se controla a distancia con las órdenes `flash` y `sinflash`.
- **Mejorar imagen con poca luz:** amplifica el brillo para detectar movimiento, para la IA y en las fotos, y reduce el ruido promediando píxeles.

## Audio

Los clips se graban con el sonido del micrófono (opción «Grabar también el audio», activada por defecto). Si el navegador no da permiso al micrófono, se graba solo el video.

## Avisos y control por Telegram

1. En Telegram, habla con **@BotFather**, envía `/newbot` y copia el token que te da.
2. Pégalo en la página de la cámara y pulsa «Conectar bot».
3. Abre tu bot (o escanea «QR de tu bot») y pulsa **Iniciar**: tu cuenta queda vinculada y el bot solo obedece y avisa a esa cuenta.

Cada alarma llega con foto, el video del aviso y botones para desarmar, pedir otra foto o ver en directo. Órdenes: `/armar`, `/desarmar`, `/foto`, `/estado`, `/directo`, `/flash`, `/sinflash`, `/encender`, `/apagar`.

## Ver la cámara en directo

Activa «Permitir ver en directo» y escanea «QR para ver en directo» con tu teléfono personal. Se abre `ver.html`, con video y audio en directo, botones para armar, desarmar, pedir foto y controlar el flash, y la lista de alarmas. El video va directo de un teléfono a otro (WebRTC); el servicio público de PeerJS solo sirve para que los dos teléfonos se encuentren. Puedes proteger el visor con un PIN.

**Hablar (audio en los dos sentidos):** en el visor, «Hablar» usa el micrófono de tu teléfono y tu voz sale por el altavoz del teléfono-cámara. Se puede desactivar en la cámara con «Permitir hablar desde el visor».
