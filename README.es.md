# AlmScape

[English](README.md) · [Čeština](README.cs.md) · [Deutsch](README.de.md) · **Español** · [Français](README.fr.md) · [Polski](README.pl.md)

Un fondo de pantalla animado para Windows: los Alpes, el Alto Tatra y los montes de Bohemia detrás de los iconos, con la hora, el tiempo y la estación del momento.

![AlmScape: Zugspitze, Matterhorn, Fuji, Oirase, Kelingking, Portland Head, Kinderdijk, Watzmann](docs/images/demo.webp)

[Ver el vídeo de 20 s (MP4)](docs/images/almscape.mp4)

## Instalación

1. Abre [Releases](https://github.com/mareskav/AlmScape/releases/latest) y descarga `AlmScape-Setup-<versión>-x64.exe` (la mayoría de los equipos) o `...-arm64.exe` (Snapdragon).
2. Ejecútalo. Se instala solo para tu usuario y no necesita permisos de administrador ni .NET.
3. AlmScape aparece en la bandeja del sistema y, en el primer inicio, un breve asistente pregunta qué te gusta, dónde estás y si quieres la tarjeta del pronóstico. Puedes volver a iniciarlo en la pestaña **Programa** de la configuración. Allí también puedes arrastrar la tarjeta con el ratón.

Los archivos no están firmados, así que Windows SmartScreen puede avisar la primera vez (**Más información → Ejecutar de todas formas**).
La firma aún se está gestionando: los archivos publicados hasta ahora no están firmados: [Code signing policy](README.md#code-signing-policy).

Se necesita Windows 11 (con WebView2), x64 o ARM64. No hay versión para Linux ni macOS.

## Guías

Todo está en la ventana **Configuración…** del menú del icono. Los cambios se aplican al momento. El fondo del Eibsee viene con el programa; los demás se descargan de GitHub (de 1 a 2,5 MB) cuando los eliges.

### Elegir el fondo

En **Fondo** elige un país y después una imagen. Con varios monitores elige primero el monitor; cada uno puede tener su fondo. También desde el menú del icono: **Fondo → país → lugar**. Si marcas fondos con una estrella en la ventana, el menú ofrece solo esos y el que se ve. Con **Cambiar el fondo** allí puede pasar al siguiente cada hora o cada día.

### Poner tu ubicación

El Sol, la Luna, las estrellas y el tiempo dependen de la ubicación. En **Ubicación** busca una localidad, pulsa **Usar mi ubicación** o escribe las coordenadas. En un portátil que viaja, activa **Seguir siempre la ubicación de este equipo**.

### Hora, estación y tiempo

En **Hora y tiempo** déjalo todo automático o elige tú. Ahí también se escoge la **Fuente del tiempo**.

- **Sol y Luna en todos los fondos** muestra ambos incluso donde no se verían en el cielo real.
- **Helar los lagos según la temperatura de su lugar**: desactivado cuenta la temperatura donde estás, activado la del lago de la imagen. Sin tiempo en directo o con una estación elegida, decide la estación.
- **Niebla y nubes según el tiempo en el lugar del fondo** toma la niebla y las nubes del lugar de la imagen en vez del tuyo.

### Tarjeta del pronóstico

En **Tarjeta del pronóstico** elige la esquina, horas o días por delante, el tamaño y la transparencia.

**Sensores TMEP** (tmep.cz): activa las lecturas y añade la dirección de la exportación JSON (para presión y CO₂, con `&extended=1` al final). Las direcciones se quedan en tu equipo.

### Rendimiento y batería

En **Calidad y efectos** baja la calidad, desactiva efectos o usa calidad baja con batería. La imagen se detiene si las ventanas tapan el escritorio, el equipo está bloqueado o la pantalla apagada. El efecto **Neblina** también apaga los jirones de nubes.

### Inicio, actualización y desinstalación

En **Programa** activas el inicio con Windows, la búsqueda de actualizaciones y eliges el idioma. Una copia instalada se actualiza sola (se desactiva en **Programa**); en la portátil, sal de AlmScape y sustituye el exe. Para quitarlo, usa **Aplicaciones instaladas** en la Configuración de Windows; los ajustes y el registro quedan en `%LOCALAPPDATA%\AlmScape`.

### Si algo no funciona

- **No se ve el fondo:** mira el registro (**Programa → Registro**) y comprueba que está instalado WebView2 Runtime.
- **El tiempo no tiene datos:** revisa la conexión y la fuente; la aplicación lo intentará de nuevo.
- **Desapareció tras actualizar Windows:** AlmScape usa un comportamiento no documentado del Explorador; prueba una versión más nueva.

## Privacidad y licencia

Para el tiempo solo se envía la ubicación redondeada a 0,1° (unos 10 km). La búsqueda de lugares envía el nombre escrito, la aplicación consulta el nombre de tu ubicación y pregunta a GitHub una vez al día si hay una versión nueva. Un fondo que eliges por primera vez se descarga de GitHub. Sin cuenta. El código tiene licencia MIT.

<a id="reports"></a>

### Informes de uso y errores

AlmScape pregunta una vez si puede enviar informes. Sin tu sí no se recoge ni se envía nada para ellos, y en la pestaña
**Programa** puedes desactivarlos cuando quieras.

- Una vez al día, tras diez minutos dibujando: la versión de AlmScape, el tipo de procesador, la compilación de Windows
  y el idioma; la tarjeta gráfica, el número de monitores y la clase de pantalla; el fondo, la calidad, si funciona con
  batería, los fotogramas por segundo (previstos y logrados), el uso del procesador, la memoria y el tiempo por fotograma; y si es el primer
  informe del día, de la semana, del mes o el primero de todos.
- Tras un fallo: la versión, el tipo de procesador y la compilación de Windows, la clase de error y su código, un texto
  breve sin rutas, direcciones ni nombres, y los nombres de métodos propios de AlmScape.

No hay nombre, ubicación ni identificador del equipo, así que un informe no se puede volver a encontrar, mostrar ni
borrar a petición. **Mostrar el último informe**, en la pestaña **Programa**, enseña exactamente lo que se envió.

Los datos sirven para corregir fallos y ver qué versiones, tarjetas gráficas y fondos necesitan trabajo. El responsable
es el autor de AlmScape: [almscape@mareska.xyz](mailto:almscape@mareska.xyz). Los trata Cloudflare (un Worker y una
base de datos, el código está en [server/reports](server/reports)), se guardan 90 días y después solo como sumas
mensuales. Las estadísticas de tráfico de Cloudflare registran la dirección de la que llega una petición, y sus copias
de la base de datos pueden recuperar filas borradas durante unos días más.

## Avanzado y desarrolladores

En detalle (en inglés):

- [Todas las opciones del archivo de ajustes](README.md#settings-file)
- [Qué se envía y adónde](README.md#requests)
- [Compilar desde el código](docs/BUILDING.md)
- [Licencias de datos y modelos](THIRD-PARTY-NOTICES.md)
