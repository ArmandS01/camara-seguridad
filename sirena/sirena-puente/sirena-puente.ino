// Puente de sirena para la cámara de seguridad (ESP32)
//
// La página de la cámara manda la orden «sonar» o «callar» por internet (MQTT con TLS).
// Este puente la comprueba (firma HMAC-SHA256 con la clave del código de vinculación,
// hora y número de orden para que no se pueda repetir) y entonces:
//   - manda por radio de 433 MHz el código que aprendió del control de la sirena, y/o
//   - cierra un relevador (para una sirena de cable de 12 V).
//
// Configuración: la primera vez (o manteniendo el botón BOOT 3 segundos) crea la red Wi-Fi
// «Sirena-XXXX» (contraseña sirena1234). Conéctate con el teléfono y abre http://192.168.4.1
//
// Librerías (versión fija): PubSubClient 2.8 (Nick O'Leary) y rc-switch 2.6.4 (sui77).
// Placa: «ESP32 Dev Module» (paquete esp32 de Espressif 3.x).

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WebServer.h>
#include <Preferences.h>
#include <PubSubClient.h>
#include <RCSwitch.h>
#include <time.h>
#include "mbedtls/md.h"

// ---- Ajustes fijos ----
const char *BROKER = "broker.hivemq.com";   // servidor MQTT público; las órdenes van firmadas
const uint16_t BROKER_PUERTO = 8883;        // MQTT con TLS
const char *AP_CLAVE = "sirena1234";        // solo para la red de configuración
const int PIN_TX = 4;        // DATA del transmisor 433 MHz
const int PIN_RX = 13;       // DATA del receptor 433 MHz (para aprender el control)
const int PIN_RELE = 26;     // IN del módulo relevador (sirena de cable)
const int PIN_LED = 2;       // LED azul de la placa
const int PIN_BOTON = 0;     // botón BOOT
const bool RELE_ACTIVO_BAJO = true;   // la mayoría de los módulos de relevador se activan con LOW
const uint32_t MAX_SEG = 600;         // la sirena nunca suena más de 10 minutos por orden

struct Codigo { uint32_t valor; uint8_t bits, protocolo; uint16_t pulso; };

Preferences pref;
WebServer web(80);
WiFiClientSecure red;
PubSubClient mqtt(red);
RCSwitch rf;

String wifiNombre, wifiClave, tema, clave, temaOrden, temaEstado;
Codigo codSonar = {0, 0, 0, 0}, codCallar = {0, 0, 0, 0};
bool usarRele = false, modoConfig = false, sonando = false;
uint64_t ultimaOrden = 0;
unsigned long callarEn = 0, ultEstado = 0, ultIntento = 0, botonDesde = 0;

// ---------- Utilidades ----------
String idPlaca() {
  uint64_t m = ESP.getEfuseMac();
  char s[5]; snprintf(s, sizeof s, "%04X", (unsigned)(m >> 32) & 0xFFFF ^ (unsigned)(m & 0xFFFF));
  return String(s);
}

bool codigoValido(const String &c) {
  // SIR1-<16 letras minúsculas o números>-<32 letras o números>
  if (c.length() != 5 + 16 + 1 + 32 || !c.startsWith("SIR1-") || c[21] != '-') return false;
  for (int i = 5; i < 21; i++) if (!(isDigit(c[i]) || (c[i] >= 'a' && c[i] <= 'z'))) return false;
  for (int i = 22; i < 54; i++) if (!isAlphaNumeric(c[i])) return false;
  return true;
}

void aplicarCodigo(const String &c) {
  tema = c.substring(5, 21); clave = c.substring(22);
  temaOrden = "pdcam/" + tema + "/c"; temaEstado = "pdcam/" + tema + "/e";
}

void cargar() {
  wifiNombre = pref.getString("ssid", ""); wifiClave = pref.getString("pass", "");
  String c = pref.getString("cod", "");
  if (codigoValido(c)) aplicarCodigo(c); else { tema = ""; clave = ""; }
  if (pref.getBytesLength("on") == sizeof(Codigo)) pref.getBytes("on", &codSonar, sizeof(Codigo));
  if (pref.getBytesLength("off") == sizeof(Codigo)) pref.getBytes("off", &codCallar, sizeof(Codigo));
  usarRele = pref.getBool("rele", false);
}

String hmacHex(const String &msg) {
  uint8_t out[32];
  mbedtls_md_context_t ctx;
  mbedtls_md_init(&ctx);
  mbedtls_md_setup(&ctx, mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), 1);
  mbedtls_md_hmac_starts(&ctx, (const unsigned char *)clave.c_str(), clave.length());
  mbedtls_md_hmac_update(&ctx, (const unsigned char *)msg.c_str(), msg.length());
  mbedtls_md_hmac_finish(&ctx, out);
  mbedtls_md_free(&ctx);
  char hex[65];
  for (int i = 0; i < 32; i++) snprintf(hex + 2 * i, 3, "%02x", out[i]);
  return String(hex);
}

bool igualesSeguro(const String &a, const String &b) {   // comparación en tiempo constante
  if (a.length() != b.length()) return false;
  uint8_t d = 0;
  for (size_t i = 0; i < a.length(); i++) d |= a[i] ^ b[i];
  return d == 0;
}

// ---------- Sirena ----------
void mandarRadio(const Codigo &c) {
  if (!c.valor) return;
  rf.disableReceive();
  rf.setProtocol(c.protocolo ? c.protocolo : 1);
  if (c.pulso) rf.setPulseLength(c.pulso);
  rf.setRepeatTransmit(15);
  rf.send(c.valor, c.bits ? c.bits : 24);
  rf.enableReceive(digitalPinToInterrupt(PIN_RX));
}

void rele(bool on) {
  if (!usarRele) { digitalWrite(PIN_RELE, RELE_ACTIVO_BAJO ? HIGH : LOW); return; }
  digitalWrite(PIN_RELE, (on != RELE_ACTIVO_BAJO) ? HIGH : LOW);
}

void publicarEstado();

void sonar(uint32_t seg) {
  if (seg < 1) seg = 1;
  if (seg > MAX_SEG) seg = MAX_SEG;
  Serial.printf("Sirena: sonar %u s\n", (unsigned)seg);
  sonando = true; callarEn = millis() + seg * 1000UL;
  rele(true);
  mandarRadio(codSonar);
  publicarEstado();
}

void callar() {
  Serial.println("Sirena: callar");
  sonando = false; callarEn = 0;
  rele(false);
  mandarRadio(codCallar);
  publicarEstado();
}

// ---------- MQTT ----------
void publicarEstado() {
  if (!mqtt.connected()) return;
  String s = "listo|" + String((long)time(nullptr)) + "|" + (codSonar.valor ? "1" : "0") + "|" +
             (codCallar.valor ? "1" : "0") + "|" + (usarRele ? "1" : "0") + "|" + (sonando ? "1" : "0");
  mqtt.publish(temaEstado.c_str(), s.c_str(), true);
  ultEstado = millis();
}

// Orden: «accion|segundos|hora_unix|numero|firma»; la firma es HMAC-SHA256 de las 4 primeras partes
void alRecibir(char *topic, byte *payload, unsigned int len) {
  if (len > 200) return;
  String m; m.reserve(len);
  for (unsigned int i = 0; i < len; i++) m += (char)payload[i];
  int p1 = m.indexOf('|'), p2 = m.indexOf('|', p1 + 1), p3 = m.indexOf('|', p2 + 1), p4 = m.indexOf('|', p3 + 1);
  if (p1 < 0 || p2 < 0 || p3 < 0 || p4 < 0) return;
  String accion = m.substring(0, p1), base = m.substring(0, p4), firma = m.substring(p4 + 1);
  if (!igualesSeguro(firma, hmacHex(base))) { Serial.println("Orden con firma incorrecta: ignorada"); return; }
  long hora = m.substring(p2 + 1, p3).toInt();
  uint64_t num = strtoull(m.substring(p3 + 1, p4).c_str(), nullptr, 10);
  time_t ahora = time(nullptr);
  if (ahora < 1700000000 || labs((long)ahora - hora) > 90) { Serial.println("Orden vieja o reloj sin hora: ignorada"); return; }
  if (num <= ultimaOrden) { Serial.println("Orden repetida: ignorada"); return; }
  ultimaOrden = num;
  uint32_t seg = (uint32_t)m.substring(p1 + 1, p2).toInt();
  if (accion == "on") sonar(seg);
  else if (accion == "prueba") sonar(3);
  else if (accion == "off") callar();
  else if (accion == "estado") publicarEstado();
}

void conectarMqtt() {
  if (mqtt.connected() || millis() - ultIntento < 5000 || WiFi.status() != WL_CONNECTED || !tema.length()) return;
  ultIntento = millis();
  String id = "sirena-" + tema.substring(0, 8) + "-" + String((uint32_t)esp_random(), HEX);
  Serial.println("Conectando al servidor MQTT…");
  if (mqtt.connect(id.c_str(), temaEstado.c_str(), 0, true, "fuera")) {
    mqtt.subscribe(temaOrden.c_str(), 0);
    publicarEstado();
    Serial.println("Conectado: esperando órdenes de la cámara");
  } else Serial.printf("No se pudo conectar (error %d)\n", mqtt.state());
}

// ---------- Página de configuración ----------
String esc(const String &s) {
  String o; for (char c : s) { if (c == '<') o += "&lt;"; else if (c == '>') o += "&gt;"; else if (c == '&') o += "&amp;"; else if (c == '"') o += "&quot;"; else o += c; }
  return o;
}

String txtCodigo(const Codigo &c) {
  return c.valor ? "aprendido (" + String(c.bits) + " bits, protocolo " + String(c.protocolo) + ")" : "<b>sin aprender</b>";
}

void pagina(const String &aviso = "") {
  String h = F("<!doctype html><html lang=es><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
               "<title>Puente de sirena</title><style>body{font-family:sans-serif;max-width:520px;margin:16px auto;padding:0 12px;background:#111;color:#eee}"
               "input,button{font-size:16px;padding:8px;margin:4px 0;width:100%;box-sizing:border-box}button{background:#2563eb;color:#fff;border:0;border-radius:8px}"
               ".s{background:#333}.ok{color:#4ade80}.av{background:#422;padding:8px;border-radius:8px}fieldset{border:1px solid #444;border-radius:8px;margin:12px 0}</style>"
               "<h2>Puente de sirena</h2>");
  if (aviso.length()) h += "<p class=av>" + aviso + "</p>";
  h += "<form method=post action=/guardar><fieldset><legend>Wi-Fi del lugar</legend>"
       "Nombre de la red<input name=ssid value=\"" + esc(wifiNombre) + "\">"
       "Contraseña (déjala vacía para no cambiarla)<input name=pass type=password>"
       "</fieldset><fieldset><legend>Código de vinculación</legend>"
       "Cópialo de la página de la cámara (sección «Sirena»)<input name=cod placeholder='SIR1-…' value=\"" + (tema.length() ? String("SIR1-") + tema + "-" + clave : String("")) + "\">"
       "<label><input type=checkbox name=rele style='width:auto'" + (usarRele ? " checked" : "") + "> Usar también el relevador (sirena de cable)</label>"
       "</fieldset><button>Guardar</button></form>";
  h += "<fieldset><legend>Control de la sirena (433 MHz)</legend>"
       "<p>Botón para SONAR: " + txtCodigo(codSonar) + "<br>Botón para CALLAR: " + txtCodigo(codCallar) + "</p>"
       "<p>Toca «Aprender» y en menos de 20 segundos presiona el botón del control de la sirena cerca del puente.</p>"
       "<form action=/aprender><input type=hidden name=b value=on><button>Aprender botón SONAR (alarma)</button></form>"
       "<form action=/aprender><input type=hidden name=b value=off><button>Aprender botón CALLAR (desarmar)</button></form>"
       "<p>¿Sin control? Pon la sirena en modo de aprendizaje (ver su instructivo) y toca:</p>"
       "<form action=/emparejar><button class=s>Emparejar con un código propio</button></form>"
       "<form action=/probar><button class=s>Probar: sonar 3 segundos</button></form></fieldset>"
       "<form action=/salir><button>Terminar y conectar</button></form>";
  web.send(200, "text/html; charset=utf-8", h);
}

bool aprender(Codigo &dest) {
  rf.resetAvailable();
  unsigned long fin = millis() + 20000;
  uint32_t ultimo = 0; uint8_t veces = 0;
  while ((long)(millis() - fin) < 0) {
    digitalWrite(PIN_LED, (millis() / 100) % 2);
    if (rf.available()) {
      uint32_t v = rf.getReceivedValue(); uint8_t b = rf.getReceivedBitlength();
      if (v && b >= 12) {
        if (v == ultimo) veces++; else { ultimo = v; veces = 1; }
        if (veces >= 2) {   // el mismo código dos veces: no es ruido
          dest = {v, b, (uint8_t)rf.getReceivedProtocol(), (uint16_t)rf.getReceivedDelay()};
          rf.resetAvailable(); return true;
        }
      }
      rf.resetAvailable();
    }
    delay(5);
  }
  return false;
}

void rutasWeb() {
  web.on("/", [] { pagina(); });
  web.on("/guardar", HTTP_POST, [] {
    String ssid = web.arg("ssid"), pass = web.arg("pass"), cod = web.arg("cod");
    cod.trim(); ssid.trim();
    if (cod.length() && !codigoValido(cod)) return pagina("El código de vinculación no es válido: cópialo completo de la página de la cámara.");
    if (ssid.length()) { pref.putString("ssid", ssid); wifiNombre = ssid; }
    if (pass.length()) { pref.putString("pass", pass); wifiClave = pass; }
    if (cod.length()) { pref.putString("cod", cod); aplicarCodigo(cod); }
    usarRele = web.hasArg("rele"); pref.putBool("rele", usarRele);
    pagina("<span class=ok>Guardado.</span>");
  });
  web.on("/aprender", [] {
    bool on = web.arg("b") != "off";
    Codigo c;
    if (!aprender(c)) return pagina("No se recibió ningún código. Acerca el control al puente y vuelve a intentarlo.");
    if (on) { codSonar = c; pref.putBytes("on", &codSonar, sizeof(Codigo)); }
    else { codCallar = c; pref.putBytes("off", &codCallar, sizeof(Codigo)); }
    pagina("<span class=ok>Botón " + String(on ? "SONAR" : "CALLAR") + " aprendido.</span>");
  });
  web.on("/emparejar", [] {
    // Código propio estilo EV1527 (24 bits, protocolo 1): se manda durante 10 s mientras la sirena aprende
    if (!codSonar.valor) {
      codSonar = {(esp_random() & 0xFFFFF0) | 0x8, 24, 1, 350};
      pref.putBytes("on", &codSonar, sizeof(Codigo));
    }
    unsigned long fin = millis() + 10000;
    while ((long)(millis() - fin) < 0) { mandarRadio(codSonar); delay(50); }
    pagina("Código enviado durante 10 segundos. Si la sirena lo aceptó, prueba con «Probar».");
  });
  web.on("/probar", [] { sonar(3); unsigned long t = millis(); while (millis() - t < 3000) delay(10); callar(); pagina("Prueba enviada."); });
  web.on("/salir", [] { web.send(200, "text/html; charset=utf-8", "<meta charset=utf-8><p style='font-family:sans-serif'>Conectando… ya puedes cerrar esta página.</p>"); delay(500); ESP.restart(); });
  web.onNotFound([] { web.sendHeader("Location", "http://192.168.4.1/"); web.send(302); });
}

void iniciarConfig() {
  modoConfig = true;
  WiFi.mode(WIFI_AP);
  String nombre = "Sirena-" + idPlaca();
  WiFi.softAP(nombre.c_str(), AP_CLAVE);
  rutasWeb();
  web.begin();
  Serial.printf("Modo configuración: red «%s», clave «%s», abre http://192.168.4.1\n", nombre.c_str(), AP_CLAVE);
}

// ---------- Arranque y ciclo ----------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_BOTON, INPUT_PULLUP);
  digitalWrite(PIN_RELE, RELE_ACTIVO_BAJO ? HIGH : LOW);   // relevador apagado desde el primer instante
  pinMode(PIN_RELE, OUTPUT);
  pref.begin("sirena", false);
  cargar();
  rele(false);
  rf.enableTransmit(PIN_TX);
  rf.enableReceive(digitalPinToInterrupt(PIN_RX));
  if (!wifiNombre.length() || !tema.length()) { iniciarConfig(); return; }
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(wifiNombre.c_str(), wifiClave.c_str());
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  red.setInsecure();   // la seguridad de las órdenes la da la firma HMAC, no el certificado
  mqtt.setServer(BROKER, BROKER_PUERTO);
  mqtt.setBufferSize(512);
  mqtt.setKeepAlive(60);
  mqtt.setCallback(alRecibir);
  Serial.println("Conectando al Wi-Fi " + wifiNombre);
}

void loop() {
  // Botón BOOT 3 segundos: volver a la configuración
  if (digitalRead(PIN_BOTON) == LOW) {
    if (!botonDesde) botonDesde = millis();
    else if (!modoConfig && millis() - botonDesde > 3000) { callar(); mqtt.disconnect(); WiFi.disconnect(true); iniciarConfig(); }
  } else botonDesde = 0;

  if (sonando && callarEn && (long)(millis() - callarEn) >= 0) callar();

  if (modoConfig) {
    web.handleClient();
    digitalWrite(PIN_LED, (millis() / 250) % 2);
    return;
  }
  conectarMqtt();
  mqtt.loop();
  if (mqtt.connected() && millis() - ultEstado > 60000) publicarEstado();
  digitalWrite(PIN_LED, mqtt.connected() ? HIGH : (millis() / 1000) % 2);
  delay(5);
}
