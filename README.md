# Gmail pipeline API

Primer versión de API para hacer flujos de trabajo con Gmail y modelos de IA. Actualmente, sirve para autenticar con Gmail OAuth2 y listar emails desde una cuenta de Gmail.

La API utiliza la Gmail API de Google en modo solo lectura (gmail.readonly) y permite:

- Autenticarse con OAuth2

- Guardar tokens localmente

- Listar emails con metadata

- Filtrar emails usando queries de Gmail

- Explorar la API mediante Swagger UI

## Instalación

Clonar el repositorio:
```
git clone https://github.com/pedrocarvi/gmail-pipeline
cd gmail-pipeline
```

Instalar dependencias:
```
npm install
```
Necesario tener node o nvs/nvm instalados

## Configuración

Crear un archivo .env basado en .env.example.

Ejemplo:
```
PORT=3000

GOOGLE_CLIENT_ID=tu_client_id
GOOGLE_CLIENT_SECRET=tu_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/auth/callback
```

## Crear credenciales en Google Cloud

1.  Ir a: https://console.cloud.google.com/

2. Crear un proyecto

3. Activar la Gmail API

4. APIs & Services → Credentials

5. Crear OAuth Client ID tipo Web application

6. Agregar origen autorizado de Javascript y URI de redirección:

```
http://localhost:3000
```

```
http://localhost:3000/auth/callback
```

7. Copiar:
```
CLIENT_ID
CLIENT_SECRET
```

y pegarlos en el .env.

## Ejecutar la API
```
node index.js
```

La API quedará disponible en:
```
http://localhost:3000
```

Swagger UI:
```
http://localhost:3000/docs
```

## Autenticación con Gmail

La autenticación se realiza una sola vez.

1. **Obtener URL de autorización**
GET /auth/url

Ejemplo:
```
http://localhost:3000/auth/url
```
La API devuelve una URL de Google.

2. **Autorizar la cuenta Gmail**

Abrir la URL en el navegador y aceptar permisos.

Google redirigirá a:
```
/auth/callback
```

Esto guardará el archivo tokens.json con los tokens OAuth.

## Listar Emails

Endpoint:
```
GET /emails
```

Ejemplo:
```
http://localhost:3000/emails
```
```
Respuesta:

{
  "ok": true,
  "emails": [
    {
      "id": "189383838",
      "threadId": "189383838",
      "snippet": "Texto del email...",
      "from": "example@gmail.com",
      "to": "user@gmail.com",
      "subject": "Test email",
      "date": "Mon, 1 Jan 2026 10:00:00"
    }
  ]
}
```

## Filtrar emails

La API permite usar queries de Gmail.

Ejemplo:
```
GET /emails?q=in:inbox
```

Otros ejemplos:
```
/emails?q=from:amazon.com
/emails?q=subject:factura
/emails?q=newer_than:7d
```

Documentación de queries Gmail: https://support.google.com/mail/answer/7190

## Swagger UI

La API incluye documentación interactiva con Swagger.

Abrir:
```
http://localhost:3000/docs
```

Permite:
- visualizar endpoints
- probar requests