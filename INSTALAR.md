# Conectar la web con Google

Se hace una sola vez, en un ordenador, con tu cuenta de Google y tu cuenta de GitHub. No hay que programar.

## 1. Crear la hoja

1. Abre [sheets.new](https://sheets.new) y llámala **Web ARM Studio**.
2. En el menú, **Extensiones > Apps Script**. Se abre otra pestaña.
3. Borra lo que haya en el recuadro.
4. Abre [Codigo.gs](https://github.com/ARQUIFORMA/ARMSTUDIO/blob/web-con-panel/google/Codigo.gs), pulsa el botón de copiar (**Copy raw file**, arriba a la derecha) y pégalo en el recuadro.
5. Pulsa el icono de guardar.

## 2. Activar la parte privada

1. Arriba a la derecha, **Implementar > Nueva implementación**.
2. En el engranaje, elige **Aplicación web**.
3. **Ejecutar como**: yo. **Quién tiene acceso**: cualquier usuario.
4. **Implementar** y **Autorizar acceso**. Google avisa de que no ha verificado la aplicación, porque es un código tuyo y no de una tienda. Pulsa **Configuración avanzada > Ir a…** y acepta.
5. Copia la dirección que acaba en `/exec`.

«Cualquier usuario» permite que la web hable con Google. Para cambiar algo sigue haciendo falta usuario y contraseña.

## 3. Crear la clave de GitHub

1. Abre [este enlace, con casi todo relleno](https://github.com/settings/personal-access-tokens/new?name=Web+ARM+Studio&target_name=ARQUIFORMA&expires_in=366&contents=write).
2. En **Repository access**, elige **Only select repositories** y marca **ARMSTUDIO**.
3. En **Permissions**, comprueba que **Contents** está en **Read and write**.
4. **Generate token** y copia la clave. Solo se muestra una vez. No la mandes por mensaje ni la guardes en GitHub.

## 4. Instalar

1. Vuelve a la hoja y recarga la página. Aparece el menú **ARM Studio**.
2. **ARM Studio > Instalar**. La primera vez pide permiso; acéptalo y vuelve a pulsar **Instalar**.
3. Pega la clave de GitHub y después la dirección que acaba en `/exec`.
4. Al terminar verás un **código de instalación**.
5. Espera un par de minutos, abre [el panel](https://arquiforma.github.io/ARMSTUDIO/panel/) y crea tu usuario con ese código.
6. En **Usuarios**, crea uno para cada persona.

No compartas la hoja: quien pueda editarla puede entrar en todo. Las hojas ocultas con «(no tocar)» en el nombre guardan la web.

## Si algo falla

- **La clave de GitHub ha caducado.** Dura un año. Crea otra (paso 3) y ponla en **ARM Studio > Cambiar la clave de GitHub**.
- **He olvidado la contraseña.** Otro administrador puede cambiártela. Si no hay ninguno, **ARM Studio > Código para un nuevo administrador**.
- **La web no se ha actualizado.** GitHub tarda un minuto o dos, y el navegador puede guardar la página diez minutos. Si sigue igual, **ARM Studio > Volver a publicar toda la web**.

## Usar www.armstudi0.com

Hazlo cuando la web esté revisada, porque sustituye a la de Framer.

1. En GitHub, **Settings > Pages > Custom domain**, escribe el dominio y sigue sus instrucciones de DNS.
2. Cuando abra bien, cambia la dirección en **Panel > Ajustes > Dirección de la web**.

Mientras esté en `github.io`, la web pide a los buscadores que no la muestren, para no competir con la actual.

## Actualizar el código de Google

Pega el nuevo `Codigo.gs`, guarda y entra en **Implementar > Gestionar implementaciones > editar (lápiz) > Versión: nueva > Implementar**. La dirección no cambia.
