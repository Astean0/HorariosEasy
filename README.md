# HorariosEasy

Aplicación web para crear horarios universitarios. Se registran carreras,
asignaturas, profesores, salas, semestres y cursos; luego, en la grilla semanal
de una carrera, se elige un tramo y la aplicación muestra qué cursos y salas
están disponibles antes de guardar.

Interfaz en React con Vite. Datos y autenticación en Supabase.

## Versión React (carpeta `web/`)

La interfaz se está migrando a React con Vite en la carpeta `web/`. Usa la misma
base de Supabase y el mismo `.env.local` de la raíz; no necesita `server.js`.

```bash
cd web
npm install
npm run dev      # http://localhost:3000, conectado a Supabase
npm run demo     # http://localhost:5180, datos de ejemplo en memoria (no toca la base)
npm test         # pruebas de la lógica del horario
npm run build    # genera web/dist para publicar
```

Al publicar `web/dist`, el servidor debe devolver `index.html` para cualquier
ruta (`/horario`, `/cursos`, etc.), porque la navegación ocurre en el navegador.

Estructura de `web/src`:

- `lib/horario.js`: tramos, solapamientos, cursos visibles y recursos ocupados (lógica pura, con pruebas).
- `lib/reservas.js`, `lib/supabase.js`, `lib/errores.js`: consultas, cliente y mensajes de error.
- `contexto/Sesion.jsx`: sesión de Supabase Auth y universidad de trabajo.
- `componentes/`: marco con navegación (`Panel`), ventana emergente, avisos y editor de clases.
- `paginas/`: Horario, Semestres, Catálogo (carreras, profesores, salas), Asignaturas con sus carreras, Cursos, Acceso e Inicio.

Ejecuta en el SQL Editor de Supabase las migraciones de `supabase/migrations` en
orden; todas se pueden ejecutar más de una vez:

1. `202612080001`: semestres con el mismo año y número, función `crear_semestre` y
   validación de cruces de sala o profesor al programar una clase.
2. `202612090001`: impide asignar a un curso un profesor ocupado y mover un
   semestre a un período donde sus clases chocan.
3. `202612090002`: políticas RLS para que los usuarios con sesión puedan guardar,
   editar y eliminar. Si el registro de cuentas está abierto en Supabase, cualquiera
   que se registre podrá modificar los datos.

La versión anterior (`public/` y `server.js`) se conserva hasta validar la nueva.

## Requisitos

- Node.js 20 o superior.
- Un proyecto de Supabase con el esquema de HorariosEasy.

## Instalación

```bash
npm install
copy .env.example .env.local
```

Completa `.env.local` con la URL y la clave publicable de tu proyecto Supabase.

## Comandos

```bash
npm run dev      # app conectada a Supabase en http://localhost:3000
npm run demo     # datos de ejemplo en memoria en http://localhost:5180 (no toca la base)
npm test         # pruebas de la lógica del horario
npm run build    # genera dist/ para publicar
npm run preview  # sirve dist/ localmente
```

Al publicar `dist/`, el servidor debe devolver `index.html` para cualquier ruta
(`/horario`, `/cursos`, etc.), porque la navegación ocurre en el navegador.
Configura en el hosting las mismas variables de `.env.local`.

## Configurar Supabase

Ejecuta en el SQL Editor de Supabase las migraciones de `supabase/migrations`
en orden; todas se pueden ejecutar más de una vez:

1. `202612080001`: semestres con el mismo año y número, función
   `crear_semestre` y validación de cruces de sala o profesor al programar una clase.
2. `202612090001`: impide asignar a un curso un profesor ocupado y mover un
   semestre a un período donde sus clases chocan.
3. `202612090002`: políticas RLS para que los usuarios con sesión puedan
   guardar, editar y eliminar.

La tabla `universidades` debe tener registros y una política de lectura para
usuarios autenticados. Si el registro de cuentas está abierto en Supabase
(Authentication), cualquiera que se registre podrá modificar los datos.

## Estructura

- `src/lib/horario.js`: tramos, solapamientos, cursos visibles y recursos
  ocupados. Lógica pura, con pruebas en `horario.test.js`.
- `src/lib/reservas.js`, `src/lib/supabase.js`, `src/lib/errores.js`:
  consultas, cliente de Supabase y mensajes de error.
- `src/contexto/Sesion.jsx`: sesión de Supabase Auth y universidad de trabajo.
- `src/componentes/`: marco con navegación (`Panel`), ventana emergente, avisos
  y editor de clases (`EditorBloque`).
- `src/paginas/`: Horario, Semestres, Catálogo (carreras, profesores, salas),
  Asignaturas con sus carreras, Cursos, Acceso e Inicio.
- `demo/supabaseFalso.js`: sustituto en memoria de Supabase para `npm run demo`.
- `supabase/migrations/`: cambios a la base de datos.
