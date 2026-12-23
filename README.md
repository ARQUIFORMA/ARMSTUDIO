# Web de ARM Studio

Réplica de armstudi0.com con editor visual y panel de gestión. Necesita Node 20 o superior y ninguna otra librería.

## Probarla en un ordenador

```
npm start
```

1. En la ventana aparece un **código de instalación**.
2. Abre http://localhost:3000/panel y crea el administrador con ese código. Solo se hace una vez.
3. En **Usuarios**, crea uno para cada persona del equipo.

## Uso diario

- Se entra por `/panel`, o pulsando el símbolo © del pie de la web.
- **Editar** abre la propia web. Doble clic en un texto para escribir, y doble clic en una foto para cambiarla o encuadrarla. En el móvil basta un toque.
- **Tipografía de un texto**: doble clic en él y elígela en el desplegable que aparece encima. Ahí también se alinea y se restablece.
- **Tipografía de toda la web**: botón **Diseño**. Si falta alguna, **Añadir tipografía** la trae de Google Fonts por su nombre o la sube desde un archivo (WOFF2, WOFF, TTF u OTF).
- **Mover un texto o una foto**: botón **Mover**, y luego arrastrar o usar las flechas. Va a saltos de 10 píxeles y solo cambia en ordenador; en tableta y móvil se mantiene el orden. **Volver a su sitio** lo deshace.
- **Cambiar de lado fotos y textos**: en **Diseño** para la portada y en **Ajustes** para cada proyecto. En la galería, cada fila puede llevar 1, 2 o 4 fotos.
- También se pueden arrastrar fotos desde el ordenador encima de otra foto (la cambia) o del botón «Añadir fotos» (las suma).
- Nada se ve en la web hasta pulsar **Guardar**. Crear, ordenar y borrar proyectos sí se aplica al momento.
- **Copias** permite volver a cualquiera de los últimos 60 guardados.

| | Editor | Administrador |
|---|---|---|
| Textos, fotos, proyectos y publicaciones | Sí | Sí |
| Solicitudes del formulario | Si se le da permiso | Sí |
| Usuarios, ajustes y copias | No | Sí |

## Ponerla en internet

Hace falta un alojamiento que ejecute Node (o Docker) y tenga **disco permanente**. GitHub Pages no sirve: no puede comprobar contraseñas ni guardar cambios. El `Dockerfile` está listo.

| Variable | Para qué |
|---|---|
| `DATA_DIR` | Carpeta del disco permanente. En Docker es `/data`. Si no es permanente, los cambios se pierden al reiniciar |
| `SETUP_CODE` | Código para crear el administrador. Si falta, se genera uno y se muestra en el registro |
| `SITE_URL` | Dirección pública, por ejemplo `https://www.armstudi0.com` |
| `TRUST_PROXY=1` | Solo si el alojamiento pone un proxy delante (lo habitual con https) |
| `RESEND_API_KEY`, `MAIL_FROM` | Opcional: aviso por correo de cada solicitud, con el servicio Resend |
| `PORT` | Puerto, 3000 si no se indica |

Debe ejecutarse una sola copia del servidor a la vez.

## Copiar las solicitudes a una hoja de Google

En la hoja, abre Extensiones > Apps Script, pega esto y publícalo como aplicación web con acceso para cualquier usuario. Copia la dirección que acaba en `/exec` en Panel > Ajustes.

```js
function doPost(e) {
  const d = JSON.parse(e.postData.contents);
  SpreadsheetApp.getActiveSpreadsheet().getSheets()[0].appendRow([d.fecha, d.nombre, d.email, d.mensaje]);
  return ContentService.createTextOutput('ok');
}
```

## Copia de seguridad

Panel > Copias > **Descargar copia completa** baja un archivo `.tar` con textos, fotos subidas, solicitudes y ajustes, sin usuarios ni contraseñas. Para restaurarla, para el servidor, descomprime el archivo dentro de `DATA_DIR` y arráncalo.

Si un administrador olvida su contraseña, otro administrador puede ponerle una nueva. Si no queda ninguno, para el servidor y borra `users.json` de `DATA_DIR`: el panel volverá a pedir el código de instalación.

## Para quien programe

`npm test` ejecuta las pruebas. `lib/render.js` tiene las plantillas, `lib/content.js` los campos editables, `public/editor.js` el editor y `public/panel` el panel. `seed` es el contenido inicial. `node tools/vista-previa/crear.js <carpeta>` genera una demostración sin servidor.
