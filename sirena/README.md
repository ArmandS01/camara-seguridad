# Puente de sirena para la cámara de seguridad

Un ESP32 recibe las órdenes de la cámara por internet y hace sonar una sirena:

- **Sirena inalámbrica de 433 MHz** (las que traen control remoto): el puente copia el botón del control y lo manda por radio.
- **Sirena de cable de 12 V**: el puente cierra un relevador.

La sirena suena cuando la cámara está **armada** y detecta una persona (o movimiento, según el modo).
Se apaga sola al terminar el tiempo elegido, al desarmar la cámara, con el botón «Apagar sirena» o con `/silencio` en Telegram.

## Qué sirena comprar

**Inalámbrica (la más fácil de instalar):** sirena con luz estroboscópica de **433 MHz** que:

- traiga **control remoto** o diga que funciona con sensores y controles de 433 MHz (códigos **EV1527** o **PT2262**);
- sea de **433 MHz** (hay modelos de 315 MHz que necesitan otro transmisor);
- de preferencia tenga cargador de 5 V además del panel solar.

**De cable (la más confiable):** cualquier sirena de **12 V** de alarma (con o sin luz), más una fuente de 12 V y un módulo relevador.

## Piezas del puente

| Pieza | Para qué |
|---|---|
| Placa **ESP32 DevKit V1** (ESP32-WROOM-32, 30 o 38 pines) | El puente |
| Cable USB **de datos** y cargador de 5 V / 1 A | Alimentación y para instalar el programa |
| Transmisor **433 MHz FS1000A** (o STX882) | Mandar la señal a la sirena |
| Receptor **433 MHz RXB6** (o SRX882) — que funcione a 3.3 V | Aprender el código del control |
| 2 alambres de **17.3 cm** | Antenas (mejoran mucho el alcance) |
| Cables dupont hembra-hembra (6) | Conexiones |
| *Solo para sirena de cable:* módulo **relevador de 1 canal 5 V** y fuente de 12 V | Encender la sirena de cable |

> El receptor «XY-MK-5V» necesita 5 V y su salida puede dañar el ESP32: mejor RXB6 o SRX882.

## Conexiones

| Módulo | Pin del módulo | Pin del ESP32 |
|---|---|---|
| Transmisor FS1000A | VCC | VIN (5 V) |
| | GND | GND |
| | DATA | **GPIO 4** (D4) |
| Receptor RXB6 | VCC | **3V3** |
| | GND | GND |
| | DATA | **GPIO 13** (D13) |
| Relevador (opcional) | VCC | VIN (5 V) |
| | GND | GND |
| | IN | **GPIO 26** (D26) |

Antenas: suelda un alambre de 17.3 cm en el punto «ANT» del transmisor y otro en el del receptor, rectos.

Sirena de cable: el **+12 V** de la fuente va al borne **COM** del relevador; el borne **NO** va al **+** de la sirena;
el **−** de la sirena va al **−** de la fuente.

## Instalar el programa

**Fácil (sin instalar nada):** en una computadora con Chrome o Edge abre
<https://armands01.github.io/camara-seguridad/sirena/instalador/>, conecta el ESP32 por USB y toca «Instalar en el ESP32».

**Con Arduino IDE:** abre `sirena-puente/sirena-puente.ino`, instala el paquete de placas **esp32 de Espressif (3.x)**
y las librerías **PubSubClient 2.8** (Nick O'Leary) y **rc-switch 2.6.4** (sui77). Placa: «ESP32 Dev Module».

## Configurar

1. En la página de la cámara, sección **«Sirena»**, activa «Hacer sonar una sirena al detectar» y toca **Copiar** (código de vinculación).
2. Enciende el puente. La primera vez crea la red Wi-Fi **Sirena-XXXX** (contraseña **sirena1234**); el LED azul parpadea rápido.
3. Conecta el teléfono a esa red y abre **http://192.168.4.1**.
4. Escribe el nombre y la contraseña del **Wi-Fi del lugar**, pega el **código de vinculación** y toca **Guardar**.
5. Sirena inalámbrica: toca **«Aprender botón SONAR»** y presiona el botón de alarma (o «SOS») del control de la sirena cerca del puente.
   Haz lo mismo con **«Aprender botón CALLAR»** y el botón de desarmar.
   Sin control: pon la sirena en modo de aprendizaje (ver su instructivo) y toca «Emparejar con un código propio».
   Sirena de cable: marca «Usar también el relevador».
6. Toca **«Probar»** y luego **«Terminar y conectar»**. El LED azul queda fijo cuando el puente está conectado.
7. En la página de la cámara debe decir **«Puente listo»**. Toca «Probar sirena (3 s)».

Para volver a configurar: mantén presionado el botón **BOOT** de la placa 3 segundos.

## Seguridad

- Las órdenes viajan por un servidor MQTT público (broker.hivemq.com), pero **van firmadas** con la clave del código de vinculación,
  con la hora y un número que no se repite: nadie sin el código puede hacer sonar ni callar la sirena, y una orden copiada no sirve de nuevo.
- El código de vinculación funciona como contraseña: no lo compartas. Si crees que alguien lo tiene, toca «Nuevo código» y ponlo otra vez en el puente.
- La sirena nunca suena más de 10 minutos por orden.
- Si se va el internet, la sirena no recibe órdenes; la sirena inalámbrica sigue funcionando con su propio sensor si lo tiene.

## Licencias

El instalador web usa [ESP Web Tools](https://github.com/esphome/esp-web-tools) (Apache-2.0), copiado en `instalador/ewt/`.
