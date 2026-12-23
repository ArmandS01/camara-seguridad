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

## Sirena

Con la alarma armada, al detectar puede hacer sonar una sirena inalámbrica de 433 MHz (las que traen control) o una sirena de cable de 12 V,
a través de un pequeño «puente» con ESP32. Las órdenes van firmadas con el código de vinculación. Desde Telegram: `/sirena` y `/silencio`.
Piezas, conexiones e instalador web: carpeta [`sirena/`](sirena/).

## Modo estacionamiento (PD Park)

Cuenta los autos y motos que entran a un estacionamiento y avisa en PD Park cuando uno no se registra.

1. En la cámara, activa «Contar autos y motos que entran». Coloca el teléfono fijo apuntando a la entrada y mueve la línea amarilla (horizontal o vertical) para que los vehículos la crucen. La flecha marca el sentido de entrada: lo que cruza en sentido contrario (salidas) no se cuenta.
2. Pulsa «QR para vincular con PD Park». En PD Park ve a Ajustes › Cámaras de entrada y salida › «Escanear el QR del teléfono cámara» (o pega el código que aparece debajo del QR).
3. Cada vehículo que entra llega a PD Park con su foto. Si en 5 minutos (se puede cambiar en PD Park) no se registra un boleto del mismo tipo (auto o moto), PD Park muestra «Vehículo sin boleto» con la foto y los botones «Registrar ahora» y «Falsa alarma». Si el bot de Telegram está vinculado, la cámara también te avisa por Telegram.

La conexión es directa entre los dos teléfonos (PeerJS), sin nube. Si PD Park está desconectado, las entradas se guardan en la cámara y se envían en cuanto se conecta. La detección usa la misma IA del modo «solo personas» (COCO-SSD: car, truck y bus cuentan como auto; motorcycle como moto). Si cambias el ID de la cámara («Nuevo ID»), hay que volver a vincular PD Park.

### Lectura de placas

Con «Leer las placas», el teléfono lee la placa de cada vehículo que sigue y la manda a PD Park con su entrada.
Todo corre en el teléfono, sin nube: un detector de placas (YOLOv9, de *open-image-models*) y un lector de letras
(*fast-plate-ocr*, modelo global), los dos con licencia MIT (ver `modelos/LICENCIA.txt`), con onnxruntime-web 1.31.1.
La primera vez se descargan unos 26 MB; después quedan guardados en el navegador.

Para leer bien, la placa debe verse de frente, con luz y de al menos unos 100 píxeles de ancho en la imagen.
Cada placa se lee varias veces mientras el vehículo está a la vista y gana la lectura más repetida; si al cruzar la
línea todavía no hay una lectura segura, se espera hasta 3 segundos. Si no se logra, la entrada se manda sin placa.

En PD Park (Ajustes › Cámaras de entrada y salida) se elige si la cámara es de entrada o de salida y qué hacer
con la placa: llenarla al registrar, abrir el cobro al salir, avisar comparando la placa y registrar solos a los pensionados.
