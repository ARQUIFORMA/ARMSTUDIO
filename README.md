# Web de ARM Studio

Réplica de armstudi0.com con editor visual y panel de gestión. Las visitas ven páginas fijas en GitHub Pages. Una hoja de Google comprueba usuarios y contraseñas y publica los cambios.

Para ponerla en marcha, sigue [INSTALAR.md](INSTALAR.md).

## Uso diario

- Se entra por `/panel/`, o pulsando el símbolo © del pie de la web.
- **Editar** abre la propia web. Doble clic en un texto para escribir, y doble clic en una foto para cambiarla o encuadrarla. En el móvil basta un toque.
- **Tipografía de un texto**: doble clic en él y elígela en el desplegable que aparece encima. Ahí también se alinea y se restablece.
- **Tipografía de toda la web**: botón **Diseño**. Si falta alguna, **Añadir tipografía** la trae de Google Fonts por su nombre o la sube desde un archivo (WOFF2, WOFF, TTF u OTF).
- **Mover un texto o una foto**: botón **Mover**, y luego arrastrar o usar las flechas. Va a saltos de 10 píxeles y solo cambia en ordenador; en tableta y móvil se mantiene el orden. **Volver a su sitio** lo deshace.
- **Cambiar de lado fotos y textos**: en **Diseño** para la portada y en **Ajustes** para cada proyecto. En la galería, cada fila puede llevar 1, 2 o 4 fotos.
- También se pueden arrastrar fotos desde el ordenador encima de otra foto (la cambia) o del botón «Añadir fotos» (las suma).
- Nada se ve en la web hasta pulsar **Guardar**. Tarda un minuto o dos en verse. Crear, ordenar y borrar proyectos se guarda solo.
- GitHub aconseja no pasar de 10 publicaciones por hora: mejor hacer varios cambios y guardar una vez.
- **Copias** permite volver a cualquiera de los últimos 60 guardados.

| | Editor | Administrador |
|---|---|---|
| Textos, fotos, proyectos y publicaciones | Sí | Sí |
| Solicitudes del formulario | Si se le da permiso | Sí |
| Usuarios, ajustes y copias | No | Sí |

## Dónde está cada cosa

- **Páginas y fotos**: en la rama `main` de este repositorio, que es público. Una foto subida se puede encontrar ahí aunque su proyecto esté oculto.
- **Textos, borradores, versiones y solicitudes**: en la hoja de Google, privada. Las solicitudes se ven también en su pestaña.
- **Usuarios y clave de GitHub**: en las propiedades privadas del código de Google. De las contraseñas solo se guarda una huella.

**Copias** descarga los textos y las solicitudes en un archivo, y la web con sus fotos en otro.

## Para quien programe

Necesita Node 20 o superior y ninguna librería.

- `npm start` abre la web completa en el ordenador, con Google y GitHub simulados.
- `npm test` ejecuta las pruebas.
- `node tools/crear.js` une el código de Google en `google/Codigo.gs`. Hay que ejecutarlo tras cambiar `lib`, `google`, `public/look.js` o `public/render.js`.
- `node tools/crear.js <carpeta>` crea además la web inicial.
- `node tools/vista-previa/crear.js <carpeta>` genera una demostración sin servidor.

`public/render.js` tiene las plantillas, `lib/content.js` los campos editables, `google/servidor.js` la parte privada, `public/editor.js` el editor y `public/panel` el panel. `seed` es el contenido inicial.
